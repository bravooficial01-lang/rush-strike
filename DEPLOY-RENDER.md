# Deploy no Render — não sobrescrever package.json nem bun.lock

O Rush Strike roda em dois lugares:

1. **Na Muse** (este espaço): o `package.json` daqui aponta
   `@hatch/space-sdk` para `file:/opt/hatch/skills/spaces/ts-runtime/dist/space-sdk.tgz`,
   um caminho que **só existe dentro da Muse**.
2. **No Render** (link público, repo `bravooficial01-lang/rush-strike`):
   o repo tem um substituto local do SDK na pasta `sdk/` e o servidor
   standalone em `server/src/index.ts`. Lá o `package.json` é DIFERENTE:
   `@hatch/space-sdk` aponta para `file:./sdk`, tem `bun-plugin-tailwind`
   nas devDependencies e tem o script `start`
   (`bun run server/src/index.ts`), que o Dockerfile usa no `CMD`.
   O `bun.lock` do repo também é o standalone (com `file:./sdk`).

## O que quebrou em 2026-12-29

Um envio pro GitHub sobrescreveu o `package.json` do repo com a versão
da Muse. No Render, o `bun install` procurou
`/opt/hatch/skills/spaces/ts-runtime/dist/space-sdk.tgz`, não achou, e o
Docker build falhou com exit code 1 (`bun install && bun run build`).
Também faltavam o script `start` e o `bun-plugin-tailwind`.

Correção aplicada no commit `b037811` ("corrige package.json do Render:
sdk local (file:./sdk), bun-plugin-tailwind e script start"), testada
antes em cópia limpa: `bun install` OK, `bun run build` OK,
`bun run start` sobe e `/health` responde 200.

## O que quebrou de novo em 2026-12-29 à noite (versão antiga no Render)

Os envios pro GitHub subiam **só parte dos arquivos** (commits com a
mensagem da correção, mas conteúdo velho): o repo ficou com
`server/src/actions.ts`/`neon.ts`/`schema.ts`/`client/src/game.ts`
antigos, sem `client/src/personagens-pro-art.ts`,
`bebe-stive-art.ts` e `rei-dourado-art.ts`, e com `drizzle/` só até a
migração `0041` (faltavam `0042`–`0047`, que criam os pontos
separados da Ranqueada Bot/Online e recuperam a conta do dono).
Manual Deploy no Render redeployava esse código velho: a conta
`danielserra` continuava "usuário não encontrado" e as estatísticas
não zeravam, mesmo com a correção pronta aqui na Muse.

## O que quebrou de novo em 2026-12-29 às 23:30 (conta antiga voltou)

Mesmo com a regra abaixo já escrita, o commit `ea191b8`
("volta platina bot", 23:30 UTC) subiu **código velho por cima do
completo** do commit `1582078` (23:20 UTC): no repo,
`server/src/actions.ts` voltou pra 290.113 bytes (o completo tem
358 mil+), `neon.ts` pra 52.318 (completo: 73 mil+), `game.ts`
pra 453.645 (completo: 528 mil+) e `drizzle/` ficou sem a
migração `0048`. O deploy desse código velho ressuscitou a conta
antiga do dono no Neon (Bronze I/1.000, 7V/0D, sem verificado,
Entrar = "usuário não encontrado", prints das 23:32-23:35),
mesmo com a conta certa minutos antes (Platina IV/2.655). Prova
rápida de código velho no ar: `POST /actions` com
`{"action":"buildInfo","args":{}}` respondeu "Ação desconhecida"
— o `/health` dizia `b20261229-1` porque o marcador do
`server/src/index.ts` tinha subido, mas o `actions.ts` não.
**`/health` sozinho não prova nada: conferir também o
`buildInfo` e o tamanho/SHA de cada arquivo no repo.**

Correção: rodada nova de recuperação com marcas
`-restore-3`/`-zero-3` (as anteriores já tinham fechado quando
ele entrou com a conta certa), marcador `b20261229-3` nos três
lugares e envio do código inteiro num commit só, com
conferência arquivo a arquivo (tamanho no repo = tamanho local)
antes de pedir Manual Deploy.

## 2026-12-31: app ainda no antigo (publicar esta versão)

Print do dono no app (APK do link) às 09:35: Platina IV,
2.655 pontos, Nv. 9, rodapé `b20261229-3` — o Render ainda
estava na versão antiga, sem a correção já pronta aqui
(piso Platina V/2.790/Nv. 10 da conta exata dele, migração
`0050` + `applyOwnerProgressFloor`; subida pro Neon
conferida com nova tentativa; personagem equipado com cópia
pendente no aparelho; Entrar tentando sozinho enquanto o
servidor acorda do HTTP 503; e XP da ranqueada dobrado a
pedido dele: vitória +120, derrota +50, abandono 0).
Na sequência entrou o personagem novo **Cão Brian**
(`client/src/cao-brian-art.ts`, cartão LENDÁRIA, libera só
no Mestre) e o **Bebê Stive** virou prêmio do Diamante,
a pedido dele. Marcador desta versão:
**`b20261231-2`** (`client/src/App.tsx` e
`server/src/actions.ts` aqui; no repo, trocar também o do
`server/src/index.ts`/`/health`, mantendo o resto igual).

O dono autorizou publicar em 2026-12-31 ("Pública").
Publicar = enviar o código inteiro num commit só (regra
abaixo, nunca `package.json`/`bun.lock`/`sdk/` daqui),
conferir tamanho/SHA no repo (inclusive `drizzle/` até a
`0050` e `drizzle/meta/_journal.json`), mandar o link pro
dono permitir/acompanhar e só dizer que atualizou quando
`/health`, `buildInfo` E o rodapé no celular mostrarem
`b20261231-2` e a conta abrir Platina V/2.790/Nv. 10.
Rodapé `b20261229-3` = ainda antigo: não é cache do
celular, é deploy que não chegou.

Depois do deploy da `b20261231-2` (rodapé confirmado no
celular do dono), o Entrar voltou a dizer "usuário não
encontrado" pra conta dele com perfil salvo neste celular
(print das 10:24). Causa: a primeira baixa das contas do
deploy novo demorava mais que o orçamento e o servidor
respondia no banco local ainda vazio. Correção
**`b20261231-3`**: baixa pendente responde
`server_loading` (a tela tenta de novo sozinha, nunca
"usuário não encontrado"), conta cuja linha sumiu mas
cujo registro no ranking existe recria no Entrar com
prova do aparelho (perfil salvo com este nome neste
celular + token batendo com o registro dele), a partir
dos pontos/XP/histórico do registro, definindo a senha
digitada uma vez — só saber o nome não recria nada — e
a tela tenta de novo sozinha antes de mostrar erro
quando há perfil salvo neste celular. O dono autorizou
publicar a `b20261231-3` em 2026-12-31: enviar o código
inteiro num commit só (regra abaixo, nunca
`package.json`/`bun.lock`/`sdk/` daqui; no repo, trocar
também o marcador do `server/src/index.ts`/`/health`
pra `b20261231-3`, mantendo o resto igual), conferir
tamanho/SHA no repo (inclusive `drizzle/` até a `0050`
e `drizzle/meta/_journal.json`), mandar o link pro dono
permitir/acompanhar o Manual Deploy e só dizer que
atualizou quando `/health`, `buildInfo` E o rodapé no
celular mostrarem `b20261231-3` e a conta abrir normal
(Platina V/2.790/Nv. 10).

Depois do deploy da `b20261231-3`, a nova tentativa
sozinha funcionou, mas cada tentativa contava no limite
anti força bruta e em ~1 minuto o dono caiu em "muitas
tentativas seguidas" sem errar a senha (prints das
10:35-10:36). Correção **`b20261231-4`**: no servidor só
senha errada de verdade conta pro limite, entrar certo
zera o contador, prova do aparelho não é barrada e as
novas tentativas da tela ficaram espaçadas e com teto
menor. Na mesma versão, a pedido do dono (print das
10:38), o campo **CÓDIGO DE RECUPERAÇÃO saiu da tela do
Entrar** — a janela dele venceu em 2026-12-30 e a tela
fica só com nome, senha e ENTRAR. O dono autorizou
publicar a `b20261231-4` em 2026-12-31 ("Pública"):
enviar o código inteiro num commit só (regra abaixo,
nunca `package.json`/`bun.lock`/`sdk/` daqui; no repo,
trocar também o marcador do `server/src/index.ts`/
`/health` pra `b20261231-4`, mantendo o resto igual),
conferir tamanho/SHA no repo (inclusive `drizzle/` até
a `0050` e `drizzle/meta/_journal.json`), mandar o link
pro dono permitir/acompanhar o Manual Deploy e só dizer
que atualizou quando `/health`, `buildInfo` E o rodapé
no celular mostrarem `b20261231-4`, sem o campo de
recuperação na tela e com a conta abrindo normal.

Depois do deploy da `b20261231-4`, o Entrar voltou a dizer
"usuário não encontrado" pra conta dele com perfil salvo
neste celular (print das 10:47). Causa: o token do aparelho
nascia novo a cada abertura, então a prova do aparelho
nunca batia com o registro dele. Correção
**`b20261231-5`**: o token do aparelho fica salvo no
celular, a chave do perfil salva validada no servidor e
amarrada ao nome pelo histórico de partidas também prova
a posse pra recriar conta sumida, e só pra conta exata do
dono em estado quebrado (sem linha ou sem senha guardada,
com registro dele no ranking e prova de posse validada no
servidor) há resgate de uso único até 2027-01-02
23:59:59 -03 definindo a senha digitada uma vez — conta
com senha guardada continua exigindo a senha certa. O dono
autorizou publicar a `b20261231-5` em 2026-12-31
("Pública"): enviar o código inteiro num commit só (regra
abaixo, nunca `package.json`/`bun.lock`/`sdk/` daqui; no
repo, trocar também o marcador do `server/src/index.ts`/
`/health` pra `b20261231-5`, mantendo o resto igual),
conferir tamanho/SHA no repo (inclusive `drizzle/` até a
`0050` e `drizzle/meta/_journal.json`), mandar o link pro
dono permitir/acompanhar o Manual Deploy e só dizer que
atualizou quando `/health`, `buildInfo` E o rodapé no
celular mostrarem `b20261231-5` e a conta abrir normal.

Depois do deploy da `b20261231-5`, o Entrar voltou a dizer
"usuário não encontrado" pra conta dele com perfil salvo
neste celular (print das 10:58, rodapé `b20261231-5`).
Correção **`b20261231-6`**: o hash da senha também mora no
registro do ranking (`players.password_hash`, migração
`0051`) e conta cuja linha sumiu recria no Entrar
conferindo a senha digitada contra a cópia — certa entra
preservando patente/pontos/XP, errada é senha errada, nome
sozinho não recria nada, pra qualquer jogador e sem prazo;
chave salva órfã do dono também prova a posse; e só pra
conta exata do dono ainda quebrada neste deploy (sem hash
em lugar nenhum) há resgate de uso único até 2027-01-02
23:59:59 -03 com prova validada no servidor. Perfil salvo
neste celular nunca recebe "usuário não encontrado". O
dono autorizou publicar a `b20261231-6` em 2026-12-31
("Pública"): enviar o código inteiro num commit só (regra
abaixo, nunca `package.json`/`bun.lock`/`sdk/` daqui; no
repo, trocar também o marcador do `server/src/index.ts`/
`/health` pra `b20261231-6`, mantendo o resto igual),
conferir tamanho/SHA no repo (inclusive `drizzle/` até a
`0051` e `drizzle/meta/_journal.json`), mandar o link pro
dono permitir/acompanhar o Manual Deploy e só dizer que
atualizou quando `/health`, `buildInfo` E o rodapé no
celular mostrarem `b20261231-6` e a conta abrir normal
(Platina V/2.790/Nv. 10).

## Regra pra próximos envios pro GitHub

**Enviar sempre o código inteiro, num commit só**, nunca só os
arquivos que "mudaram": `client/build.mjs`, `client/index.html`,
`client/tsconfig.json`, todo `client/src/` (menos `assets/`, que é
binário e já está no repo igual), `server/tsconfig.json`,
`server/src/actions.ts`, `server/src/schema.ts`, `server/src/neon.ts`,
`server/src/neon-http.ts`, `server/src/privileged.ts`, todo
`drizzle/` (inclusive `drizzle/meta/_journal.json` — sem ele o
servidor standalone não roda migração nova), `space.json`,
`tsconfig.base.json`, `bunfig.toml` e este `DEPLOY-RENDER.md`.

**Nunca** enviar o `package.json` nem o `bun.lock` deste espaço.
Manter no repo, sem tocar: `package.json`, `bun.lock`, `sdk/`,
`Dockerfile`, `.dockerignore`, `render.yaml`, `fly.toml`,
`COMO-RODAR.md`, `README.md`, `icon.webp` e `client/src/assets/`.
`server/src/index.ts` só muda pra atualizar o marcador de build do
`/health` (abaixo), mantendo o resto igual.

Depois de enviar, **conferir no repo** que tamanho/SHA de cada arquivo
enviado bate com o daqui (listagem de `client/src`, `server/src` e
`drizzle/` no GitHub) antes de pedir Manual Deploy. Commit com a
mensagem certa não prova que o conteúdo subiu.

## Marcador de build (provar qual versão tá no ar)

A versão mostrada no jogo continua **v1.0**, sem mudar. O código
interno do build (`BUILD_MARKER` em `server/src/actions.ts` e
`client/src/App.tsx`, ex.: `b20261229-1`) aparece discreto no rodapé
da entrada/lobby e responde na ação `buildInfo` e no `/health` do
servidor standalone. A cada envio completo pro GitHub, trocar o
código nos três lugares. Deploy só tá confirmado quando
`https://rush-strike.onrender.com/health` devolve o código novo — se
devolver o antigo (ou nenhum), o Render ainda tá na versão velha e
não adianta pedir pra fechar/abrir o jogo nem limpar cache.

Se o `package.json` standalone precisar mudar um dia, o conteúdo certo
é este (testado em 2026-12-29):

```json
{
  "name": "hatch-ts-space-bravo-arena-online",
  "private": true,
  "type": "module",
  "scripts": {
    "typecheck": "bun x tsc --noEmit -p client/tsconfig.json && bun x tsc --noEmit -p server/tsconfig.json",
    "build": "bun run build:server && bun run build:client",
    "build:server": "cd server && bun build ./src/actions.ts --target=bun --outfile=./dist/actions.js",
    "build:client": "bun ./client/build.mjs",
    "start": "bun run server/src/index.ts"
  },
  "dependencies": {
    "@hatch/space-sdk": "file:./sdk",
    "@tanstack/react-query": "5.100.10",
    "drizzle-orm": "0.45.2",
    "react": "19.2.5",
    "react-dom": "19.2.5",
    "recharts": "2.15.3",
    "zod": "4.4.3"
  },
  "devDependencies": {
    "@types/bun": "1.4.2",
    "@types/react": "19.2.14",
    "@types/react-dom": "19.2.3",
    "bun-plugin-tailwind": "0.0.15",
    "tailwindcss": "4.1.13",
    "tailwindcss-safe-area": "1.3.0",
    "typescript": "5.6.3"
  }
}
```

Depois do deploy da `b20261231-6`, o Entrar voltou a dizer
"usuário não encontrado" pra conta dele com perfil salvo
neste celular (print com aviso verde de servidor acordando
e rodapé `b20261231-6`). Diagnóstico no servidor real em
2026-12-31: `getLeaderboard` respondeu **0 jogadores** e
`refreshProfile` respondeu sem `server_loading` — a baixa
do Neon tinha completado (ou o Neon está desligado neste
servidor) e **não havia registro nenhum da conta**: nem
`profiles`, nem `players`, nem chave salva, nem hash pra
conferir. Todas as provas das b3–b6 conferiam contra um
registro do servidor, e registro nenhum existia; além
disso o Entrar passava de 90s atrás da fila de ações
duráveis de fundo. Correção **`b20261231-7`**: resgate de
uso único só pra conta exata do dono com o perfil salvo
neste aparelho apresentado no Entrar **e o código de
recuperação secreto de uso único que a Muse passa só pra
ele** (no servidor só o hash; o campo do código só aparece
na tela quando o servidor pede), só sem hash guardado
em lugar nenhum e só com a baixa completa (baixa
pendente/falhada continua `server_loading`), até
2027-01-02 23:59:59 -03, recriando no estado confirmado
(Contra Bot Platina V/2.790, Online Bronze I/1.000 com
estatísticas zeradas, Nv. 10, verificado, ID 10000001),
definindo a senha digitada uma vez e fechando na hora;
preparação das tabelas do Neon com uma consulta ao
catálogo (só ALTER na coluna que falta, sem ~80 ALTERs por
processo); Entrar/perfil salvo com prioridade na fila das
ações duráveis e teto de baixa/subida pras ações de fundo.
**Conferir no painel do Render se `NEON_DATABASE_URL`
continua definida no serviço `rush-strike`** (sem mostrar o
valor): ranking vazio com baixa completa também é o sintoma
de variável ausente/inválida ou de banco Neon novo/vazio —
sem a variável certa, a conta recriada mora só no banco
local do servidor e some no próximo deploy. Publicar igual
às anteriores: código inteiro num commit só (nunca
`package.json`/`bun.lock`/`sdk/` daqui; no repo, trocar
também o marcador do `server/src/index.ts`/`/health` pra
`b20261231-7`, mantendo o resto igual), conferir
tamanho/SHA no repo (inclusive `drizzle/` até a `0051` e
`drizzle/meta/_journal.json`), mandar o link pro dono
permitir/acompanhar o Manual Deploy e só dizer que
atualizou quando `/health`, `buildInfo` E o rodapé no
celular mostrarem `b20261231-7` e a conta abrir normal
(Platina V/2.790/Nv. 10). Ele entra logo depois do deploy,
sem compartilhar o link antes: o resgate é de uso único e
fecha no primeiro Entrar dele.

## b20261231-8 — persistência confirmada (conta sumiu depois do 503)

O dono entrou na `b20261231-7`, jogou e subiu pra **Diamante I,
2.955 pontos na Ranqueada Contra Bot, Nv. 11, Bebê Stive
equipado**. Ao reabrir depois do HTTP 503, a conta tinha sumido
de novo e a tela pedia código de recuperação dizendo que o
servidor perdeu os registros. Diagnóstico ao vivo na b7:
`/health`/`buildInfo` em `b20261231-7` e ranking com
`danielserra` em 2.790/Platina V/Nv. 10 — ou seja, o estado
jogado (2.955/Nv. 11) não estava confirmado no banco durável, e
não havia como distinguir variável ausente/errada de escrita
falhando. O `render.yaml` do repo também não declarava
`NEON_DATABASE_URL` (só `HOST`/`DATA_DIR`/`PORT`): se o serviço
for sincronizado pelo Blueprint, a variável manual do painel
pode sumir sem sinal nenhum.

Correção `b20261231-8`:

- Servidor público sem `NEON_DATABASE_URL` válida não é mais
  "desligado" silencioso: é **misconfigured** e Entrar/perfil
  salvo/desfecho ranqueado/ajustes falham fechados
  (`server_loading`/resposta recuperável), sem criar conta
  efêmera no SQLite local do Render. Dentro da Muse, sem Neon
  continua normal (banco local do espaço é durável).
- Entrar, perfil salvo, desfecho ranqueado, salvamento de
  pontos/ajustes/país/foto/amigos só respondem sucesso depois
  que a subida pro Neon foi **confirmada com leitura de volta**
  dos campos críticos (conta, hash da senha, pontos dos dois
  modos, XP, histórico, selo, ID, personagem/modo do menu).
  Divergência é subida falhada, não sucesso com linha "suja".
- Subida falhada agenda nova tentativa em segundo plano
  (5s/15s/30s/60s/120s) e subidas rodam em fila única.
- Ajustes/personagem equipado/senha seguem a cópia mais recente
  na fusão; ajuste ausente na conta não apaga mais o personagem
  equipado no aparelho.
- Piso do dono no estado provado: **Diamante I/2.955, Nv. 11
  (1.900 XP), Bebê Stive equipado**, marca nova de uso único,
  só na conta exata dele. Online/histórico não são inventados.
- Ação nova **`persistenceInfo`**: prova escrita+leitura no
  Neon (nonce em `persistence_probe`) e devolve build,
  `external`, `configured`, status
  (`disabled`/`misconfigured`/`ok`/`failed`), tipo de erro sem
  segredo, última baixa/subida, tabelas falhas, contagens
  locais/remotas e a conta do dono local e **no Neon**
  (`hasPassword` booleano, nunca hash nem string de conexão).

### Antes de publicar a b8

1. No painel do Render, serviço `rush-strike` > Environment:
   conferir se **`NEON_DATABASE_URL` existe** (sem mostrar,
   copiar ou mandar o valor por chat/print). Se não existir ou
   estiver errada, corrigir direto no painel com a string do
   Neon. Como a senha do Neon já apareceu em print/chat antes,
   o certo é **trocar a chave no Neon e atualizar só no
   Render**, sem passar o valor por aqui.
2. Ainda na b7 no ar, chamar uma ação durável de leitura
   (ex.: `getLeaderboard`) uma vez pra forçar a tentativa de
   subida da conta que tá no banco local atual antes do
   reinício do deploy.
3. Publicar o código inteiro num commit só, como sempre
   (nunca `package.json`/`bun.lock`/`sdk/` da Muse), conferindo
   tamanho/SHA no repo, inclusive `drizzle/` e
   `drizzle/meta/_journal.json`.
4. No repo, além do marcador do `/health` pra `b20261231-8`,
   atualizar a ponte Neon do `server/src/index.ts` pra dizer
   que é externa e se tá configurada (adaptar os nomes aos do
   arquivo, sem expor valor nenhum):

   ```ts
   const connectionString = validNeonConnectionString(
     process.env.NEON_DATABASE_URL ?? process.env.DATABASE_URL,
   );
   if (!connectionString) {
     return {
       enabled: false,
       external: true,
       configured: false,
       results: [],
       error: null,
     };
   }
   const result = await runNeonHttpSql(connectionString, queries);
   return { ...result, external: true, configured: true };
   ```

   Standalone antigo sem esses campos também é reconhecido
   como externo pelo `viewer` sem `source`, mas a ponte nova é
   o diagnóstico certo.
5. No `render.yaml` do repo, declarar a variável sem valor
   (mantendo `HOST`/`DATA_DIR`/`PORT` como estão), pra
   sincronização de Blueprint não apagar a variável do painel:

   ```yaml
   envVars:
     - key: NEON_DATABASE_URL
       sync: false
   ```

6. Mandar o link pro dono permitir/acompanhar o Manual Deploy.

### Depois do deploy, antes de pedir pra ele entrar

1. `/health` e `buildInfo` têm que mostrar `b20261231-8`.
2. Chamar **`persistenceInfo`** e conferir:
   `external: true`, `configured: true`, `status: "ok"`,
   `lastPushFailed: false` e `ownerRemote` presente com
   2.955 pontos no bot (ou mais), XP ≥ 1.900,
   `character: "bebe-stive"`, `verified: true`,
   `playerId: 10000001` e `hasPassword: true`.
   - `status: "misconfigured"`: variável ausente/inválida no
     Render. Corrigir no painel e redeployar/reiniciar; não
     pedir pra ele entrar nem criar conta antes disso.
   - `status: "failed"`: Neon configurado mas escrita/leitura
     falhando; olhar `errorKind`/`failedTables` e corrigir a
     causa (chave trocada, banco/branch errado, Neon fora).
   - `status: "ok"` mas `ownerRemote: null`: o Neon tá
     funcionando, mas a conta não estava lá (banco vazio ou
     conta só no local efêmero da b7). Nesse caso o resgate de
     uso único já existente pode ser necessário **uma última
     vez**; depois do Entrar, a b8 só confirma sucesso com a
     conta gravada e relida no Neon. Não prometer "sem código"
     antes de ver `ownerRemote` presente.
3. Só então pedir pra ele abrir o jogo, conferir o rodapé
   `b20261231-8` e entrar com nome/senha. Menu tem que mostrar
   Diamante I/2.955/Nv. 11 com o Bebê Stive equipado.
4. Prova final de persistência: fechar e reabrir o jogo;
   depois, com o servidor dormindo/reiniciando (ou um deploy
   controlado), abrir de novo e confirmar conta, patente,
   nível e personagem **sem código**. Só dizer que corrigiu
   definitivamente depois dessa prova no celular dele.

## b20261231-9 — causa provada: Render sem NEON_DATABASE_URL

Print do dono já na `b20261231-8`: "O servidor ainda tá
carregando as contas guardadas. Espera alguns segundos —
tento de novo sozinho, e tua conta não foi apagada." e não
entrava. Diagnóstico chamado no servidor público nesta
data: `/health` e `buildInfo` em `b20261231-8`, e
**`persistenceInfo` respondeu `status: "misconfigured"`,
`external: true`, `configured: false`,
`pullOutcome: "misconfigured"`, `pullEverSucceeded: false`,
`localProfiles: 0`, `localPlayers: 0`, `ownerLocal: null`,
`ownerRemote: null`**. Ou seja: o serviço no Render está
**sem `NEON_DATABASE_URL` válida** (variável ausente,
errada, ou apagada por sincronização de Blueprint — o
`render.yaml` não a declarava). Sem ela, conta nenhuma tem
onde morar de forma durável: era isso que fazia a conta
sumir a cada reinício/deploy/503, e a b8, falhando fechada,
transformou isso em "carregando pra sempre". **Código
nenhum corrige variável que não existe no painel** — os
passos 1–2 abaixo são obrigatórios e vêm antes de pedir
pro dono entrar.

Correção `b20261231-9` no código:

- `misconfigured` vira resposta **terminal**
  (`server_misconfigured`): a tela para de repetir
  `server_loading` por ~1 minuto a cada toque, mantém nome
  e senha e mostra o aviso honesto nomeando a variável que
  falta. Esperar não configura servidor.
- Resgate da conta exata do dono **sem código de
  recuperação** (pedido dele: entrar só com nome e senha):
  uso único, até **2027-01-04 23:59:59 -03**, só com o
  perfil salvo neste aparelho apresentado, só sem hash
  guardado em lugar nenhum e só com a baixa do Neon
  completa provando que não há conta guardada pra tomar.
  Recria em **Diamante I/2.955, Nv. 11, Bebê Stive
  equipado**, verificado, ID 10000001, e só responde
  sucesso depois da subida confirmada com leitura de volta
  no Neon (b8) — nasce durável, sobrevive a reinício.
- Campo CÓDIGO DE RECUPERAÇÃO removido da tela de vez.

### Antes de publicar a b9 (obrigatório, nesta ordem)

1. **Painel do Render**, serviço `rush-strike` >
   Environment: conferir se **`NEON_DATABASE_URL` existe**
   (sem mostrar, copiar ou mandar o valor por chat/print).
   Como a senha do Neon já apareceu em print/chat antes, o
   certo é **trocar a chave no Neon e colar a string nova
   só no Render**. Se a variável existir mas estiver
   errada (banco/branch trocado, valor cortado), corrigir
   ali. Sem este passo, a b9 só mostra o aviso terminal —
   ninguém entra.
2. No repo, declarar a variável sem valor no
   `render.yaml` (mantendo `HOST`/`DATA_DIR`/`PORT`), pra
   sincronização de Blueprint nunca mais apagá-la:

   ```yaml
   envVars:
     - key: NEON_DATABASE_URL
       sync: false
   ```

   E conferir a ponte do `server/src/index.ts` do repo
   (snippet da seção b8): ela precisa ler
   `NEON_DATABASE_URL ?? DATABASE_URL`, validar com
   `validNeonConnectionString` e responder
   `external: true` + `configured` certo. Ponte que não lê
   a variável produz o mesmo `misconfigured`.
3. Publicar o código inteiro num commit só (nunca
   `package.json`/`bun.lock`/`sdk/` da Muse), marcador do
   `/health` pra `b20261231-9`, conferindo tamanho/SHA no
   repo, inclusive `drizzle/`.
4. Mandar o link pro dono permitir/acompanhar o Manual
   Deploy. **Não compartilhar o link do jogo com mais
   ninguém antes de o dono entrar** (janela do resgate sem
   código fecha no primeiro Entrar dele).

### Depois do deploy, antes de pedir pra ele entrar

1. `/health` e `buildInfo` em `b20261231-9`.
2. Chamar **`persistenceInfo`** uma vez (pode demorar:
   fila das ações duráveis) e conferir `external: true`,
   `configured: true`, `status: "ok"`,
   `lastPushFailed: false`.
   - Ainda `misconfigured`: variável continua ausente/
     inválida ou a ponte do repo não a lê. Voltar ao passo
     1–2; não pedir pra ele entrar nem criar conta.
   - `failed`: olhar `errorKind`/`failedTables` (chave
     trocada sem atualizar o Render, banco errado, Neon
     fora).
   - `ok` com `ownerRemote` presente (2.955+ no bot,
     XP ≥ 1.900, `character: "bebe-stive"`,
     `verified: true`, `playerId: 10000001`,
     `hasPassword: true`): a conta estava no Neon; ele
     entra com nome e senha, sem código.
   - `ok` com `ownerRemote: null`: Neon funcionando mas
     vazio (a conta nunca chegou lá). O resgate sem código
     da b9 recria a conta no Entrar dele, já confirmada no
     Neon antes de responder sucesso.
3. Só então pedir pra ele abrir o jogo, conferir o rodapé
   `b20261231-9` e entrar com nome e senha — **sem
   código**. Menu: Diamante I/2.955/Nv. 11, Bebê Stive
   equipado.
4. Prova final de persistência: fechar e reabrir; depois,
   com o servidor dormindo/reiniciando (ou deploy
   controlado), abrir de novo e confirmar conta, patente,
   nível e personagem **sem código**. Só dizer que
   corrigiu definitivamente depois dessa prova no celular
   dele. Se aparecer o aviso terminal nomeando
   `NEON_DATABASE_URL`, a variável sumiu de novo do painel
   — é configuração, não a conta dele.

## b20261231-10 — Neon certo, mas vazio; resgate exigia perfil salvo

O dono colocou a `NEON_DATABASE_URL` certa no Render e o deploy
`b20261231-9` ficou Live, mas o Entrar `danielserra` respondeu
"usuário não encontrado", sem perfis salvos neste navegador.
Diagnóstico no servidor público em 2026-12-31: `/health` e
`buildInfo` em `b20261231-9`; **`persistenceInfo` respondeu
`status: "ok"`, `external: true`, `configured: true`,
`pullOutcome: "ok"`, `pullEverSucceeded: true`,
`lastPushFailed: false`, `localProfiles: 0`, `localPlayers: 0`,
`remoteProfiles: 0`, `remotePlayers: 0`, `ownerLocal: null`,
`ownerRemote: null`**. Ou seja: a variável agora está certa e o
Neon responde, mas está vazio — a conta nunca chegou lá.

O resgate da b9 não disparou porque exigia o perfil salvo neste
aparelho apresentado no Entrar. Num navegador sem perfil salvo,
e sem registro nenhum no servidor pra validar chave/token/hash,
essa prova é impossível: o handler caía no "usuário não
encontrado".

Correção `b20261231-10`:

- Só ENTRAR, só nome EXATO `danielserra`, só sem hash guardado
  em lugar nenhum (perfil ou cópia no ranking), só com a baixa
  do Neon completa, janela curta até **2027-01-04 23:59:59 -03**
  e marca nova de uso único
  (`claim:danielserra:2026-12-31-neon-vazio-b10-sem-perfil-salvo`):
  o resgate **não exige perfil salvo nem código**.
- Recria em **Diamante I/2.955 na Contra Bot, Online Bronze
  I/1.000 zerado, Nv. 11 (1.900 XP), Bebê Stive equipado**,
  verificado, ID 10000001, define a senha digitada uma vez e só
  responde sucesso depois da subida confirmada com leitura de
  volta no Neon (b8).
- Com hash guardado, esta porta não abre: vale só a senha
  certa. Nome parecido não ganha nada. A marca fecha a janela
  no primeiro Entrar — **não compartilhar o link antes de o
  dono entrar**.

Publicar igual às anteriores: código inteiro num commit só
(nunca `package.json`/`bun.lock`/`sdk/` da Muse; no repo,
trocar também o marcador do `server/src/index.ts`/`/health` pra
`b20261231-10`, mantendo o resto igual, e conferir
`render.yaml` declarando `NEON_DATABASE_URL` com `sync: false`),
conferir tamanho/SHA no repo (inclusive `drizzle/` até a `0051`
e `drizzle/meta/_journal.json`), mandar o link pro dono
permitir/acompanhar o Manual Deploy. Depois do deploy, antes de
pedir pra ele entrar: `/health`/`buildInfo` em `b20261231-10` e
`persistenceInfo` com `status: "ok"`, `configured: true`,
`lastPushFailed: false` (contagens podem seguir 0 até ele
entrar). Aí ele abre o jogo, confere o rodapé `b20261231-10` e
entra só com nome e senha — sem código, sem precisar de perfil
salvo. Menu: Diamante I/2.955/Nv. 11, Bebê Stive equipado.
Prova final: fechar/reabrir e, depois de o servidor dormir ou
reiniciar, entrar de novo com a mesma senha e confirmar conta,
patente, nível e personagem.

## b20270101-1 — corrida do vídeo de referência (publicar)

Pedido do dono em 2027-01-01, com vídeos de referência do
jeito de andar: a corrida vira a do vídeo em TODOS os
personagens na partida — passo bem aberto com pernas
alternando e joelho dobrando, braços balançando ao
contrário das pernas, corpo inclinado pra onde tá
correndo, pulinho a cada passo, sombra encolhendo no ar
e poeira levantando no pé que apoia (nos dois gráficos).
A fase do passo anda com a distância percorrida, então o
pé não desliza. Só animação (`client/src/game.ts` +
marcador): conta, rank, dano, velocidade, músicas e
gemido intactos; nenhum binário novo, nenhuma migração
nova (`drizzle/` segue até a `0051`).

O dono autorizou publicar em 2027-01-01 ("Pública"):
enviar o código inteiro num commit só (regra acima,
nunca `package.json`/`bun.lock`/`sdk/` da Muse; no repo,
trocar também o marcador do `server/src/index.ts`/
`/health` pra `b20270101-1`, mantendo o resto igual),
conferir tamanho/SHA no repo (inclusive `drizzle/` até a
`0051` e `drizzle/meta/_journal.json`), mandar o link do
Render pro dono permitir/acompanhar o Manual Deploy e só
dizer que atualizou quando `/health`, `buildInfo` E o
rodapé no celular mostrarem `b20270101-1`. Aí ele entra
numa partida, anda com o joystick e confere a corrida
com poeira nos pés em qualquer personagem.

## b20270101-2 — personagem maior e reconhecível (publicar)

Dono testou a b20270101-1 e disse "Não ficou parecido":
o personagem continuava pequeno. Depois pediu menor que
a referência grande, mas maior e reconhecível que o
antigo pequeno. Correção: personagem na partida ~1,5x
maior; Bebê Stive e Cão Brian em pé de frente igual às
fotos (cabeça grande, macacão vermelho/camiseta amarela,
coleira vermelha com medalha), correndo com perna e
braço, pulinho, inclinação e poeira, arma apontando pra
mira; escudo e barra de vida acompanham o novo tamanho.
Auditoria de segurança fechou também o resgate sem prova
da b10: nome público sozinho não reivindica mais a conta
do dono — exige chave salva validada, token do aparelho
dele ou código secreto de recuperação; e o
persistenceInfo público não devolve mais dados da conta
do dono. Sem migração nova (`drizzle/` segue até a
`0051`), músicas e gemido intactos.

Publicar igual às anteriores: código inteiro num commit
só (regra acima, nunca `package.json`/`bun.lock`/`sdk/`
da Muse; no repo, trocar também o marcador do
`server/src/index.ts`/`/health` pra `b20270101-2`,
mantendo o resto igual), conferir tamanho/SHA no repo,
mandar o link do Render pro dono permitir/acompanhar o
Manual Deploy e só dizer que atualizou quando `/health`,
`buildInfo` E o rodapé no celular mostrarem
`b20270101-2`. Aí ele entra numa partida com o Bebê
Stive e confere o tamanho e a corrida.

## b20270101-3 — aparência igual às fotos + Cão Brian RARA (publicar)

Dono testou a b20270101-2 e disse "Não ficou com a
apareceria igual", mandando o vídeo da partida e as fotos
de novo. Correção: Bebê Stive e Cão Brian redesenhados
fiéis às fotos — Bebê de cabeça grandona em formato de
bola de futebol americano, olhos meio caídos, corpinho
pequeno de camiseta amarela e macacão vermelho, tênis
azul e pistola de raios laranja de anéis; Cão branquinho
de perfil, focinho comprido, nariz preto grandão,
coleira vermelha com medalha dourada e pistolinha preta
— cores chapadas e contorno fino, menor que a referência
grande, andando igual ao vídeo (passo aberto em tesoura,
joelho dobrando, braço ao contrário da perna, pulinho,
inclinação pra onde corre e poeira no pé que apoia). E o
Cão Brian virou raridade RARA, liberando na Platina
(2.225) igual ao Robô Neon, a pedido do dono pra ele
conseguir testar — não é mais LENDÁRIA do Mestre; os
textos de prêmio da Platina/Mestre acompanham. Sem
migração nova (`drizzle/` segue até a `0051`), conta,
rank, dano, músicas e gemido intactos.

O dono autorizou publicar em 2027-01-01 ("Pública"):
enviar o código inteiro num commit só (regra acima,
nunca `package.json`/`bun.lock`/`sdk/` da Muse; no repo,
trocar também o marcador do `server/src/index.ts`/
`/health` pra `b20270101-3`, mantendo o resto igual),
conferir tamanho/SHA no repo (inclusive `drizzle/` até a
`0051` e `drizzle/meta/_journal.json`), mandar o link do
Render pro dono permitir/acompanhar o Manual Deploy e só
dizer que atualizou quando `/health`, `buildInfo` E o
rodapé no celular mostrarem `b20270101-3`. Aí ele entra
numa partida com o Bebê Stive e com o Cão Brian e confere
a aparência e o jeito de andar.

## b20270101-4 — menor, braço fora do rosto (publicar)

Dono testou a b20270101-3 e mandou o print/vídeo: "Deixa
menor e ajeita isso, o braço ta estranho colocando no
rosto" e "Olha o jeito de atira". Correção: Bebê Stive e
Cão Brian ~25% menores na partida; a mão da arma fica
presa do lado do corpo, na cintura, com o cotovelo pra
fora — antes ela girava em volta do corpo e, mirando pra
cima, o braço e a arma caíam bem no meio do rosto.
Mirando pra cima a mão abre ainda mais pro lado e desce,
então a arma sobe ao lado da cabeça, fora da silhueta do
rosto; quem gira pra mira é só a arma. A barra de vida
desceu junto do novo tamanho. Só desenho: conta, rank,
dano, velocidade, músicas e gemido intactos; sem migração
nova (`drizzle/` segue até a `0051`).

O dono autorizou publicar em 2027-01-01 ("Pública"):
enviar o código inteiro num commit só (regra acima,
nunca `package.json`/`bun.lock`/`sdk/` da Muse; no repo,
trocar também o marcador do `server/src/index.ts`/
`/health` pra `b20270101-4`, mantendo o resto igual),
conferir tamanho/SHA no repo (inclusive `drizzle/` até a
`0051` e `drizzle/meta/_journal.json`), mandar o link do
Render pro dono permitir/acompanhar o Manual Deploy e só
dizer que atualizou quando `/health`, `buildInfo` E o
rodapé no celular mostrarem `b20270101-4`. Aí ele entra
numa partida com o Bebê Stive, mira pra cima atirando e
confere o tamanho menor e o braço fora do rosto.

## b20270101-5 — menores, cabeça maior e braços do Bebê (publicar)

Dono testou a b20270101-4 e disse "Os 2 não estão
parecidos", mandando as fotos de novo e pedindo "Deixa
assim", menor, com os dois braços do Bebê Stive se
mexendo ao andar e atirar. Correção: Bebê Stive e Cão
Brian menores na partida, mas com a cabeça maior em
proporção e corpo/pernas mais curtos igual às fotos —
Bebê sem a mochila, olhos juntinhos de pálpebra pesada
olhando pra mira e sobrancelha brava grossa; Cão de
focinho mais comprido, nariz preto maior, coleira e
medalha maiores e pistolinha preta simples. Os dois
braços do Bebê são animados: o de trás balança ao
contrário da perna, com cotovelo dobrando e antebraço
de pele saindo da manga amarela, e o da frente acompanha
o passo, dobra o cotovelo e dá o tranco do recuo ao
atirar, sempre do lado do corpo e sem ir pro rosto. Só
desenho: conta, rank, dano, velocidade, músicas e gemido
intactos; sem migração nova (`drizzle/` segue até a
`0051`).

O dono autorizou publicar em 2027-01-01 ("Publica no
GitHub agora"): enviar o código inteiro num commit só
(regra acima, nunca `package.json`/`bun.lock`/`sdk/` da
Muse; no repo, trocar também o marcador do
`server/src/index.ts`/`/health` pra `b20270101-5`,
mantendo o resto igual), conferir tamanho/SHA no repo
(inclusive `drizzle/` até a `0051` e
`drizzle/meta/_journal.json`), mandar o link do Render
pro dono permitir/acompanhar o Manual Deploy e só dizer
que atualizou quando `/health`, `buildInfo` E o rodapé
no celular mostrarem `b20270101-5`. Aí ele entra numa
partida com o Bebê Stive e com o Cão Brian e confere o
tamanho, a cabeça, o nariz e os dois braços do Bebê se
mexendo andando e atirando.

## b20270101-6 — braços correndo + lado/frente/costas (publicar)

Dono pediu "coloca pra movimentar o braço quando corre",
só no Bebê Stive e no Cão Brian, mandou o vídeo de
referência pedindo "pega os lados dele" / "lado frente e
costa" e autorizou publicar ("Pública"). Correção: os
dois braços dos dois balançam bem visível no ritmo da
corrida (o de trás com balanço maior por cima do corpo e
o da arma indo pra frente e pra trás a cada passada, ao
contrário do de trás, sem ir pro rosto mirando pra cima;
parado não balança) e os dois viram com a direção da
corrida igual ao vídeo: de lado mostram o perfil,
correndo pra baixo mostram a frente e correndo pra cima
mostram as costas (Bebê de nuca e bolso do macacão, Cão
de nuca, coleira atrás sem medalha e rabinho no meio),
com pernas e braços acompanhando cada vista. Parado
mantém a última vista e na diagonal não pisca. Só
desenho: conta, rank, dano, velocidade, músicas e gemido
intactos; sem migração nova (`drizzle/` segue até a
`0051`).

O dono autorizou publicar em 2027-01-01 ("Pública"):
enviar o código inteiro pro GitHub num commit só (regra
acima, nunca `package.json`/`bun.lock`/`sdk/` da Muse;
no repo, trocar também o marcador do
`server/src/index.ts`/`/health` pra `b20270101-6`,
mantendo o resto igual), conferir tamanho/SHA no repo
(inclusive `drizzle/` até a `0051` e
`drizzle/meta/_journal.json`), mandar o link do Render
pro dono permitir/acompanhar o Manual Deploy e só dizer
que atualizou quando `/health`, `buildInfo` E o rodapé
no celular mostrarem `b20270101-6`. Aí ele entra numa
partida com o Bebê Stive e com o Cão Brian, corre pros
lados, pra baixo e pra cima conferindo lado/frente/
costas e os braços se mexendo quando corre.

## b20270101-7 — Cão Brian igual à imagem + Bebê Stive das imagens (publicar)

Dono mandou o print da partida e pediu "deixa o cão brian
mais parecido com o da imagem", depois mandou as imagens
do Bebê Stive na partida pedindo "deixa assim" e autorizou
publicar ("Pública"). Correção: Cão Brian redesenhado
igual ao da imagem nas três vistas (lado/frente/costas) —
cabeça quadradinha de topo achatado, focinho curto com o
nariz preto enorme em oval em pé cobrindo a frente da
cara, olhos pequenos juntinhos no topo, orelhinha curta
atrás, coleira vermelha grossa e reta com a medalha
dourada no meio, corpo trapezoidal branquinho em pé,
patinhas curtas e largas e pistolinha preta pequena.
Bebê Stive igual às imagens dele: calça azul (o vermelho
é só o peito/alças do macacão), botão branco grandão no
peito, tênis clarinho, olhos maiores e os dois braços
segurando a arma enquanto atira — sem atirar, o braço de
trás volta a balançar correndo. Os braços dos dois
continuam balançando ao correr e as vistas
lado/frente/costas da b20270101-6 ficam iguais. Só
desenho: conta, rank, dano, velocidade, músicas e gemido
intactos; sem migração nova (`drizzle/` segue até a
`0051`).

O dono autorizou publicar em 2027-01-01 ("Pública"):
enviar o código inteiro pro GitHub num commit só (regra
acima, nunca `package.json`/`bun.lock`/`sdk/` da Muse;
no repo, trocar também o marcador do
`server/src/index.ts`/`/health` pra `b20270101-7`,
mantendo o resto igual), conferir tamanho/SHA no repo
(inclusive `drizzle/` até a `0051` e
`drizzle/meta/_journal.json`), mandar o link do Render
pro dono permitir/acompanhar o Manual Deploy e só dizer
que atualizou quando `/health`, `buildInfo` E o rodapé
no celular mostrarem `b20270101-7`. Aí ele entra numa
partida com o Cão Brian e com o Bebê Stive, corre pros
lados, pra baixo e pra cima conferindo lado/frente/
costas, o nariz/coleira do Cão, a calça azul e o botão
branco do Bebê e os dois braços dele na arma atirando.

## b20270101-8 — Cão/Bebê maiores e reconhecíveis (publicar)

Dono testou a b20270101-7, mandou os recortes da partida,
disse "olha a diferença", mandou continuar tentando e
autorizou publicar ("Pública"). Correção: no tamanho da
-7 os detalhes sumiam no celular e o Cão virava um
branquinho sem focinho. Cão Brian e Bebê Stive ~30%
maiores na partida, com os traços exagerados das imagens
de referência — Cão de focinho comprido projetado pra
frente com o nariz preto enorme na ponta (de frente,
focinho no meio da cara com o nariz grandão), olhos
juntinhos no topo, orelhas caídas, coleira vermelha
grossa com medalha dourada, corpo branquinho estreito,
bracinhos finos e patinhas compridas; Bebê de cabeça
ainda maior em proporção, olhos grandões de pálpebra
caída, sobrancelha brava, camiseta amarela, macacão
vermelho de botão branco, calça azul e o fuzil preto
comprido das imagens segurado com os DOIS braços o tempo
todo, balançando com a corrida e dando o tranco do
recuo. Lado/frente/costas continuam virando com a
direção da corrida e os braços continuam balançando ao
correr. Só desenho dos dois: conta, rank, dano,
velocidade, músicas e gemido intactos; sem migração nova
(`drizzle/` segue até a `0051`).

O dono autorizou publicar em 2027-01-01 ("Pública"):
enviar o código inteiro pro GitHub num commit só (regra
acima, nunca `package.json`/`bun.lock`/`sdk/` da Muse;
no repo, trocar também o marcador do
`server/src/index.ts`/`/health` pra `b20270101-8`,
mantendo o resto igual), conferir tamanho/SHA no repo
(inclusive `drizzle/` até a `0051` e
`drizzle/meta/_journal.json`), mandar o link do Render
pro dono permitir/acompanhar o Manual Deploy e só dizer
que atualizou quando `/health`, `buildInfo` E o rodapé
no celular mostrarem `b20270101-8`. Aí ele entra numa
partida com o Cão Brian e com o Bebê Stive, corre pros
lados, pra baixo e pra cima conferindo lado/frente/
costas, o focinho/nariz/coleira do Cão, a cabeça/olhos/
fuzil com os dois braços do Bebê e o tamanho maior dos
dois.

## b20270101-9 — Cão Brian e Bebê Stive iguais às imagens (publicar)

Dono mandou a imagem do Cão Brian de costas correndo pra
cima ("deixa o cão brian assim") e a do Bebê Stive com o
fuzil no peito ("o bebê STIVE tem que fica assim
também"). Correção só de desenho dos dois: Cão estreito e
comprido de costas, cabeça quadradinha, orelhinhas/braços
curtos, coleira vermelha grossa no meio do corpo,
patinha alternando e sombra marcada do lado (frente/lado
na mesma proporção, focinho/nariz/coleira/medalha quando
aparecem; pistolinha guardada do lado da perna correndo
de costas sem atirar); Bebê de cabeça enorme oval, poucos
fiozinhos, olhos grandes bravos juntinhos, orelhinha
lateral, camisa amarela, macacão vermelho de botão
branco grande, calça azul, tênis azul clarinho e fuzil
preto comprido no peito com os dois braços atirando, sem
cobrir o rosto (correndo sem atirar, o braço de trás
balança). Conta, rank, XP, dano, velocidade, músicas e
gemido intactos; sem migração nova (`drizzle/` segue até
a `0051`); versão visível continua v1.0.

Publicar no fluxo já autorizado: enviar o código inteiro
pro GitHub num commit só (nunca `package.json`/`bun.lock`/
`sdk/` da Muse; no repo, trocar também o marcador do
`server/src/index.ts`/`/health` pra `b20270101-9`,
mantendo o resto igual), conferir tamanho/SHA no repo
(inclusive `drizzle/` até a `0051` e
`drizzle/meta/_journal.json`), mandar o link do Render
pro dono permitir/acompanhar o Manual Deploy e só dizer
que atualizou quando `/health`, `buildInfo` E o rodapé no
celular mostrarem `b20270101-9`. Aí ele entra numa
partida com o Cão Brian correndo pra cima, pra baixo e
pros lados, e com o Bebê Stive atirando e correndo, e
confere os dois contra as imagens que mandou.

## b20270101-10 — refinamento dos dois contra as imagens (publicar)

Dono reforçou "fica 1 hora tentando deixa igual" e "não
me manda agora": refinamento sem pressa do Cão Brian e
do Bebê Stive contra as imagens dele, conferindo
lado/frente/costas e tamanho real de partida em prévia
rasterizada do próprio desenho do `game.ts`. Cão de
costas com cabeça mais quadradinha de topo achatado,
corpo na largura da cabeça, bracinhos curtos acima da
coleira mais fina no meio do corpo, focinho mais
comprido de frente e orelha caída mais longa de lado;
Bebê com orelhinha lateral visível, queixo mais
redondo, pernas azuis mais grossas e fuzil mais comprido
(coronha atrás do corpo) na altura do peito, mão de
apoio mais pra frente no guarda-mão. Só desenho: conta,
rank, XP, dano, velocidade, músicas e gemido intactos;
sem migração nova; v1.0 visível igual.

Publicar igual à b9: código inteiro num commit só
(nunca `package.json`/`bun.lock`/`sdk/` da Muse; no
repo, marcador do `server/src/index.ts`/`/health` pra
`b20270101-10`), conferir tamanho/SHA no repo, mandar o
link do Render pro dono fazer o Manual Deploy e só dizer
que atualizou quando `/health`, `buildInfo` E o rodapé
no celular mostrarem `b20270101-10`.

## b20270101-11 — os dois maiores e legíveis, igual ao vídeo (publicar)

Dono mandou o vídeo do Bebê Stive na arena (personagem
grande e legível, cabeça oval enorme com fiozinhos,
olhos grandes, macacão vermelho de botões brancos,
camisa amarela, calça azul, tênis claros, fuzil preto
com os dois braços; correndo vira lado/frente/costas, de
costas nuca/cabeça grande e macacão, atirando arma
abaixo dos olhos sem cobrir o rosto) e reclamou que o
Cão tava "muito feio" no print dele. Correção: os dois
maiores na partida; Bebê de cabeça ainda maior, olhos
maiores, fiozinhos em volta da cabeça, dois botões
brancos nas alças e fuzil atravessado no peito com os
dois braços também de frente; Cão maior, braços de
frente mais junto do corpo, focinho/nariz/coleira/
medalha bem visíveis. Só desenho; sem migração nova;
v1.0 visível igual. Publicar igual às anteriores:
código inteiro num commit só (nunca
`package.json`/`bun.lock`/`sdk/`; marcador do
`server/src/index.ts`/`/health` pra `b20270101-11`),
conferir SHA no repo, Manual Deploy do dono e só dizer
que atualizou com `/health`, `buildInfo` e rodapé em
`b20270101-11`.


## b20270101-12 — refinamento com calma dos dois (publicar)

Dono pediu pra ficar 1 hora tentando deixar igual e não
mandar versão apressada. Refinamento a partir da b11,
conferido em prévia rasterizada do desenho real do
`game.ts` (lado/frente/costas e tamanho de celular):
barra de vida acima da cabeça sem cobrir os olhos, os
dois maiores e legíveis, Cão estreito/comprido de costas
com coleira vermelha no pescoço e medalha dourada,
focinho mais curto com nariz preto grande, olhos
redondos e braços pendurados/balançando; Bebê de cabeça
oval enorme arredondada, olhos grandes, fiozinhos
curtos, macacão vermelho de botões brancos, calça azul,
tênis claros e fuzil preto no peito com os dois braços,
sem linha atravessando a nuca. Só desenho; conta, rank,
XP, dano, velocidade, músicas e gemido intactos; sem
migração nova; v1.0 visível igual. Publicar igual às
anteriores: código inteiro num commit só (nunca
`package.json`/`bun.lock`/`sdk/`; marcador do
`server/src/index.ts`/`/health` pra `b20270101-12`),
conferir SHA no repo, Manual Deploy do dono e só dizer
que atualizou com `/health`, `buildInfo` e rodapé em
`b20270101-12`.


## b20270101-13 — vídeo novo do Cão + fidelidade dos dois (publicar)

Dono mandou vídeo novo do Cão Brian na arena e pediu pra
não parar até deixar os dois idênticos às referências.
Quadros do vídeo comparados com o desenho atual: Cão
inclinando o corpo inteiro na direção da corrida,
focinho curto, cabeça quadradinha, de costas corpo
comprido/vertical com braços curtos ao lado do tronco,
coleira vermelha grossa e curva bem visível, sola da
patinha aparecendo, sombra marcada e pistolinha do
lado sem cobrir o corpo; Bebê de cabeça mais larga que
alta, olhos grandes em diagonal de lado com pupila na
borda, macacão vermelho de botões brancos, calça azul
e fuzil no peito com os dois braços e dedos no
guarda-mão. Só desenho; conta, rank, XP, dano,
velocidade, músicas e gemido intactos; sem migração
nova; v1.0 visível igual. Publicar igual às anteriores:
código inteiro num commit só (nunca
`package.json`/`bun.lock`/`sdk/`; marcador do
`server/src/index.ts`/`/health` pra `b20270101-13`),
conferir SHA no repo, Manual Deploy do dono e só dizer
que atualizou com `/health`, `buildInfo` e rodapé em
`b20270101-13`.

## b20270101-14 — fidelidade dos dois conferida em prévia (publicar)

Rodada com calma a partir da b13, comparando imagem e
vídeo do Cão Brian e do Bebê Stive em lado/frente/costas,
correndo e atirando, em prévia do desenho real no
tamanho do celular: Bebê de orelhinha pequena, olhos bem
abertos com sobrancelha brava por cima, macacão curto
de um botão branco grande, calça azul na cintura,
pernas abertas e fuzil em diagonal no peito de frente/
costas; Cão de focinho curto, olhos menores com
pálpebra caída, braços curtos/grossos e rabinho curto.
Só desenho; conta, rank, XP, dano, velocidade, músicas
e gemido intactos; sem migração nova; v1.0 visível
igual. Publicar igual às anteriores: código inteiro num
commit só (nunca `package.json`/`bun.lock`/`sdk/`;
marcador do `server/src/index.ts`/`/health` pra
`b20270101-14`), conferir SHA no repo, Manual Deploy do
dono e só dizer que atualizou com `/health`, `buildInfo`
e rodapé em `b20270101-14`.

## b20270101-15 — tamanho menor aprovado + andar dos vídeos (publicar)

Correção do dono: NÃO deixar o personagem grande; os
vídeos ampliados são só referência do jeito de
andar/correr. Bebê Stive e Cão Brian voltam ao tamanho
menor aprovado na arena (~20% menores que a -14), Bebê
com olhos normais e cabeça sem exagero; movimento dos
vídeos mantido (gingado a cada passo, pé cruzando um
pouquinho de frente/costas, cabeça firme compensando,
braços ao contrário das pernas, lado/frente/costas).
Barra de vida, sombra e anel acompanham. Só
desenho/animação; conta, rank, XP, dano, velocidade,
músicas e gemido intactos; sem migração nova; v1.0
visível igual. Publicar igual às anteriores: código
inteiro num commit só (nunca
`package.json`/`bun.lock`/`sdk/`; marcador do
`server/src/index.ts`/`/health` pra `b20270101-15`),
conferir SHA no repo, Manual Deploy do dono e só dizer
que atualizou com `/health`, `buildInfo` e rodapé em
`b20270101-15`.

## b20270101-16 — os dois grandes/compridos igual às referências (publicar)

Correção do dono: ele NÃO pediu pra voltar a tamanho
menor; mandou imagens/vídeos com o Bebê Stive grande e o
Cão Brian comprido/legível e pediu os dois idênticos às
referências. Desfaz a redução da b15 e passa um pouco
dela: Bebê grande, cabeça enorme mais larga que o
corpinho, olhos grandões ovais juntinhos e sobrancelha
brava; Cão estreito e comprido (esticado na vertical),
olhos/nariz maiores, coleira vermelha mais grossa e
medalha maior. Lado/frente/costas, correndo e atirando;
barra de vida, sombra e anel acompanham sem cobrir os
olhos. Só desenho; conta, rank, XP, dano, velocidade,
músicas e gemido intactos; sem migração nova; v1.0
visível igual. Publicar igual às anteriores: código
inteiro num commit só (nunca
`package.json`/`bun.lock`/`sdk/`; marcador do
`server/src/index.ts`/`/health` pra `b20270101-16`),
conferir SHA no repo, Manual Deploy do dono e só dizer
que atualizou com `/health`, `buildInfo` e rodapé em
`b20270101-16`.

## b20270101-17 — tamanho menor + só o andar dos vídeos (publicar)

Correção do dono ("Não deixa grande eu só quero que tu
pega a referência do jeito que ele anda") e ordem de
publicar ("Pública"): desfaz o tamanho grande da b16 —
Bebê Stive e Cão Brian voltam ao tamanho menor já
aprovado na arena (~20% menores), Bebê com cabeça e
olhos em proporção normal, sem olhão exagerado e sem o
esticão vertical do Cão. Dos vídeos fica só o jeito de
andar/correr: gingado do corpo a cada passo, braços
balançando ao contrário das pernas, pulinho, cabeça
firme compensando o gingado, pé cruzando um pouquinho
pra dentro de frente/costas e lado/frente/costas
virando com a direção da corrida. Barra de vida, sombra
e anel da base descem junto do tamanho. Só
desenho/animação; conta, rank, XP, dano, velocidade,
músicas e gemido intactos; sem migração nova; v1.0
visível igual. Publicar igual às anteriores: código
inteiro num commit só (nunca
`package.json`/`bun.lock`/`sdk/`; marcador do
`server/src/index.ts`/`/health` pra `b20270101-17`),
conferir SHA no repo, Manual Deploy do dono e só dizer
que atualizou com `/health`, `buildInfo` e rodapé em
`b20270101-17`.

## b20270101-18 — Cão Brian mais largo/gordinho (publicar)

Dono testou a b16, mandou print e disse que o Cão Brian
"tá fino e comprido", reenviando a referência de costas:
proporção corrigida — cabeça e corpo bem mais largos e
gordinhos (largura da cabeça parecida com a do corpo),
tronco e perninhas mais curtos, coleira vermelha grossa
atravessando o meio, medalha maior, patinhas curtas e
grossas, braços abertos pra fora do corpo largo.
Focinho/nariz/medalha de frente e de lado e costas sem
rosto coerentes; sombra, anel da base e barra de vida
acompanham a nova largura/altura. Só desenho; conta,
rank, XP, dano, velocidade, músicas e gemido intactos;
sem migração nova; v1.0 visível igual. Publicar igual às
anteriores: código inteiro num commit só (nunca
`package.json`/`bun.lock`/`sdk/`; marcador do
`server/src/index.ts`/`/health` pra `b20270101-18`),
conferir SHA no repo, Manual Deploy do dono e só dizer
que atualizou com `/health`, `buildInfo` e rodapé em
`b20270101-18`.
Perspectiva de cima também: corpo encurtado na vertical,
topo da cabeça e costas predominando de costas/frente,
patinhas embaixo/lados, sombra deslocada.

## b20270101-19 a b20270101-40 — personagens por sprite + X1 Local (publicar)

Rodadas aprovadas pelo dono em previa: Bebê Stive e Cão Brian
usando o desenho aprovado como sprite (frente/costas/lado),
braços segurando a arma pra frente, braços menores, costas com
braços virados pra lá, pé andando nos dois na velocidade do
jogo, Soldado Humano removido (só Bebê Stive e Cão Brian) e
botões do X1 Local corrigidos (estavam gigantes/esticados).
Marcador b20270101-40 nos três lugares. Sem migração nova
(drizzle até 0051); conta/rank/XP/dano/músicas/gemido intactos;
v1.0 visível igual.

ATENÇÃO assets: os 6 sprites webp novos não sobem como binário
pelo envio de snapshot (só texto). No repo eles vão como
módulos de texto `client/src/assets/*-data.ts` (data URI do
webp aprovado) e o `client/src/game.ts` do repo importa
desses módulos. No espaço da Muse os webp continuam em
`client/src/assets/*.webp` e o game.ts importa deles. Todo
envio futuro precisa repetir essa troca no staging, senão o
build do Render quebra por asset faltando. Nunca enviar
`package.json`/`bun.lock`/`sdk/` daqui. Conferir SHA no repo,
Manual Deploy do dono e só dizer que atualizou com /health,
buildInfo e rodapé em b20270101-40.

## b20270101-41 a b20270101-51 — personagens novos, Coragem inteiro, sem Rei Julien (publicar)

Rodadas aprovadas pelo dono em prévia depois da b20270101-40
(última publicada no GitHub): personagens ~20% menores na
partida e botões mais separados (b41/b42); personagens novos
liberados desde o começo — Alien cinza, Tung Tung sem
taco/escudo, Homer, Peter, Kick e Coragem, frente/lado/costas
por sprite com sombra embaixo de todos (b43); remoções a
pedido do dono (b44/b45 e o Rei Julien na b51 — ficam 8
personagens: Alien, Tung Tung, Homer, Peter, Kick, Coragem,
Cão Brian na Platina e Bebê Stive no Diamante); Coragem
refeito inteiro com olhões e nariz, sem a bola rosa, com os
desenhos embutidos no código em `client/src/coragem-sprites.ts`
(b46-b48); vista por cima da cabeça testada na b49 e
DESLIGADA na b50 a pedido do dono ("deixaCOMO TAVA") — vale o
sprite frente/lado/costas de antes. Marcador b20270101-51 nos
três lugares (App.tsx, actions.ts e o `/health` do
`server/src/index.ts` do repo). Sem migração nova (drizzle até
0051); conta/rank/XP/dano/músicas/gemido intactos; v1.0
visível igual.

ATENÇÃO assets: os sprites/cartões webp novos (Alien, Tung
Tung, Homer, Peter, Kick, cartão do Coragem e os de Bebê
Stive/Cão Brian) não sobem como binário pelo envio de
snapshot (só texto). No repo eles vão como módulos de texto
`client/src/assets/*-data.ts` (data URI do webp aprovado) e o
`client/src/game.ts`/`client/src/App.tsx` do repo importam
desses módulos. No espaço da Muse os webp continuam em
`client/src/assets/*.webp` e o código importa deles. Todo
envio futuro precisa repetir essa troca no staging, senão o
build do Render quebra por asset faltando. Nunca enviar
`package.json`/`bun.lock`/`sdk/` daqui. Conferir SHA no repo,
Manual Deploy do dono e só dizer que atualizou com /health,
buildInfo e rodapé em b20270101-51.

## b20270101-52 a b20270101-53 — personagens menores na partida (publicar)

Dono testou a b20270101-51 (já publicada no GitHub) e achou
os personagens grandes na partida: "Os personagens ta grande
deixa menor" (b52, sprite de 1.3 pra 1.0, ~23% menores) e,
vendo a prévia, "Deixa meno" de novo (b53, de 1.0 pra 0.8,
mais ~20% menores). Sombra, anel e barrinha de vida encolhem
junto; área de acerto, dano, velocidade e jogabilidade não
mudam. Só o cliente muda (game.ts/App.tsx); no servidor só o
marcador sobe pra alinhar. Dono viu a prévia da b53, disse
"Pronto" e mandou: "Agora sobe pro GitHub num commit só".
Marcador b20270101-53 nos três lugares (App.tsx, actions.ts
e o `/health` do `server/src/index.ts` do repo). Sem migração
nova (drizzle até 0051); conta/rank/XP/dano/músicas/gemido
intactos; v1.0 visível igual.

Publicar igual às anteriores: código inteiro num commit só
(nunca `package.json`/`bun.lock`/`sdk/` da Muse; assets webp
vão como módulos de texto `client/src/assets/*-data.ts` no
repo, como na seção da b41-b51), conferir tamanho/SHA no repo
arquivo a arquivo (inclusive `drizzle/` até a 0051), mandar o
link pro dono permitir/acompanhar, Manual Deploy do dono no
Render e só dizer que atualizou com `/health`, `buildInfo` e
rodapé no celular em b20270101-53.

## b20270102-1 a b20270102-2 — arena larga entre as linhas, botões embaixo fora (publicar)

Dono aprovou a prévia da arena com os botões fora
("Deixa desse jeito mais não muda o estilo dos botões",
depois "Coloca mais pra cima a arena", b20270102-1:
arena logo abaixo do placar, faixa de baixo só pros
botões, chão claro do tema em volta sem escuro), viu
no celular e achou pequena ("Ficou muito pequeno" +
foto de referência: "Assim"). Na b20270102-2 a arena
fica larga igual à foto: quase de borda a borda, logo
abaixo do placar, terminando a ~76% da altura da tela,
com os botões todos embaixo fora dela sobre o chão
claro do tema (areia clara na Base no Deserto); o
conjunto padrão de botões encolhe junto em tela mais
baixa pra caber na faixa, mesmo estilo. X1 Local e
modo expandido como tavam. Só o cliente muda
(game.ts/layout.ts/App.tsx); no servidor só o marcador
sobe pra alinhar. Conta, patente, pontos, XP, dano,
músicas e gemido intactos; sem migração nova (drizzle
até 0051); v1.0 visível igual. Dono viu essa versão,
disse "Eu quero essa versão" e mandou: "Publica agora
no GitHub num commit só" — sem a câmera inclinada
testada depois e descartada por ele ("Deixa esse como
tava"); o 3D estilo Free Fire fica pra outro jogo
separado, sem mexer neste.

Publicar igual às anteriores: código inteiro num commit
só (nunca `package.json`/`bun.lock`/`sdk/` da Muse;
assets webp vão como módulos de texto
`client/src/assets/*-data.ts` no repo, como na seção
da b41-b51; marcador do `server/src/index.ts`/`/health`
pra `b20270102-2`), conferir tamanho/SHA no repo
arquivo a arquivo (inclusive `drizzle/` até a 0051),
mandar o link pro dono permitir/acompanhar, Manual
Deploy do dono no Render e só dizer que atualizou com
`/health`, `buildInfo` e rodapé no celular em
b20270102-2.
