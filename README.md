# Rush Strike — código-fonte

Jogo de tiro x1 pra celular (React + TypeScript no cliente, ações de
servidor em TypeScript, SQLite via Drizzle). Criado por Daniel Serra.

Versão do jogo neste pacote: **v224** (rodapé do jogo: v1.0).

Atualização de 2026-12-29 (3): dois jogos — este Rush Strike
principal volta a ser RANQUEADA ONLINE e a versão contra IA
será outro jogo offline separado. COMEÇAR na Ranqueada BR
procura outro jogador de verdade por até 10 segundos
("Procurando adversário… (Xs)" + CANCELAR BUSCA, sem texto
longo de explicação); se não achar ninguém, cai contra a IA
no nível da patente, com nome brasileiro e sem "BOT" no
nome. Botão do lobby continua RANQUEADA / Vale rank, Sala X1
com amigo mantida, Top Regional só de contas reais, vitória
sem botão REVANCHE, conta/pontos intactos, rodapé v1.0,
músicas e gemido intactos. Arquivos alterados:
`client/src/App.tsx`, `client/src/theme.css`, `space.json` e
este `README.md`. Nenhuma migração nova (a busca online do
servidor já existia: findMatch/pollMatch), nenhum binário novo.

Atualização de 2026-12-29 (2): três pedidos do dono, sem
mexer em conta/pontos, rodapé v1.0, músicas nem gemido.
1) Tela de VITÓRIA sem botão REVANCHE (só MENU, ocupando a
linha inteira) — vale online, contra a IA/Bot e X1 Local; na
derrota a REVANCHE continua como estava.
2) Ranqueada contra IA: COMEÇAR abre contagem limpa de 10
segundos ("Entrando na partida…" + número grande 10→1 +
CANCELAR), sem texto de procurando jogador online nem de 20
segundos. Cancelar durante a contagem não perde pontos: a
partida só é registrada no servidor quando a contagem acaba
e a partida começa de verdade.
3) Nomes dos adversários IA todos brasileiros e sem "BOT" no
nome (rico, biel, duda, rafa10, thiaguinho...), sem código
tipo ebi2h e sem prefixo bot_ — na barrinha, no anúncio do
round, na tela final e no Duo.
Arquivos alterados: `client/src/App.tsx`,
`client/src/theme.css`, `client/src/game.ts` e este
`README.md`. Nenhuma migração nova, nenhum binário novo.

Atualização de 2026-12-29: Ranqueada contra IA (divisão
contra IA, estilo eFootball). COMEÇAR na Ranqueada entra
direto contra o Bot/IA, sem buscar jogador real e sem
espera de 20 segundos; vale pontos/XP/patente pela tabela
da patente atual e a dificuldade da IA sai da patente
(fácil Bronze/Prata/Ouro, normal Platina, difícil
Diamante/Mestre). O Top Regional continua a disputa entre
contas reais: quem tem mais pontos contra a IA fica na
frente, uma linha por conta, sem bots na tabela. BOT
(treino), X1 LOCAL e SALA X1 com amigo continuam como
estavam. Nenhuma conta/ponto foi alterado por esta
mudança. Rodapé continua v1.0, músicas e gemido intactos.
Arquivos alterados: `client/src/App.tsx`,
`client/src/theme.css`, `server/src/actions.ts` (janela
vencida de recuperação da conta do dono fechada de vez),
`space.json` e este `README.md`.

Novidade da v224: print do Render às 22:03 de 2026-12-28,
depois do deploy da v223 — ENTRAR danielserra com a senha
oculta e o erro genérico "O servidor do jogo deu erro agora
e não consegui terminar", duas tentativas. Ou seja, a ação
estourou exceção (500) em vez de entrar ou de pedir pra
esperar. Causas no caminho standalone Render/Neon: tabela/
coluna nova (owner_repairs, profile_friends,
profiles.player_id) ausente no banco LOCAL do servidor
externo fazia o select das marcas e o de perfis lançarem
direto no Entrar; o lote único de ~76 comandos de preparar
tabelas no Neon caía inteiro se um comando fosse recusado;
tabela nova ausente/recusando no Neon derrubava a baixa das
contas; e Neon lento/acordando segurava a fila das ações
duráveis até a chamada estourar o tempo. Correção: autocura
do schema local antes da baixa (cria owner_repairs/
profile_friends/action_attempts e a coluna player_id se
faltarem), marcas de reparo fail-soft (nunca lançam),
preparar tabelas no Neon em duas fases (CREATE depois
ALTER) com fallback comando a comando em erro de SQL,
baixa tabela a tabela se uma tabela nova recusar no Neon
(conta continua baixando; profiles/players recusando é
server_loading), fusão relendo a linha local antes de
gravar (baixa atrasada não apaga senha recém-definida) e
orçamento de tempo na baixa/subida das ações de entrada:
Neon lento/falhando não estoura mais exceção genérica — o
dono exato no ENTRAR dentro da janela de hoje (mantida até
2026-12-28 23:59:59 -03) restaura a conta dele no banco
local (Ouro IV, 2.135 pontos, verificado, 1.200 XP = Nv. 7,
7 vitórias/0 derrotas, ID 10000001), define a senha uma vez
e espelha pro Neon quando der; os outros recebem
server_loading recuperável e a tela tenta de novo sozinha
em segundos, mantendo nome e senha. Falha inesperada no
handler da entrada também vira server_loading, nunca o
erro genérico. Rodapé continua v1.0, músicas e gemido
intactos, nenhum binário novo, nenhuma migração nova.
Testado standalone simulando: Neon falhando (500), Neon
desligado, Neon sem owner_repairs/profile_friends (criadas
na preparação, conta e marca subiram), Neon recusando
essas tabelas na baixa, banco local sem as tabelas novas e
sem a coluna player_id (autocura recriou), e Neon lento
(8s por chamada: dono entrou pelo local em ~6,5s com a
conta restaurada, outro jogador recebeu server_loading em
~5s). Nos cenários: senha errada depois foi recusada, a
senha definida entrou de novo com 2.135/Ouro IV/ID
10000001, e danielserra1 não ganhou nada. Arquivos
alterados nesta versão: `client/src/App.tsx`,
`server/src/actions.ts`, `server/src/neon.ts`,
`server/src/neon-http.ts` e este `README.md`.

Novidade da v223: recuperação simplificada da conta do dono.
Print do Render às 21:49 de 2026-12-28: aba sem perfil salvo,
ENTRAR com danielserra e "usuário não encontrado" de novo — a
prova de aparelho da v222 (perfil salvo + token) era o que ele
não tinha naquela aba. A pedido explícito do dono, só até
2026-12-28 23:59:59 -03, ENTRAR com o nome exato danielserra
recria/restaura só a conta dele (Ouro IV, 2.135 pontos,
verificado, 1.200 XP = Nv. 7, 7 vitórias/0 derrotas, ID
10000001), define a senha digitada uma vez mesmo sem perfil
salvo/token, espelha pro Neon na mesma ação durável e cai no
lobby. A marca de uso único (owner_repairs, espelhada no Neon)
fecha a janela nesse Entrar: depois, só a senha certa abre.
Nome parecido não ganha nada. A correção de persistência da
v222 continua valendo (conta append-only no Neon, baixa que
falhou não vira "não existe", ações duráveis em fila).
Rodapé continua v1.0, músicas e gemido intactos, nenhum
binário novo, nenhuma migração nova. Testado no servidor
(sandbox): ENTRAR danielserra sem perfil salvo/token devolveu
2.135/Ouro IV/verificado/1.200 XP/7V-0D/ID 10000001 com a
senha definida; senha errada depois foi recusada, a senha
definida entrou, e danielserra1 continuou "usuário não
encontrado". Arquivos alterados nesta versão:
`server/src/actions.ts` e este `README.md`.

Novidade da v221: XP só do dono da conta. Pedido do dono
("Não era pra eu olha o XP DO usuário", print do perfil do
Gabriel): no perfil de OUTRO jogador sai a barra azul de XP
e o texto "0 / 100 XP · Faltam 100 pro Nv. 2". Fica nome,
patente, Brasil, Nv., pontos (barra dourada e quanto falta
pra próxima patente), ID do jogador com COPIAR, posição no
Top Regional e estatísticas. No Meu Perfil próprio o XP
continua igual. O servidor também parou de mandar o XP de
outro jogador no Top Regional e nos cartões de Amigos
(leaderboardSchema/friendCardSchema): sai só o Nv. público
(levelOfXp), o XP em si fica no servidor. Rodapé continua
v1.0, músicas e gemido intactos, nenhum binário novo,
nenhuma migração nova. Testado: getLeaderboard devolve
level sem xp pros outros; no jogo, perfil do Gabriel sem
barra/texto de XP e Meu Perfil com "0 / 100 XP". Arquivos
alterados nesta versão: `client/src/App.tsx`,
`server/src/actions.ts` e este `README.md`.

Novidade da v220: ID no perfil do outro jogador. Print do
dono às 21:03: tocou no perfil do amigo (Gabriel, Bronze I,
Nv. 1) aberto pelo Top Regional e o ID dele não aparecia —
o Top Regional não mandava o ID pro perfil aberto. Agora o
servidor manda o ID público de cada jogador da tabela
(leaderboardSchema/buildLeaderboard) e o perfil de outro
jogador mostra "ID DO JOGADOR" com botão COPIAR, igual ao
Meu Perfil. Tocar num jogador em Amigos (resultado da
busca, pedidos recebidos/enviados e lista de amigos) também
abre o perfil dele com ID e copiar (cartão de amigo agora
leva vitórias/derrotas/país públicos), e o Voltar retorna
pra Amigos. Texto explicativo da tela Amigos removido a
pedido do dono ("Manda teu ID pro teu amigo... Pra jogar
junto, a sala continua por código na Sala X1"): fica só
Meu ID, copiar, buscar por ID e Adicionar. Pontos/conta
intactos, rodapé continua v1.0, músicas e gemido intactos,
nenhum binário novo, nenhuma migração nova. Testado no
servidor: Top Regional devolve playerId de cada jogador
(Gabrielferreira com ID) e a busca por ID devolve o cartão
com vitórias/derrotas/país pro perfil aberto por Amigos.
Arquivos alterados nesta versão: `client/src/App.tsx`,
`client/src/theme.css`, `server/src/actions.ts` e este
`README.md`.

Novidade da v219: ID do jogador + amigos. Cada conta ganha um
ID numérico único e permanente (a partir de 10000001, na ordem
de criação; contas existentes inclusive danielserra ganham o
delas na primeira ação durável depois do deploy, depois da
baixa do Neon, sem mudar pontos/rank/XP/senha/verificado).
ID visível no Meu Perfil e na tela Amigos (botão no lobby),
com copiar. Tela Amigos: meu ID, buscar por ID (nome, patente,
nível, verificado se tiver), Adicionar, pedidos recebidos
Aceitar/Recusar, pedidos enviados pendentes e lista de amigos
com remover. Não adiciona a si mesmo nem duplica pedido/
amizade. Persistido no servidor (profile_friends, migração
0041) e espelhado no Neon igual às contas, sem vazar senha/
chave. Sala X1 continua por código. A janela curta de
reivindicação da v218 foi fechada de vez depois que o dono
entrou e definiu a senha: só saber o nome não abre conta
nenhuma. Testado com duas contas: buscar ID, enviar, aceitar,
listar, remover, recusar e ID igual ao reentrar.

Novidade da v218: print real do dono no Render às 20:11,
depois do deploy do commit 6c9f430 já Live — aba ENTRAR,
perfil salvo danielserra, nome e senha preenchidos, e erro
vermelho "Usuário não encontrado: não tem conta com o nome
danielserra". Ou seja: a linha da conta E o registro da
chave salva sumiram do Render/Neon; a prova da v217 não
tinha onde conferir. A pedido explícito e urgente do
próprio dono, que está presente pedindo pra recuperar só a
conta dele, abre uma janela curta de reivindicação SÓ pro
nome exato danielserra e SÓ enquanto não houver senha
definida pra ele (até 2026-12-28 23:59:59 -03, fechando
assim que a senha for definida; ele entra imediatamente
depois do deploy e não compartilha o link antes disso): a
primeira ação durável depois do deploy recria/restaura só
a linha dele (sem senha) e espelha no Neon na mesma ação,
e o Entrar define a senha digitada uma vez e cai no lobby
— sem Criar Conta, sem 1234, sem repetir senha. Se a linha
ainda não tiver sido recriada, o próprio Entrar recria e
entra. Mínimo coerente corrigido por ele: estava Ouro I
com 1.785 pontos e 2 vitórias/0 derrotas e subiu jogando
até Ouro IV; vitória no Ouro vale +70, então são pelo
menos mais 5 vitórias — 2.135 pontos, 7 vitórias, 0
derrotas inventadas e XP 900 + 5×60 = 1.200, verificado.
Valor maior comprovado no histórico guardado continua
valendo e derrota conhecida nunca é apagada. Nome parecido
(danielserra1234 e afins) não ganha selo, pontos nem a
conta dele; conta com senha definida nunca é redefinida
pela janela, senha errada continua recusada e, vencido o
prazo, volta a exigência normal (senha certa/chave
válida). Testado no estado exato do print (sem linha, sem
chave registrada, só ranking/perfil salvo): primeira ação
durável recria, Entrar define a senha e entra Ouro IV
2.135/verificado/1.200 XP/7V-0D, segundo Entrar com a
mesma senha entra, senha errada e nome parecido não ganham
nada. Versão mostrada continua v1.0; músicas e gemido
intactos, nenhum binário novo, nenhuma migração nova.
Arquivos alterados nesta versão: `client/src/App.tsx`
(só o comentário da versão), `server/src/actions.ts` e
este `README.md`.

Novidade da v217: print do dono no Render (2026-12-28 19:49)
— perfil salvo danielserra neste celular, ele tocou ENTRAR,
não entrou na conta dele e caiu sozinho na aba CRIAR CONTA
com o campo virado danielserra1234 e aviso vermelho de nome
igual/quase igual ao de jogador no ranking, sugerindo criar
com 1234. Causa: neste banco só tinha o nome dele no
ranking, sem a linha da conta — o Entrar respondeu "usuário
não encontrado", a tela trocou sozinha pra Criar Conta e lá
a trava anti-imitação tratou o dono exato como imitador.
Correção: ENTRAR nunca troca sozinho pra CRIAR CONTA nem
renomeia o nome digitado/perfil salvo (sugestão de nome
livre só em Criar Conta manual, pra nome que não é o salvo
neste celular; campo que ficou com o nome sugerido —
salvo + números — volta pro nome salvo exato no Entrar).
Com o perfil exato danielserra salvo neste aparelho, o
Entrar dentro da janela de reparo (até 2027-01-04 19:16
-03) define a senha digitada uma vez se a senha/linha da
conta sumiu na cópia velha e entra direto na conta exata
reparada Ouro IV 2.100/verificado/Nv. 7, sem repetir a
senha; a chave salva é conferida contra o registro dela no
servidor (profile_saves, espelhada no Neon) e precisa estar
ligada à conta do dono — ou, se a linha da conta sumiu
deste banco, com prova positiva desse vínculo no histórico
guardado (partida no nome dele com esse profile_id, marca
de reparo dele, ou token deste aparelho no registro dele
do ranking). Chave inventada, chave de outra conta e chave
órfã sem vínculo com o dono não recuperam nada, e hash de senha que confere continua
exigindo a senha certa, nunca é redefinido por cima. Nome
parecido de outra pessoa (danielserra1 e afins) continua
recusado/sugerido pela trava anti-imitação, e
danielserra1234 não recebe selo, pontos nem a conta do
dono. Versão mostrada continua v1.0; músicas e gemido
intactos, nenhum binário novo, nenhuma migração nova.
Arquivos alterados nesta versão: `client/src/App.tsx`,
`server/src/actions.ts` e este `README.md`.

Novidade da v216: o dono fez o deploy da v215 no Render e a
conta pública continuou Bronze I, Nv. 1, 1.000 pontos, sem
verificado. Causa confirmada no código: (1) a migração 0039
roda no banco local ANTES da baixa do Neon — no servidor
externo a linha dele ainda não estava no banco local, o
UPDATE pegou zero linhas e a baixa trouxe a cópia resetada
do Neon; (2) a conta resetada nasceu depois do corte de
data e sem selo, e a guarda da restauração bloqueava
justamente ela, mesmo com a senha certa no Entrar ou a
chave salva no aparelho dele. Correção, só texto no
servidor: reparo único pós-pull (`repairOwnerMirrorRows` em
`server/src/actions.ts`, entre `neonPull` e `neonPush` de
toda ação durável) — só a linha exata danielserra que já
existia antes desta correção (criada até 2026-12-28 19:40
-03) e só dentro da janela até 2027-01-04 19:16 -03 volta
pra Ouro IV (2.100 pontos, ou maior provado no histórico),
verificado, Nv. 7 (900 XP), pelo menos 2 vitórias, derrotas
preservadas e senha guardada intocada, subindo reparada pro
Neon na mesma ação; marca de reparo único
(`owner_repairs`, migração
`drizzle/0040_reparo_dono_pos_pull_neon.sql`, espelhada no
Neon em `server/src/neon.ts`) pra piso aplicar uma vez só —
derrota de verdade depois do reparo derruba normalmente;
prova de posse de verdade (senha certa no Entrar, chave
salva validada como sendo da conta, dono no app) restaura
sem trava de data, então Entrar entra direto, sem Criar
Conta duas vezes. Nome parecido e qualquer outra conta não
ganham nada. Depois do deploy, abrir o jogo/entrar logo em
seguida já aplica o reparo (primeira ação durável) — ele
deve entrar imediatamente após o deploy pra confirmar.
Versão mostrada continua v1.0; músicas e gemido intactos,
nenhum binário novo. Arquivos alterados nesta versão:
`client/src/App.tsx` (só o comentário da versão),
`server/src/actions.ts`, `server/src/neon.ts`,
`server/src/schema.ts`,
`drizzle/0040_reparo_dono_pos_pull_neon.sql`,
`drizzle/meta/_journal.json` e este `README.md`.

Novidade da v215: correção dos dois bugs relatados no
Render+Neon — (1) o dono subiu jogando até Ouro IV, saiu e
ao entrar de novo voltou pra Ouro I; (2) no Entrar não
entrava, tinha que ir em Criar Conta e digitar nome e senha
duas vezes. Causa dos dois: o espelho Neon sobrescrevia a
linha inteira pela cópia com relógio maior, então snapshot
velho (servidor reiniciado com banco velho, instância antiga
do deploy, subida que falhou) rebaixava pontos/XP/histórico
e apagava a senha guardada. Correção, só texto: fusão segura
no espelho (`server/src/neon.ts` — progresso atrás em tudo é
cópia velha e não rebaixa o mais novo nem na baixa nem na
subida, senha e selo nunca somem na fusão, partida resolvida
não reativa, subida com segunda tentativa), restauração só
da conta exata danielserra pro Ouro IV com prova de posse
(`server/src/actions.ts` + migração
`drizzle/0039_restaura_dono_ouro_iv_copia_velha_neon.sql`;
histórico provado maior vale, derrotas não são apagadas,
nenhuma outra conta ganha nada), Entrar direto com
nome+senha certos (hash antigo de 120 mil voltas confere no
cálculo manual e é regravado; conta sem senha conferível mas
com posse provada de verdade — chave salva validada no
servidor como sendo da conta, ou o dono dentro do app —
define a senha digitada e entra sem repetir; só apresentar
uma chave qualquer não prova posse de conta nenhuma, nem a
do dono) e trava no aparelho
(`client/src/saved-profile.ts` + `client/src/App.tsx`:
progresso provado da conta aqui não é rebaixado por snapshot
velho ao reentrar). Versão mostrada continua v1.0; músicas e
gemido intactos, nenhum binário novo. Arquivos alterados
nesta versão: `client/src/App.tsx`,
`client/src/saved-profile.ts`, `client/src/theme.css`
(estrela dos pontos da v214, que ainda não estava no pacote),
`server/src/actions.ts`, `server/src/neon.ts`,
`drizzle/0039_restaura_dono_ouro_iv_copia_velha_neon.sql`,
`drizzle/meta/_journal.json` e este `README.md`.

Novidade da v212: correção do deploy que falhou no Render
(`bun install && bun run build` exit code 1). A causa: o
contrato da ponte Neon importava `definePrivilegedContracts`
do SDK, mas o SDK mínimo do servidor standalone
(`sdk/index.ts` do repositório) não tinha esse helper, e o
servidor de lá (`server/src/index.ts`) não fornecia o
`ctx.executePrivileged` — ou seja, além de o build cair, a
ponte Neon nunca ligaria fora da Muse. Correção, só texto:
o contrato virou objeto montado à mão em
`server/src/neon.ts` (`neonSqlContract`, mesmo nome/marca/
esquemas, sem importar `@space/privileged` nem helper do
SDK), a chamada HTTP ao Neon foi pra
`server/src/neon-http.ts` (compartilhada pela ponte de
dentro da Muse, `server/src/privileged.ts`, e pelo servidor
standalone), e os dois arquivos do repositório standalone
foram corrigidos junto: `sdk/index.ts` ganhou a ponte
privileged (contrato/handlers/tipos) e `server/src/index.ts`
passou a fornecer o `ctx.executePrivileged` lendo
`NEON_DATABASE_URL` do ambiente do servidor (Render/Fly.io)
e chamando a mesma API HTTP. Sem a variável, tudo segue só
no banco local como sempre; dentro da Muse nada muda
(ponte responde desligado). Versão mostrada continua v1.0;
cliente, músicas e gemido intactos.

Novidade da v211: banco externo Neon pras contas não
resetarem no servidor fora da Muse (Render/Fly.io). Se a
variável de ambiente `NEON_DATABASE_URL` existir no servidor,
contas (nome + senha), pontos, rank, XP, perfil, ajustes/HUD
(incluindo layout dos botões), foto de perfil, sessão salva e
histórico de ranqueadas espelham no Postgres do Neon
(`server/src/neon.ts` + ponte em `server/src/privileged.ts`,
único arquivo que lê a variável): as tabelas são criadas
sozinhas na primeira vez, contas que já estão no servidor
sobem sozinhas, e um servidor novo/resetado baixa tudo de
volta antes de responder — atualização/redeploy não zera mais
ninguém. Sem a variável (dentro da Muse ou local), nada muda:
o jogo roda só no banco local como sempre. Salas/partida não
vão pro Neon e o sync da partida não espera banco externo
(ping intacto). A chave do Neon nunca vai no código nem no
chat: só no painel do servidor (passos abaixo). Versão
mostrada continua v1.0; cliente, músicas e gemido intactos —
só texto no servidor.

## Ligar o Neon no servidor externo (uma vez só)

1. No Neon (neon.tech), abra o projeto do jogo e copie a
   string de conexão (Connection string, formato
   `postgresql://...`). Se a senha já foi colada em algum
   chat, troque a senha no Neon antes (Reset password) e
   copie a string nova.
2. **Render:** abra o serviço do jogo → Environment →
   Add Environment Variable → nome `NEON_DATABASE_URL`,
   valor = a string copiada → Save Changes (ele faz o
   redeploy sozinho; se não fizer, Manual Deploy → Deploy
   latest commit) e espere ficar Live.
3. **Fly.io:** no app do jogo, defina o segredo com o mesmo
   nome e valor (`fly secrets set NEON_DATABASE_URL=...` no
   terminal, ou Secrets no painel) — isso reinicia o app já
   com a variável.
4. Abra o jogo, entre na conta e jogue uma ranqueada: na
   primeira ação as tabelas são criadas no Neon e as contas
   atuais sobem sozinhas. Depois disso, pode atualizar/
   redeployar à vontade que conta, pontos e perfil voltam
   do Neon. Não apague o projeto no Neon.

Quem roda este código fora da Muse com um servidor próprio
precisa ligar a ponte: as ações duráveis chamam
`ctx.executePrivileged(neonSqlContract, ...)` (contrato em
`server/src/neon.ts`) e o servidor standalone precisa
fornecer esse `executePrivileged` lendo `NEON_DATABASE_URL`
do ambiente e chamando `runNeonHttpSql` de
`server/src/neon-http.ts` — é o que o `server/src/index.ts`
do repositório faz desde a v212 (com o SDK mínimo de
`sdk/index.ts` conhecendo a ponte). Dentro da Muse quem
executa é `server/src/privileged.ts`. Sem essa ligação (ou
sem a variável), o jogo segue só no banco local.

Novidade da v210: saiu do lobby o personagem equipado
flutuando do lado direito do herói; o avatar na barra de
cima continua. A versão mostrada continua v1.0, sem
mudar. Só texto em `client/src/App.tsx`: lógica, músicas
e gemido intactos.

Novidade da v209: saiu o texto de amistoso/sem rank do
cabeçalho da tela SALA PRIVADA, fica só o título. A
versão mostrada continua v1.0, sem mudar. Só texto em
`client/src/App.tsx` e `client/src/theme.css`: lógica de
sala, músicas e gemido intactos.

Novidade da v208: a arena FAROESTE saiu e entrou a PORTO
PIRATA no lugar dela em tudo — cartão/miniatura do lobby
(SVG em texto em `client/src/arena-art.ts`, sem binário
novo), nome nas telas de modo e na Sala Privada, rotação
das 4 arenas e partida: cais de madeira sobre a água azul,
navio pirata atravessado no centro, plataformas de madeira
destrutíveis, canhões nas pistas laterais, barris e
caixotes como cover sólido (bloqueia tiro e visão), bot
navegando pelo mesmo A*, tema azul/dourado. Id novo
`porto-pirata`; sala/ajuste salvo com o id antigo
`faroeste` cai nela (migração 0036 + apelido aceito no
servidor/cliente). Na v207 saíram os emojis dos nomes das
arenas e o rodapé virou "Jogo criado por Daniel Serra ·
v1.0". Rank, contas, músicas e gemido intactos.

Este pacote tem só o código: **não** inclui banco de dados, contas,
senhas/hashes, fotos de perfil nem qualquer dado de jogador. Ao rodar
num servidor novo, todo mundo começa do zero (contas e rank novos).

Novidade da v198: apertar JOGAR no lobby com o modo BOT
selecionado abre a tela CONTRA BOT (antes entrava direto na
partida), redesenhada no design novo metálico chanfrado
igual à Ranqueada BR: miniatura limpa da arena da 1ª
rodada, SUA ARMA e ARMA DO BOT em grade com silhueta e
check, DIFICULDADE em seletor chanfrado e JOGAR
cobre/âmbar que começa a partida. Sem o texto longo da 1ª
rodada. Só visual/fluxo de abertura em `client/src/App.tsx`
e `client/src/theme.css`: lógica de armas, dificuldade e
partida, músicas e gemido intactos; nenhum binário novo.

Novidade da v197: as duas telas que ainda estavam no
visual antigo — SALA CRIADA! (código, copiar, tela cheia,
cancelar) e Editar botões (Pronto, sliders de tamanho e
transparência, Todos −/+, voltar ao padrão e prévia dos
botões) — redesenhadas na mesma identidade do lobby v193,
da entrada v195 e das 4 telas v196: obsidiana/grafite
escovado, chanfros de 45°, bordas finas de aço, destaque
azul-gelo, ação principal cobre/âmbar e ícones em vetor
no lugar dos emojis. Da sala criada saíram os textos que
o dono achou sem nada a ver (instrução do mesmo link,
dica de copiar e linha da 1ª rodada/arena): fica limpa,
só título, código, copiar, esperando, tela cheia e
cancelar, sem texto explicativo longo. Só visual/layout
em `client/src/App.tsx` e `client/src/theme.css`: lógica
de sala, código, copiar, cancelar, editor de botões, HUD
salvo, músicas e gemido intactos; nenhum arquivo binário
novo.

Novidade da v196: Ranqueada BR, Configurações, Meu Perfil
e Personagens redesenhados seguindo as referências do
dono, na mesma identidade do lobby v193 e da entrada v195:
obsidiana/grafite escovado, chanfros de 45°, bordas finas
de aço, ativo em azul-gelo e ação principal cobre/âmbar.
Banner dourado da patente com pílulas curtas, armas com
silhueta e check, sala privada com miniatura da 1ª rodada,
dicas de 1 linha nas Configurações, cartão de jogador com
brasão de nível e barras de pontos/XP, estatísticas 2×2
só com nomes (sem emojis) e cards de personagem com tag de
raridade. Só layout/CSS/ícones em vetor em
`client/src/App.tsx` e `client/src/theme.css`: lógica,
servidor, ranking, armas, contas, histórico, filtros,
equipamentos, músicas e gemido intactos; nenhum arquivo
binário novo.

Novidade da v195: tela de entrada (Entrar/Criar Conta)
redesenhada seguindo a referência do dono, na mesma
identidade do lobby v193: herói inteiro visível na metade
de cima (rosto, capacete e arma livres), logo RUSH (prata)
/ STRIKE (vermelho) empilhado logo acima do painel, e
painel obsidiana/grafite encaixado na base com topo
chanfrado em 45° e borda fina de aço, abas metálicas com
brilho azul-gelo na ativa, campos escuros com ícone,
MOSTRAR dentro do campo de senha e botão principal
cobre/âmbar em largura total. Só visual/layout: login,
cadastro, validação, mensagens de erro, servidor, perfil
salvo, músicas e gemido intactos.

Novidade da v194: as 4 miniaturas dos cartões de arena do
lobby (Neon, Ferro-Velho, Apocalipse e Faroeste) saíram dos
arquivos .webp binários e entraram no código como texto
(data URI base64 em `client/src/arena-art.ts`), porque a
ferramenta de push pro GitHub só aceita arquivo de texto
UTF-8. Mesmas imagens da v193 (lobby redesenhado), só
reduzidas pro tamanho do cartão: visual igual, lógica,
músicas e gemido intactos.

## Estrutura

- `client/src/App.tsx` — telas do jogo (menu, login, perfil, ranking,
  HUD) e a ligação com o servidor.
- `client/src/game.ts` — motor da partida (canvas, armas, bot, arenas,
  personagens, sons gerados).
- `client/src/theme.css` — visual de todas as telas.
- `client/src/arena-art.ts` — miniaturas dos cartões de arena
  embutidas como texto (base64/SVG), pra publicar só com texto.
- `client/src/assets/` — músicas do menu e da partida, sons, imagens
  do menu e fontes.
- `client/src/api.ts`, `settings.ts`, `saved-profile.ts`, `layout.ts`
  — cliente das ações do servidor, ajustes, perfil salvo e layout.
- `server/src/actions.ts` — todas as ações do servidor: contas
  (nome + senha), salas online, busca ranqueada, rank/pontos, perfil,
  foto de perfil e proteção anti-abuso.
- `server/src/neon.ts` + `server/src/neon-http.ts` +
  `server/src/privileged.ts` — banco externo Neon (opcional,
  via `NEON_DATABASE_URL`) pras contas não resetarem no
  servidor fora da Muse; sem a variável, o jogo usa só o
  banco local. No repositório standalone, `sdk/index.ts`
  (SDK mínimo) e `server/src/index.ts` (servidor próprio)
  completam a ponte fora da Muse.
- `server/src/schema.ts` — tabelas do banco (salas, jogadores,
  perfis, fila de busca, partidas ranqueadas etc.).
- `drizzle/` — migrações SQL do banco, na ordem (0001 a 0036).
- `package.json`, `bun.lock`, `bunfig.toml`, `tsconfig*.json`,
  `space.json`, `icon.webp` — configuração do projeto.

## Como rodar

O jogo foi feito como um "space" da Muse e usa o pacote
`@hatch/space-sdk` (veja o `package.json`): é ele que fornece as
ações de servidor (`defineAction`), o banco (`ctx.db`), os arquivos
(`ctx.blobs`, usado na foto de perfil) e o cliente tipado
(`createActionClient` em `client/src/api.ts`).

- **Dentro da Muse:** basta importar esta pasta como um space
  TypeScript; as migrações de `drizzle/` criam o banco vazio e os
  comandos são `bun install`, `bun run typecheck` e `bun run build`.
- **Fora da Muse (outra IA/plataforma):** o SDK acima não existe lá,
  então é preciso adaptar a camada de servidor: trocar
  `defineAction`/`ctx.db`/`ctx.blobs` por um servidor próprio
  (por exemplo, rotas HTTP + SQLite com as mesmas tabelas de
  `server/src/schema.ts` e as migrações de `drizzle/`) e apontar
  `client/src/api.ts` pra essas rotas. O cliente (`App.tsx`,
  `game.ts`, `theme.css`, assets) pode ser reaproveitado quase sem
  mudança.

## O que depende do servidor

Sem servidor rodando, **não** funcionam: contas com nome e senha,
salvar perfil/patente/pontos, rank e Top Regional, busca ranqueada
online, sala por código pra jogar com amigo e foto de perfil. Isso
tudo mora nas ações de `server/src/actions.ts` com o banco SQLite —
hospedagem só de arquivo estático (HTML solto) não dá conta.

Os modos locais (Contra Bot, X1 Local e Duo 2x2) rodam no aparelho,
mas a tela de entrada e o perfil salvo também passam pelo servidor,
então o jogo completo precisa do servidor no ar.
