# Rush Strike — código-fonte

Jogo de tiro x1 pra celular (React + TypeScript no cliente, ações de
servidor em TypeScript, SQLite via Drizzle). Criado por Daniel Serra.

Este pacote tem só o código: **não** inclui banco de dados, contas,
senhas/hashes, fotos de perfil nem qualquer dado de jogador. Ao rodar
num servidor novo, todo mundo começa do zero (contas e rank novos).

## Estrutura

- `client/src/App.tsx` — telas do jogo (menu, login, perfil, ranking,
  HUD) e a ligação com o servidor.
- `client/src/game.ts` — motor da partida (canvas, armas, bot, arenas,
  personagens, sons gerados).
- `client/src/theme.css` — visual de todas as telas.
- `client/src/assets/` — músicas do menu e da partida, sons, imagens
  do menu e fontes.
- `client/src/api.ts`, `settings.ts`, `saved-profile.ts`, `layout.ts`
  — cliente das ações do servidor, ajustes, perfil salvo e layout.
- `server/src/actions.ts` — todas as ações do servidor: contas
  (nome + senha), salas online, busca ranqueada, rank/pontos, perfil,
  foto de perfil e proteção anti-abuso.
- `server/src/schema.ts` — tabelas do banco (salas, jogadores,
  perfis, fila de busca, partidas ranqueadas etc.).
- `drizzle/` — migrações SQL do banco, na ordem (0001 a 0033).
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
