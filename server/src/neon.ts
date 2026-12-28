// Banco externo (Neon/Postgres) pras contas não resetarem.
//
// Como funciona:
// - Sem a variável NEON_DATABASE_URL no ambiente (dentro da
//   Muse, ou servidor local sem configurar), este arquivo não
//   faz nada: o jogo continua exatamente como antes, só com o
//   banco local (ctx.db / SQLite).
// - Com NEON_DATABASE_URL definida no painel do servidor
//   externo (Render/Fly.io — a chave nunca vai no código nem
//   no chat), as tabelas duráveis do jogo passam a espelhar
//   no Postgres do Neon: perfis/contas (nome + hash da senha,
//   pontos, XP, vitórias/derrotas, país, selo, foto), ranking
//   (players), chaves de sessão do perfil, ajustes/HUD do
//   perfil (colunas set_* + layout dos botões) e histórico de
//   partidas ranqueadas. As tabelas são criadas sozinhas na
//   primeira vez (CREATE TABLE IF NOT EXISTS).
// - Antes de cada ação durável (entrar, perfil, ranking,
//   salvar ajustes, fim de ranqueada...), o servidor baixa do
//   Neon o que estiver mais novo e grava no banco local — é
//   isso que restaura as contas num servidor novo/resetado.
//   Depois da ação, sobe pro Neon só o que mudou. Na primeira
//   vez, com o Neon vazio e contas já no servidor, as contas
//   locais sobem sozinhas (migração automática, sem apagar
//   nada).
// - Salas, fila de busca e eventos da partida NÃO vão pro
//   Neon: são estado passageiro da partida, e o sync da
//   partida (10x/s) nunca espera o banco externo — ping da
//   partida intacto.
// - Se o Neon estiver fora do ar, o jogo não quebra: a ação
//   roda no banco local e a próxima ação durável tenta
//   sincronizar de novo.
//
// A conversa com o Neon é pela API HTTP dele, sem pacote
// novo (server/src/neon-http.ts): aqui só montamos as
// consultas e recebemos as linhas, sempre via
// ctx.executePrivileged. Quem lê a variável
// NEON_DATABASE_URL é o lado do servidor (host), nunca o
// código das ações:
// - dentro da Muse: a ponte de server/src/privileged.ts
//   (a variável nem existe lá: responde desligado);
// - no servidor standalone fora da Muse (Render/Fly.io):
//   o servidor próprio do repositório (server/src/index.ts
//   de lá) fornece o ctx.executePrivileged lendo
//   NEON_DATABASE_URL do ambiente e chamando a mesma API
//   HTTP de server/src/neon-http.ts.
// Sem a variável nos dois casos, nada muda: banco local só.
// Servidor sem executePrivileged também só desliga a
// sincronização, sem quebrar o jogo.
//
// O contrato da ponte (neonSqlContract abaixo) é montado à
// mão, sem importar "@space/privileged" nem o helper
// definePrivilegedContracts do SDK: o build standalone do
// servidor externo usa um SDK mínimo (sdk/index.ts do
// repositório) que não tinha esse helper, e o contrato
// gerado importava ele — era isso que derrubava o deploy
// (bun run build exit code 1: "No matching export ...
// definePrivilegedContracts"). O objeto tem exatamente o
// mesmo formato/marca/nome/esquemas do contrato de
// server/src/privileged.ts, que continua sendo quem executa
// dentro da Muse.

import { z, type Ctx } from "@hatch/space-sdk";
import type { NeonHttpQuery, NeonHttpResult } from "./neon-http";
import * as schema from "./schema";

// contrato da ponte dentro da Muse (mesmo nome e mesmos
// esquemas de server/src/privileged.ts): as ações duráveis
// declaram ele em actions.ts e o ctx.executePrivileged
// entrega as consultas pro handler de lá
export const neonSqlContract = {
  __brand: "@hatch/space-sdk/privileged-contract/v1" as const,
  name: "neonSql" as const,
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
};

// ---------- configuração ----------
// Sem NEON_DATABASE_URL neste servidor (Muse/local), tudo
// abaixo vira não-operação e o jogo roda só no banco local,
// como sempre. Guardamos a resposta pra não perguntar de
// novo a cada ação.

type NeonQuery = NeonHttpQuery;

let neonState: "unknown" | "on" | "off" = "unknown";
let neonRetryAt = 0;

// sem a variável neste servidor: sinal interno pra parar a
// sincronização em silêncio, sem tocar em nada
class NeonDisabled extends Error {}

export function neonEnabled(): boolean {
  return neonState !== "off" || Date.now() >= neonRetryAt;
}

type NeonSqlExecutor = (
  contract: typeof neonSqlContract,
  args: { queries: NeonQuery[] },
) => Promise<NeonHttpResult>;

async function neonSql(
  ctx: Ctx,
  queries: NeonQuery[],
): Promise<Record<string, unknown>[][]> {
  // quem executa é o lado do servidor: dentro da Muse, a
  // ponte de server/src/privileged.ts; no standalone, o
  // servidor do repositório (server/src/index.ts de lá)
  // lendo NEON_DATABASE_URL do ambiente. Sem
  // executePrivileged neste servidor, a sincronização só
  // desliga em silêncio e o jogo segue no banco local.
  const executor = (ctx as { executePrivileged?: unknown })
    .executePrivileged;
  if (typeof executor !== "function") {
    neonState = "off";
    neonRetryAt = Date.now() + 5 * 60_000;
    throw new NeonDisabled();
  }
  const response = await (executor as NeonSqlExecutor).call(
    ctx,
    neonSqlContract,
    { queries },
  );
  if (!response.enabled) {
    neonState = "off";
    neonRetryAt = Date.now() + 5 * 60_000;
    throw new NeonDisabled();
  }
  neonState = "on";
  if (response.error) throw new Error(response.error);
  return response.results;
}

// ---------- tabelas duráveis ----------
// Colunas na mesma ordem/nome de server/src/schema.ts. Epoch
// em ms vai como BIGINT (volta como texto no JSON do Neon e é
// convertido pra número na leitura).

type ColumnKind = "text" | "int" | "bigint" | "real";
type Column = { name: string; kind: ColumnKind };

const text = (name: string): Column => ({ name, kind: "text" });
const int = (name: string): Column => ({ name, kind: "int" });
const bigint = (name: string): Column => ({ name, kind: "bigint" });
const real = (name: string): Column => ({ name, kind: "real" });

type DurableTable = {
  name: string;
  columns: Column[];
  primaryKey: string[];
  // tabela local (Drizzle/SQLite) correspondente
  local: unknown;
  // coluna(s) da chave primária no Drizzle, pro upsert local
  localPk: unknown;
  // tem updated_at: sincroniza por "mais novo vence" e só
  // sobe o que mudou desde a última sincronização
  versioned: boolean;
};

const TABLES: DurableTable[] = [
  {
    name: "profiles",
    primaryKey: ["profile_id"],
    local: schema.profiles,
    localPk: schema.profiles.profileId,
    versioned: true,
    columns: [
      text("profile_id"),
      text("name"),
      text("password_hash"),
      int("points"),
      int("xp"),
      int("wins"),
      int("losses"),
      text("country"),
      int("verified"),
      text("avatar_blob_key"),
      text("set_weapon"),
      text("set_red_weapon"),
      int("set_fps"),
      text("set_quality"),
      int("set_show_fps"),
      int("set_music_on"),
      text("set_arena"),
      text("set_character"),
      text("set_red_character"),
      text("set_skin"),
      text("set_difficulty"),
      real("set_controls_opacity"),
      bigint("created_at"),
      bigint("updated_at"),
    ],
  },
  {
    name: "players",
    primaryKey: ["token"],
    local: schema.players,
    localPk: schema.players.token,
    versioned: true,
    columns: [
      text("token"),
      text("name"),
      int("points"),
      int("xp"),
      int("wins"),
      int("losses"),
      text("country"),
      bigint("created_at"),
      bigint("updated_at"),
    ],
  },
  {
    name: "profile_saves",
    primaryKey: ["key_hash"],
    local: schema.savedProfileKeys,
    localPk: schema.savedProfileKeys.keyHash,
    versioned: true,
    columns: [
      text("key_hash"),
      text("profile_id"),
      bigint("created_at"),
      bigint("updated_at"),
    ],
  },
  {
    name: "profile_control_spots",
    primaryKey: ["profile_id", "control"],
    local: schema.profileControlSpots,
    localPk: [
      schema.profileControlSpots.profileId,
      schema.profileControlSpots.control,
    ],
    versioned: false,
    columns: [
      text("profile_id"),
      text("control"),
      real("x"),
      real("y"),
      real("scale"),
    ],
  },
  {
    name: "ranked_matches",
    primaryKey: ["id"],
    local: schema.rankedMatches,
    localPk: schema.rankedMatches.id,
    versioned: true,
    columns: [
      text("id"),
      text("token"),
      text("profile_id"),
      text("name"),
      text("kind"),
      text("room_code"),
      int("slot"),
      text("status"),
      int("points_before"),
      int("delta"),
      int("points_after"),
      bigint("hidden_at"),
      int("heartbeat_count"),
      bigint("created_at"),
      bigint("updated_at"),
      bigint("resolved_at"),
    ],
  },
];

const PG_TYPE: Record<ColumnKind, string> = {
  text: "TEXT",
  int: "INTEGER",
  bigint: "BIGINT",
  real: "DOUBLE PRECISION",
};

function camelOf(snake: string): string {
  return snake.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());
}

function pkKeyOf(table: DurableTable, row: Record<string, unknown>): string {
  return table.primaryKey
    .map((col) => String(row[col] ?? row[camelOf(col)] ?? ""))
    .join("\u0001");
}

// ---------- criar as tabelas (uma vez por processo) ----------

let tablesReady: Promise<void> | null = null;

function ensureTables(ctx: Ctx): Promise<void> {
  if (!tablesReady) {
    const queries: NeonQuery[] = [];
    for (const table of TABLES) {
      const cols = table.columns
        .map((c) => `"${c.name}" ${PG_TYPE[c.kind]}`)
        .join(", ");
      const pk = table.primaryKey.map((c) => `"${c}"`).join(", ");
      queries.push({
        query: `CREATE TABLE IF NOT EXISTS "${table.name}" (${cols}, PRIMARY KEY (${pk}))`,
        params: [],
      });
      // se a tabela já existia de uma versão antiga do jogo,
      // completa as colunas que faltarem sem apagar dado nenhum
      for (const column of table.columns) {
        queries.push({
          query: `ALTER TABLE "${table.name}" ADD COLUMN IF NOT EXISTS "${column.name}" ${PG_TYPE[column.kind]}`,
          params: [],
        });
      }
    }
    // bytes da foto de perfil (JPEG pequeno em base64): a chave
    // fica no perfil, a foto em si mora aqui pra voltar junto
    // com a conta num servidor novo
    queries.push({
      query: `CREATE TABLE IF NOT EXISTS "avatar_blobs" ("blob_key" TEXT PRIMARY KEY, "data_base64" TEXT NOT NULL, "updated_at" BIGINT NOT NULL)`,
      params: [],
    });
    tablesReady = neonSql(ctx, queries).then(() => undefined);
    tablesReady.catch(() => {
      tablesReady = null;
    });
  }
  return tablesReady;
}

// ---------- estado da sincronização neste processo ----------

// última vez que baixamos do Neon (evita baixar a cada ação)
let lastPullAt = 0;
const PULL_INTERVAL_MS = 4_000;
// chaves que existiam no Neon na última baixa, por tabela:
// só essas podem ser apagadas no Neon quando somem do local
// (logout, layout refeito, duplicado fundido) — linha criada
// em outro servidor depois da baixa nunca é apagada daqui
const seenKeys = new Map<string, Set<string>>();
// updated_at já sincronizado por linha (não sobe de novo o
// que não mudou); pra tabela sem updated_at, guarda a linha
// inteira serializada
const syncedVersion = new Map<string, Map<string, string>>();
let pullSucceeded = false;
// fotos já conferidas neste processo (não pergunta toda hora)
const avatarCheckedAt = new Map<string, number>();

function versionOf(
  table: DurableTable,
  row: Record<string, unknown>,
): string {
  if (table.versioned) {
    return String(row.updated_at ?? row.updatedAt ?? "");
  }
  return JSON.stringify(
    table.columns.map((c) => row[c.name] ?? row[camelOf(c.name)] ?? null),
  );
}

// ---------- baixar do Neon pro banco local ----------

export async function neonPull(ctx: Ctx): Promise<void> {
  if (!neonEnabled()) return;
  const now = Date.now();
  if (now - lastPullAt < PULL_INTERVAL_MS) return;
  lastPullAt = now;
  try {
    await ensureTables(ctx);
    const results = await neonSql(
      ctx,
      TABLES.map((table) => ({
        query: `SELECT ${table.columns.map((c) => `"${c.name}"`).join(", ")} FROM "${table.name}"`,
        params: [],
      })),
    );
    const db = ctx.db<typeof schema>();
    for (let t = 0; t < TABLES.length; t++) {
      const table = TABLES[t];
      const rows = results[t] ?? [];
      if (!table) continue;
      const seen = new Set<string>();
      const synced =
        syncedVersion.get(table.name) ?? new Map<string, string>();
      syncedVersion.set(table.name, synced);
      // linhas locais atuais, pra só sobrescrever com o que
      // estiver mais novo no Neon
      const localRows = (await db
        .select()
        .from(table.local as never)) as unknown as Record<string, unknown>[];
      const localByKey = new Map(
        localRows.map((row) => [pkKeyOf(table, row), row]),
      );
      for (const row of rows) {
        const key = pkKeyOf(table, row);
        seen.add(key);
        // o que está no Neon já está sincronizado: se o local
        // estiver igual, não sobe de novo; se o local estiver
        // mais novo, a subida manda a versão local
        synced.set(key, versionOf(table, row));
        const local = localByKey.get(key);
        if (local && table.versioned) {
          const localAt = Number(local.updatedAt ?? 0);
          const neonAt = Number(row.updated_at ?? 0);
          if (localAt > neonAt) continue;
        }
        const values: Record<string, unknown> = {};
        for (const column of table.columns) {
          const raw = row[column.name];
          values[camelOf(column.name)] =
            raw === null || raw === undefined
              ? null
              : column.kind === "text"
                ? String(raw)
                : Number(raw);
        }
        await db
          .insert(table.local as never)
          .values(values as never)
          .onConflictDoUpdate({
            target: table.localPk as never,
            set: values as never,
          });
      }
      seenKeys.set(table.name, seen);
    }
    pullSucceeded = true;
    await hydrateAvatars(ctx);
  } catch (error) {
    if (error instanceof NeonDisabled) return;
    pullSucceeded = false;
    console.warn(
      "Neon: não consegui baixar as contas agora, seguindo no banco local.",
      error instanceof Error ? error.message : error,
    );
  }
}

// foto de perfil: se o perfil aponta pra uma foto que este
// servidor não tem (servidor novo/resetado), baixa os bytes
// do Neon e guarda no armazenamento local de arquivos
async function hydrateAvatars(ctx: Ctx): Promise<void> {
  const db = ctx.db<typeof schema>();
  const profiles = await db.select().from(schema.profiles);
  const now = Date.now();
  const wanted: string[] = [];
  for (const profile of profiles) {
    const key = profile.avatarBlobKey;
    if (!key) continue;
    const checkedAt = avatarCheckedAt.get(key) ?? 0;
    if (now - checkedAt < 10 * 60_000) continue;
    avatarCheckedAt.set(key, now);
    const head = await ctx.blobs.head(key).catch(() => null);
    if (!head) wanted.push(key);
  }
  if (wanted.length === 0) return;
  const [rows] = await neonSql(ctx, [
    {
      query: `SELECT "blob_key", "data_base64" FROM "avatar_blobs" WHERE "blob_key" = ANY($1)`,
      params: [wanted],
    },
  ]);
  for (const row of rows ?? []) {
    const key = String(row.blob_key ?? "");
    const base64 = String(row.data_base64 ?? "");
    if (!key || !base64) continue;
    try {
      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      await ctx.blobs.put(key, bytes, { contentType: "image/jpeg" });
    } catch {
      // foto ilegível no Neon: perfil fica sem foto, sem quebrar
    }
  }
}

// ---------- subir do banco local pro Neon ----------

export async function neonPush(ctx: Ctx): Promise<void> {
  if (!neonEnabled()) return;
  try {
    await ensureTables(ctx);
    const db = ctx.db<typeof schema>();
    const queries: NeonQuery[] = [];
    const pushedVersions: { table: string; key: string; version: string }[] =
      [];
    for (const table of TABLES) {
      const localRows = (await db
        .select()
        .from(table.local as never)) as unknown as Record<string, unknown>[];
      const synced =
        syncedVersion.get(table.name) ?? new Map<string, string>();
      syncedVersion.set(table.name, synced);
      const localKeys = new Set<string>();
      const changed: Record<string, unknown>[] = [];
      for (const row of localRows) {
        const key = pkKeyOf(table, row);
        localKeys.add(key);
        const version = versionOf(table, row);
        if (synced.get(key) !== version) {
          changed.push(row);
          pushedVersions.push({ table: table.name, key, version });
        }
      }
      // sobe em lotes (INSERT com várias linhas de uma vez)
      const colNames = table.columns.map((c) => `"${c.name}"`).join(", ");
      const updates = table.columns
        .filter((c) => !table.primaryKey.includes(c.name))
        .map((c) => `"${c.name}" = EXCLUDED."${c.name}"`)
        .join(", ");
      const conflict = table.primaryKey.map((c) => `"${c}"`).join(", ");
      for (let i = 0; i < changed.length; i += 50) {
        const batch = changed.slice(i, i + 50);
        const params: (string | number | null | string[])[] = [];
        const tuples = batch.map((row) => {
          const placeholders = table.columns.map((column) => {
            params.push(
              (row[camelOf(column.name)] as string | number | null) ?? null,
            );
            return `$${params.length}`;
          });
          return `(${placeholders.join(", ")})`;
        });
        queries.push({
          query: `INSERT INTO "${table.name}" (${colNames}) VALUES ${tuples.join(", ")} ON CONFLICT (${conflict}) DO UPDATE SET ${updates}`,
          params,
        });
      }
      // apaga no Neon só o que existia na última baixa e sumiu
      // do local nesta ação (logout, layout refeito, registro
      // duplicado fundido, partida antiga limpa)
      if (pullSucceeded) {
        const seen = seenKeys.get(table.name) ?? new Set<string>();
        for (const key of seen) {
          if (localKeys.has(key)) continue;
          const parts = key.split("\u0001");
          const where = table.primaryKey
            .map((col, idx) => `"${col}" = $${idx + 1}`)
            .join(" AND ");
          queries.push({
            query: `DELETE FROM "${table.name}" WHERE ${where}`,
            params: parts,
          });
          pushedVersions.push({ table: table.name, key, version: "" });
        }
      }
    }
    if (queries.length === 0) return;
    await neonSql(ctx, queries);
    for (const pushed of pushedVersions) {
      const synced = syncedVersion.get(pushed.table);
      if (!synced) continue;
      if (pushed.version === "") synced.delete(pushed.key);
      else synced.set(pushed.key, pushed.version);
    }
  } catch (error) {
    if (error instanceof NeonDisabled) return;
    console.warn(
      "Neon: não consegui subir as contas agora, tento de novo na próxima ação.",
      error instanceof Error ? error.message : error,
    );
  }
}

// ---------- foto de perfil no Neon ----------

export async function neonSaveAvatar(
  ctx: Ctx,
  key: string,
  bytes: Uint8Array,
): Promise<void> {
  if (!neonEnabled()) return;
  try {
    await ensureTables(ctx);
    let binary = "";
    for (let i = 0; i < bytes.length; i += 8192) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    }
    await neonSql(ctx, [
      {
        query: `INSERT INTO "avatar_blobs" ("blob_key", "data_base64", "updated_at") VALUES ($1, $2, $3) ON CONFLICT ("blob_key") DO UPDATE SET "data_base64" = EXCLUDED."data_base64", "updated_at" = EXCLUDED."updated_at"`,
        params: [key, btoa(binary), Date.now()],
      },
    ]);
    avatarCheckedAt.set(key, Date.now());
  } catch (error) {
    if (error instanceof NeonDisabled) return;
    console.warn(
      "Neon: não consegui guardar a foto de perfil no banco externo.",
      error instanceof Error ? error.message : error,
    );
  }
}

export async function neonDeleteAvatar(
  ctx: Ctx,
  key: string,
): Promise<void> {
  if (!neonEnabled()) return;
  try {
    await ensureTables(ctx);
    await neonSql(ctx, [
      {
        query: `DELETE FROM "avatar_blobs" WHERE "blob_key" = $1`,
        params: [key],
      },
    ]);
  } catch {
    // foto antiga sobrando no Neon não atrapalha ninguém
  }
}
