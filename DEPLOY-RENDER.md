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
