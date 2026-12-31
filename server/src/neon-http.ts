// Conversa HTTP com o banco externo (Neon/Postgres).
//
// Só a chamada em si: recebe a string de conexão já pronta e
// as consultas montadas por server/src/neon.ts, e devolve as
// linhas. Quem lê a variável de ambiente NEON_DATABASE_URL é
// quem chama, sempre do lado do servidor (host), nunca o
// código das ações: dentro da Muse, a ponte de
// server/src/privileged.ts; no servidor standalone fora da
// Muse (Render/Fly.io), o servidor próprio do repositório
// (server/src/index.ts de lá), que fornece o
// ctx.executePrivileged. Sem pacote novo: é a API HTTP do
// Neon (POST https://<host>/sql).

export type NeonHttpQuery = {
  query: string;
  params: (string | number | null | string[])[];
};

export type NeonHttpResult = {
  // false = sem NEON_DATABASE_URL válida neste servidor.
  // Dentro da Muse isso é o estado normal (banco local
  // durável do espaço); no servidor público standalone é
  // configuração quebrada e o espelho precisa falhar
  // fechado em vez de criar conta efêmera — quem distingue
  // é `external`, preenchido por quem chama (ponte da Muse
  // = false, servidor do Render/Fly = true)
  enabled: boolean;
  external?: boolean;
  configured?: boolean;
  results: Record<string, string | number | boolean | null>[][];
  error: string | null;
};

export async function runNeonHttpSql(
  connectionString: string,
  queries: NeonHttpQuery[],
): Promise<NeonHttpResult> {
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
          queries.length === 1 ? queries[0] : { queries },
        ),
        signal: controller.signal,
      });
      if (!response.ok) {
        // motivo do Neon junto do status (v224): o log do
        // servidor mostra QUAL comando foi recusado, em vez
        // de só o número — e quem chama distingue erro de
        // SQL (4xx, cai pro comando a comando) de falha de
        // rede/tempo pelo prefixo "Neon respondeu 4xx"
        let detail = "";
        try {
          const body = (await response.json()) as {
            message?: string;
          };
          if (typeof body.message === "string" && body.message) {
            detail = `: ${body.message.slice(0, 200)}`;
          }
        } catch {
          // corpo ilegível: vale só o status
        }
        return {
          enabled: true,
          results: [],
          error: `Neon respondeu ${response.status}${detail}`,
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
}

// string de conexão válida ou null (variável vazia/errada no
// painel conta como desligado, sem quebrar o jogo).
// b20261231-8: aceita o valor do jeito que ele costuma ser
// colado no painel — com aspas em volta ou como comando
// `psql 'postgres://...'` — porque variável presente mas
// recusada aqui era indistinguível de variável ausente: o
// servidor público rodava só no banco local efêmero e a
// conta sumia a cada reinício/503 sem nenhum sinal.
export function validNeonConnectionString(
  url: string | undefined | null,
): string | null {
  if (!url) return null;
  let trimmed = url.trim();
  const embedded = trimmed.match(/postgres(?:ql)?:\/\/[^\s'"]+/i);
  if (embedded) trimmed = embedded[0];
  trimmed = trimmed.replace(/^['"]|['"]$/g, "").trim();
  if (!/^postgres(?:ql)?:\/\//i.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (!parsed.hostname || !parsed.username) return null;
  } catch {
    return null;
  }
  return trimmed;
}
