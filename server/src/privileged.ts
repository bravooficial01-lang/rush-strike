// Ponte com o banco externo (Neon/Postgres) das contas.
//
// Este é o único arquivo que lê a variável de ambiente
// NEON_DATABASE_URL — e ela só existe no painel do servidor
// externo (Render/Fly.io), nunca no código, nunca no chat.
// Dentro da Muse a variável não existe: o handler responde
// "desligado" e o jogo usa só o banco local, como sempre.
// No servidor externo, com a variável definida, ele executa
// as consultas SQL que server/src/neon.ts monta (criar as
// tabelas das contas se não existirem, baixar/subir perfis,
// pontos, rank, XP, HUD e histórico) pela API HTTP do Neon,
// sem pacote novo. A string de conexão nunca sai daqui: as
// ações do jogo só recebem as linhas do banco.

import {
  definePrivilegedContracts,
  definePrivilegedHandlers,
  z,
} from "@hatch/space-sdk";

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
      // false = sem NEON_DATABASE_URL neste servidor (Muse/
      // local): jogo segue só no banco local
      enabled: z.boolean(),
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
  const url = process.env.NEON_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!url) return null;
  const trimmed = url.trim();
  if (!/^postgres(ql)?:\/\//i.test(trimmed)) return null;
  return trimmed;
}

export const privilegedHandlers = definePrivilegedHandlers(privileged, {
  async neonSql(args) {
    const connectionString = neonConnectionString();
    if (!connectionString) {
      return { enabled: false, results: [], error: null };
    }
    try {
      const host = new URL(connectionString).host;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10_000);
      try {
        const response = await fetch(`https://${host}/sql`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Neon-Connection-String": connectionString,
          },
          body: JSON.stringify(
            args.queries.length === 1
              ? args.queries[0]
              : { queries: args.queries },
          ),
          signal: controller.signal,
        });
        if (!response.ok) {
          return {
            enabled: true,
            results: [],
            error: `Neon respondeu ${response.status}`,
          };
        }
        const data = (await response.json()) as {
          rows?: Record<string, string | number | boolean | null>[];
          results?: {
            rows?: Record<string, string | number | boolean | null>[];
          }[];
        };
        const results = Array.isArray(data.results)
          ? data.results.map((r) => r.rows ?? [])
          : [data.rows ?? []];
        return { enabled: true, results, error: null };
      } finally {
        clearTimeout(timer);
      }
    } catch (error) {
      return {
        enabled: true,
        results: [],
        error:
          error instanceof Error ? error.message : "falha ao falar com o Neon",
      };
    }
  },
});
