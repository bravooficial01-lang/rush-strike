# Rush Strike (Standalone)

Versão adaptada para rodar fora da Muse, sem depender de `@hatch/space-sdk` externo.

## O que foi adicionado
- `sdk/` — substituto local de `@hatch/space-sdk` (`defineAction`, cliente RPC, `SpaceActionError`, macro `actionFields` e bundler com Tailwind v4).
- `server/src/index.ts` — servidor HTTP + SQLite em Bun que:
  - aplica automaticamente as 33 migrações de `drizzle/` no banco `data/rush-strike.sqlite`;
  - salva fotos de perfil e músicas em `data/blobs/` (com suporte a streaming `Range` para MP3);
  - copia automaticamente `menu-music.mp3` e `match-music.mp3` de `client/src/assets/` na primeira inicialização;
  - expõe `POST /actions`, `GET /blobs/*`, `GET /health` e serve o cliente compilado de `client/dist/`.
- `Dockerfile` e `.dockerignore` — prontos para hospedar na nuvem com volume persistente em `/app/data`.

## Rodar no seu PC / servidor
Requisito: **Bun 1.2+** (https://bun.sh)

```bash
bun install
bun run build
bun run start
```

Depois abra `http://localhost:3000` no navegador.

## Colocar online para mandar o link para amigos
Suba esta pasta para um repositório no GitHub e faça deploy usando o `Dockerfile` em um serviço com **disco persistente**, como **Railway**, **Render** ou **Fly.io**:
- Porta: `3000` (ou a variável `PORT` definida pelo serviço)
- Volume persistente montado em: `/app/data` (onde ficam o banco SQLite e as fotos/músicas)
- Health check: `/health`

## Variáveis de ambiente opcionais
- `PORT` (padrão: `3000`)
- `HOST` (padrão: `0.0.0.0`)
- `DATA_DIR` (padrão: `./data`)
- `DATABASE_PATH` (padrão: `<DATA_DIR>/rush-strike.sqlite`)
- `RUSH_STRIKE_OWNER=1` (opcional: libera acesso a nomes verificados no servidor)
