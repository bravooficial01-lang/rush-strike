// Ponte com o banco externo (Neon/Postgres) das contas,
// dentro da Muse.
//
// Dentro da Muse a variável NEON_DATABASE_URL não existe:
// o handler responde "desligado" e o jogo usa só o banco
// local, como sempre. Se um dia ela existir no ambiente da
// ponte, ele executa as consultas SQL que server/src/neon.ts
// monta (criar as tabelas das contas se não existirem,
// baixar/subir perfis, pontos, rank, XP, HUD e histórico)
// pela API HTTP do Neon (server/src/neon-http.ts), sem
// pacote novo. A string de conexão nunca sai daqui: as
// ações do jogo só recebem as linhas do banco.
//
// No servidor standalone fora da Muse (Render/Fly.io) não
// existe esta ponte: lá quem lê NEON_DATABASE_URL do
// ambiente do servidor e chama a mesma API HTTP é o
// servidor próprio do repositório (server/src/index.ts de
// lá), fornecendo o ctx.executePrivileged pras ações. A
// chave só existe no painel do servidor externo, nunca no
// código, nunca no chat.
//
// O contrato abaixo e o neonSqlContract de
// server/src/neon.ts são o mesmo contrato (nome neonSql,
// mesmos esquemas): as ações declaram o de neon.ts porque o
// build standalone não resolve "@space/privileged" nem tem
// o helper definePrivilegedContracts no SDK mínimo dele —
// era isso que derrubava o deploy no bun run build. Mudou
// um, muda o outro igual.

import {
  definePrivilegedContracts,
  definePrivilegedHandlers,
  z,
} from "@hatch/space-sdk";
import {
  runNeonHttpSql,
  validNeonConnectionString,
} from "./neon-http";

export const privileged = definePrivilegedContracts({
  neonSql: {
    request: z.object({
      queries: z
        .array(
          z.object({
            query: z.string().min(1).max(200_000),
            params: z
              .array(
                z.union([
                  z.string(),
                  z.number(),
                  z.null(),
                  z.array(z.string()),
                ]),
              )
              .max(5_000),
          }),
        )
        .min(1)
        .max(200),
    }),
    response: z.object({
      // false = sem NEON_DATABASE_URL válida neste servidor.
      // Dentro da Muse é o estado normal (external=false,
      // banco local do espaço é durável); no standalone
      // público external=true e enabled=false é configuração
      // quebrada: o espelho falha fechado (b20261231-8)
      enabled: z.boolean(),
      external: z.boolean().optional(),
      configured: z.boolean().optional(),
      results: z.array(
        z.array(
          z.record(
            z.string(),
            z.union([z.string(), z.number(), z.boolean(), z.null()]),
          ),
        ),
      ),
      error: z.string().nullable(),
    }),
    timeoutMs: 15_000,
  },
});

function neonConnectionString(): string | null {
  return validNeonConnectionString(
    process.env.NEON_DATABASE_URL ?? process.env.DATABASE_URL,
  );
}

export const privilegedHandlers = definePrivilegedHandlers(privileged, {
  async neonSql(args) {
    const connectionString = neonConnectionString();
    if (!connectionString) {
      return {
        enabled: false,
        external: false,
        configured: false,
        results: [],
        error: null,
      };
    }
    const result = await runNeonHttpSql(connectionString, args.queries);
    return { ...result, external: false, configured: true };
  },
});
