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
//   Neon e FUNDE com o banco local — é isso que restaura as
//   contas num servidor novo/resetado. Depois da ação, sobe
//   pro Neon só o que mudou, também fundindo. Na primeira
//   vez, com o Neon vazio e contas já no servidor, as contas
//   locais sobem sozinhas (migração automática, sem apagar
//   nada).
// - v215 (bug do Ouro IV que voltou pra Ouro I ao reentrar, e
//   do Entrar que não entrava): a fusão NUNCA é sobrescrita
//   cega pela cópia com relógio maior. Progresso (pontos, XP,
//   vitórias, derrotas) de uma cópia que está atrás em tudo é
//   cópia velha (snapshot antigo do Neon, servidor reiniciado
//   com banco velho, instância antiga do deploy) e não
//   rebaixa o progresso mais novo — nem na baixa, nem na
//   subida (o UPDATE no Postgres tem a mesma trava). Derrota
//   de verdade não é cópia velha: ela derruba os pontos mas
//   sobe derrotas/XP, então vale a versão mais recente.
//   Senha guardada também nunca é apagada por cópia sem
//   senha, selo de verificado nunca some na fusão, e partida
//   ranqueada já resolvida nunca volta a ficar ativa. A
//   fusão é sempre da MESMA linha (mesma chave primária):
//   progresso, XP e selo de uma conta nunca vazam pra outra.
// - v216: a marca de reparo único da conta do dono
//   (owner_repairs) espelha junto, e o reparo em si roda
//   DEPOIS da baixa (repairOwnerMirrorRows em actions.ts,
//   chamado entre neonPull e neonPush de cada ação durável):
//   migração local roda antes da baixa e pegava zero linhas
//   no servidor externo, era por isso que a conta pública
//   continuava Bronze I/1.000 mesmo depois do deploy.
// - Salas, fila de busca e eventos da partida NÃO vão pro
//   Neon: são estado passageiro da partida, e o sync da
//   partida (10x/s) nunca espera o banco externo — ping da
//   partida intacto.
// - Se o Neon estiver fora do ar, o jogo não quebra: a ação
//   roda no banco local e a próxima ação durável tenta
//   sincronizar de novo.
// - v222 (conta do dono "sumindo" de novo entre deploys no
//   Render, print das 21:22 com "usuário não encontrado"
//   depois de ele já ter entrado certo às 20:48): o espelho
//   virou APPEND-ONLY pra conta. Linha de profiles/players/
//   owner_repairs NUNCA é apagada no Neon por estar ausente
//   no banco local — ausência local é servidor novo, baixa
//   que falhou/atrasou ou instância velha do deploy, nunca
//   ordem de apagar conta (não existe apagar conta no jogo).
//   Antes, o neonPush apagava no Neon qualquer linha vista
//   na última baixa e ausente no local, pra TODAS as
//   tabelas: bastava o estado local divergir do snapshot da
//   baixa (ação concorrente durante a primeira baixa do
//   deploy novo, baixa parcial, instâncias do deploy se
//   sobrepondo) pra conta sumir do banco durável. Agora
//   exclusão pelo espelho só vale pras tabelas em que apagar
//   é ação de verdade do jogador (sessão/logout, amigo
//   removido, layout refeito, partida antiga limpa) e só
//   com o snapshot de uma baixa que COMPLETOU nesta ação
//   (ou há poucos segundos, com as ações duráveis em fila
//   uma de cada vez — ver defineDurableAction). Baixa que
//   falha não marca nada como visto, não apaga nada e é
//   tentada de novo já na próxima ação (sem esperar o
//   intervalo: intervalo só vale depois de baixa que deu
//   certo), e o Entrar distingue "baixa ainda não chegou"
//   de "conta não existe" (actions.ts). Subida é por tabela:
//   falha numa tabela (amigos, por exemplo) não bloqueia a
//   subida das contas. Linha do Neon com coluna vazia de
//   versão antiga ganha o padrão do jogo na baixa em vez de
//   derrubar a baixa inteira e deixar todo mundo "não
//   encontrado" num servidor novo.
// - v224 (print do Render às 22:03: ENTRAR danielserra e o
//   erro genérico de servidor, duas tentativas): preparar
//   tabelas virou duas fases (CREATE depois ALTER) com
//   fallback comando a comando quando o lote é recusado por
//   erro de SQL, a baixa cai pra tabela a tabela se uma
//   tabela nova (profile_friends/owner_repairs) ainda não
//   existir/recusar no Neon sem derrubar as contas, tabela
//   local nova ausente é pulada na baixa (a autocura do
//   schema local em actions.ts a recria) e a fusão relê a
//   linha local antes de gravar, pra baixa que termina em
//   segundo plano não apagar senha recém-definida no Entrar
//   do dono. Nas ações de entrada a baixa/subida têm
//   orçamento de tempo (actions.ts): Neon lento vira
//   server_loading com nova tentativa automática, ou
//   restauração local do dono na janela de hoje — nunca
//   exceção genérica.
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
    // false = sem NEON_DATABASE_URL válida neste servidor.
    // Dentro da Muse é o estado normal (external=false);
    // no standalone público external=true e enabled=false
    // é configuração quebrada (b20261231-8)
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
};

// ---------- configuração ----------
// Sem NEON_DATABASE_URL neste servidor (Muse/local), tudo
// abaixo vira não-operação e o jogo roda só no banco local,
// como sempre. Guardamos a resposta pra não perguntar de
// novo a cada ação.

type NeonQuery = NeonHttpQuery;

let neonState: "unknown" | "on" | "off" = "unknown";
let neonRetryAt = 0;
// b20261231-8 (conta do dono sumiu DE NOVO depois de ele
// entrar, jogar e subir pra Diamante I, ao reabrir depois
// do HTTP 503): o espelho precisa distinguir "sem Neon
// dentro da Muse" (banco local do espaço é durável, estado
// normal) de "sem Neon no servidor público" (banco local do
// Render é efêmero: conta criada ali some no reinício).
// Antes os dois eram o mesmo "disabled" silencioso, a baixa
// era dada como completa com o servidor vazio e o Entrar
// pedia código de recuperação de novo. Agora a ponte diz
// se é externa (external) e se a variável tá configurada;
// standalone antigo, que ainda não manda esses campos, é
// reconhecido pelo viewer sem `source` (o servidor do repo
// monta viewer só com isOwner; a Muse sempre manda source).
let bridgeExternal = false;
let bridgeConfigured: boolean | null = null;
let lastNeonErrorKind: string | null = null;
let lastPushOkAt = 0;
let lastPushFailedTables: string[] = [];

function ctxLooksExternal(ctx: Ctx): boolean {
  const viewer = (ctx as { viewer?: unknown }).viewer;
  return (
    viewer !== null &&
    typeof viewer === "object" &&
    !("source" in (viewer as Record<string, unknown>))
  );
}

export function neonMisconfigured(): boolean {
  return neonState === "off" && bridgeExternal;
}

function neonErrorKind(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const status = message.match(/Neon respondeu (\d{3})/)?.[1];
  if (status) return `neon_http_${status}`;
  if (/abort|timeout|timed out/i.test(message)) return "timeout";
  if (/fetch|network|ECONN|ENOTFOUND|socket/i.test(message)) {
    return "network";
  }
  return "unknown";
}

// sem a variável neste servidor: sinal interno pra parar a
// sincronização sem tocar em nada (dentro da Muse é o
// estado normal; no servidor público vira misconfigured e
// as ações de conta falham fechadas, ver actions.ts)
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
    bridgeExternal = ctxLooksExternal(ctx);
    bridgeConfigured = false;
    neonRetryAt = Date.now() + 5 * 60_000;
    throw new NeonDisabled();
  }
  const response = await (executor as NeonSqlExecutor).call(
    ctx,
    neonSqlContract,
    { queries },
  );
  bridgeExternal =
    response.external ?? (ctxLooksExternal(ctx) || bridgeExternal);
  bridgeConfigured =
    response.configured ?? (response.enabled ? true : false);
  if (!response.enabled) {
    neonState = "off";
    neonRetryAt = Date.now() + 5 * 60_000;
    throw new NeonDisabled();
  }
  neonState = "on";
  if (response.error) {
    lastNeonErrorKind = neonErrorKind(new Error(response.error));
    throw new Error(response.error);
  }
  lastNeonErrorKind = null;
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
      int("points_bot"),
      int("wins_bot"),
      int("losses_bot"),
      int("xp"),
      int("wins"),
      int("losses"),
      text("country"),
      int("verified"),
      // ID numérico público do jogador: permanente, a fusão
      // nunca apaga nem troca um ID já atribuído
      int("player_id"),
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
      // modo ranqueado escolhido (patente mostrada no menu):
      // espelha junto pra reabrir em qualquer servidor com a
      // patente que o jogador colocou
      text("set_ranked_kind"),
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
      // cópia do hash da senha da conta (b20261231-6): se a
      // linha da conta sumir e este registro ficar, o Entrar
      // confere a senha digitada aqui e recria a conta —
      // ver schema.ts (players.password_hash)
      text("password_hash"),
      int("points"),
      int("points_bot"),
      int("wins_bot"),
      int("losses_bot"),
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
    // marca de reparo único da conta do dono (v216): sobe e
    // desce junto com as contas pra redeploy/servidor novo
    // não reaplicar o piso do Ouro IV nem desfazer derrota
    // jogada depois do reparo
    name: "owner_repairs",
    primaryKey: ["subject"],
    local: schema.ownerRepairs,
    localPk: schema.ownerRepairs.subject,
    versioned: true,
    columns: [text("subject"), bigint("repaired_at"), bigint("updated_at")],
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
    // amigos/pedidos pelo ID numérico dos dois lados: espelha
    // igual às contas; recusar/remover apaga a linha dos dois
    // lados (exclusão de linha vista na baixa, como o logout)
    name: "profile_friends",
    primaryKey: ["requester_player_id", "addressee_player_id"],
    local: schema.profileFriends,
    localPk: [
      schema.profileFriends.requesterPlayerId,
      schema.profileFriends.addresseePlayerId,
    ],
    versioned: true,
    columns: [
      int("requester_player_id"),
      int("addressee_player_id"),
      text("status"),
      bigint("created_at"),
      bigint("updated_at"),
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

// v224: criar/completar tabelas em duas fases — primeiro os
// CREATE (tabela nova ausente no Neon, ex.: owner_repairs/
// profile_friends, nasce aqui), depois os ALTER de coluna.
// Antes era um lote só de ~76 comandos: um comando recusado
// derrubava o lote inteiro (transação), a baixa falhava em
// toda ação e o Entrar caía no erro genérico do print das
// 22:03. Agora, se um lote é recusado por erro de SQL, os
// comandos dele rodam um a um (best-effort): o que dá pra
// criar/completar entra, e só o comando problemático fica
// pra próxima tentativa. Falha de rede/tempo NÃO cai no
// um-a-um (seriam dezenas de esperas): ela sobe como baixa
// falhada e a ação responde server_loading/recupera local.
async function runDdlBatch(
  ctx: Ctx,
  queries: NeonQuery[],
): Promise<void> {
  try {
    await neonSql(ctx, queries);
  } catch (error) {
    if (error instanceof NeonDisabled) throw error;
    const message = error instanceof Error ? error.message : "";
    const sqlRefused = /Neon respondeu 4\d\d/.test(message);
    if (!sqlRefused) throw error;
    let lastError: unknown = null;
    for (const query of queries) {
      try {
        await neonSql(ctx, [query]);
      } catch (singleError) {
        if (singleError instanceof NeonDisabled) throw singleError;
        lastError = singleError;
        console.warn(
          "Neon: um comando de preparar tabela foi recusado, seguindo com os outros.",
          singleError instanceof Error
            ? singleError.message
            : singleError,
        );
      }
    }
    // se TODOS foram recusados, a preparação falhou de
    // verdade: sobe o erro pra baixa marcar falhada
    if (lastError !== null && queries.length === 1) throw lastError;
  }
}

function ensureTablesOnce(ctx: Ctx): Promise<void> {
  if (!tablesReady) {
    const creates: NeonQuery[] = [];
    const alters: NeonQuery[] = [];
    for (const table of TABLES) {
      const cols = table.columns
        .map((c) => `"${c.name}" ${PG_TYPE[c.kind]}`)
        .join(", ");
      const pk = table.primaryKey.map((c) => `"${c}"`).join(", ");
      creates.push({
        query: `CREATE TABLE IF NOT EXISTS "${table.name}" (${cols}, PRIMARY KEY (${pk}))`,
        params: [],
      });
      // se a tabela já existia de uma versão antiga do jogo,
      // completa as colunas que faltarem sem apagar dado nenhum
      for (const column of table.columns) {
        alters.push({
          query: `ALTER TABLE "${table.name}" ADD COLUMN IF NOT EXISTS "${column.name}" ${PG_TYPE[column.kind]}`,
          params: [],
        });
      }
    }
    // bytes da foto de perfil (JPEG pequeno em base64): a chave
    // fica no perfil, a foto em si mora aqui pra voltar junto
    // com a conta num servidor novo
    creates.push({
      query: `CREATE TABLE IF NOT EXISTS "avatar_blobs" ("blob_key" TEXT PRIMARY KEY, "data_base64" TEXT NOT NULL, "updated_at" BIGINT NOT NULL)`,
      params: [],
    });
    tablesReady = (async () => {
      await runDdlBatch(ctx, creates);
      // b20261231-7: completar coluna que falta sem mandar
      // ~80 ALTERs a cada processo novo. No servidor real a
      // preparação das tabelas era a parte lenta/falhável da
      // baixa (lote recusado caía pra comando a comando,
      // dezenas de chamadas HTTP segurando a fila das ações
      // duráveis e o Entrar atrás dela). Agora uma consulta
      // ao catálogo diz quais colunas já existem e só a que
      // falta de verdade (ex.: players.password_hash da b6)
      // recebe ALTER. Catálogo ilegível/recusado cai pro
      // lote de ALTERs de antes, sem perder a autocura.
      try {
        const [existing] = await neonSql(ctx, [
          {
            query:
              "SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public'",
            params: [],
          },
        ]);
        const have = new Set(
          (existing ?? []).map(
            (row) => `${String(row.table_name)}.${String(row.column_name)}`,
          ),
        );
        const missing = TABLES.flatMap((table) =>
          table.columns
            .filter((column) => !have.has(`${table.name}.${column.name}`))
            .map((column) => ({
              query: `ALTER TABLE "${table.name}" ADD COLUMN IF NOT EXISTS "${column.name}" ${PG_TYPE[column.kind]}`,
              params: [],
            })),
        );
        if (missing.length > 0) await runDdlBatch(ctx, missing);
      } catch (error) {
        if (error instanceof NeonDisabled) throw error;
        console.warn(
          "Neon: catálogo de colunas não leu agora, completando as tabelas do jeito antigo.",
          error instanceof Error ? error.message : error,
        );
        await runDdlBatch(ctx, alters);
      }
    })();
    tablesReady.catch(() => {
      tablesReady = null;
    });
  }
  return tablesReady;
}

// criar/completar as tabelas com uma segunda tentativa na
// hora: no deploy novo, a instância velha e a nova podem
// criar as tabelas ao mesmo tempo e o Postgres recusa uma
// das duas (CREATE TABLE IF NOT EXISTS concorrente), ou o
// Neon acorda devagar na primeira chamada — sem a segunda
// tentativa, a primeira baixa falhava e o Entrar dizia
// "usuário não encontrado" pra conta que existe
async function ensureTables(ctx: Ctx): Promise<void> {
  try {
    await ensureTablesOnce(ctx);
  } catch (error) {
    if (error instanceof NeonDisabled) throw error;
    await new Promise((r) => setTimeout(r, 400));
    await ensureTablesOnce(ctx);
  }
}

// ---------- estado da sincronização neste processo ----------

// Resultado de uma baixa do Neon, entregue pra ação durável
// (defineDurableAction em actions.ts) e devolvido na subida:
// - "ok": baixou agora e fundiu no banco local;
// - "fresh": baixa que deu certo há poucos segundos, vale
//   ela (não baixa de novo a cada ação);
// - "disabled": sem NEON_DATABASE_URL dentro da Muse, o
//   banco local do espaço é a fonte durável e pronto;
// - "misconfigured": servidor público standalone sem
//   NEON_DATABASE_URL válida (b20261231-8). O banco local
//   dele é efêmero, então conta/progresso NÃO podem ser
//   criados nem confirmados aqui: ação de conta falha
//   fechada (server_loading) em vez de gravar no vazio e
//   sumir no próximo reinício/503;
// - "failed": tem Neon configurado mas a baixa NÃO chegou
//   (fora do ar, acordando, instância velha do deploy
//   disputando a criação das tabelas...). Conta ausente no
//   local neste estado NÃO quer dizer conta inexistente: o
//   Entrar responde "carregando as contas, tenta de novo"
//   em vez de "usuário não encontrado", nada é apagado no
//   Neon e a próxima ação tenta baixar de novo na hora.
// `seen` são as chaves que estavam no Neon E presentes no
// banco local ao fim da baixa: só elas podem ser apagadas
// na subida (e só nas tabelas apagáveis, ver neonPush) se
// o jogador apagar de verdade durante a ação (logout,
// remover amigo...). Baixa que falhou devolve seen vazio:
// ausência local nunca vira exclusão no banco durável.
export type NeonPullStatus =
  | "ok"
  | "fresh"
  | "disabled"
  | "misconfigured"
  | "failed";
export type NeonPullResult = {
  status: NeonPullStatus;
  seen: Map<string, Set<string>>;
};

// última baixa que DEU CERTO (evita baixar a cada ação).
// Baixa que falhou não entra aqui: ela é tentada de novo já
// na próxima ação durável, sem esperar intervalo nenhum —
// era o intervalo contando da tentativa (mesmo falhada ou
// ainda em andamento) que deixava ação concorrente rodar
// no banco local vazio do deploy novo e responder que a
// conta não existia.
let lastPullOkAt = 0;
// 10s (era 4s): cada baixa lê todas as tabelas duráveis no
// Neon e as ações duráveis rodam em fila — intervalo maior
// alivia o servidor grátis (HTTP 503 por sobrecarga) sem
// atrasar o jogo: partida não espera baixa, e subida
// falhada força baixa nova na ação seguinte de qualquer jeito
const PULL_INTERVAL_MS = 10_000;
let pullEverSucceeded = false;
let lastPullOutcome: NeonPullStatus | "none" = "none";
// última subida falhou: a próxima ação baixa de novo em vez
// de valer a baixa "fresh", pra fusão recolocar o progresso
// local e a subida tentar outra vez com a cópia certa
let lastPushFailed = false;
// baixa em andamento: quem chegar durante ela espera a
// MESMA baixa terminar em vez de rodar no banco local ainda
// vazio (as ações duráveis também rodam em fila, uma de
// cada vez, em actions.ts — isto aqui é a segunda trava)
let pullInFlight: Promise<NeonPullResult> | null = null;
// snapshot da última baixa que deu certo, pra subida de uma
// ação que pegou a baixa "fresh" ainda saber o que existia
let lastSeenKeys = new Map<string, Set<string>>();
// updated_at já sincronizado por linha (não sobe de novo o
// que não mudou); pra tabela sem updated_at, guarda a linha
// inteira serializada
const syncedVersion = new Map<string, Map<string, string>>();
// fotos já conferidas neste processo (não pergunta toda hora)
const avatarCheckedAt = new Map<string, number>();

// estado do espelho pra quem precisa distinguir "conta não
// existe" de "contas ainda não baixaram" (Entrar, atribuição
// de ID em actions.ts): pullFailed = tem Neon configurado e
// a última tentativa de baixa não chegou. pullPending =
// baixa ainda em andamento (ou nenhuma baixa completou neste
// processo ainda): era o buraco do print de 2026-12-31
// 10:24 — deploy novo, primeira baixa lenta passou do
// orçamento de 5s do Entrar, o handler rodou no banco local
// ainda vazio com a baixa em segundo plano, lastPullOutcome
// ainda era "none" (não "failed") e a resposta foi "usuário
// não encontrado" pra conta que existe. Baixa pendente conta
// como falhada pra quem decide: ausência local com baixa
// pendente/falhada NUNCA é conta inexistente, é
// server_loading e a tela tenta de novo sozinha.
// b20261231-4: pendente só enquanto NENHUMA baixa completou
// neste processo. Depois da primeira baixa que deu certo, as
// contas já estão no local — baixa de atualização em
// andamento (ou a hidratação de fotos depois dela, que
// segura o pullInFlight) não pode mais transformar conta
// ausente em server_loading sem fim nem segurar a autocura
// do Entrar: ausência local aí é ausência de verdade e o
// handler decide (recria com prova do aparelho ou responde
// usuário não encontrado pra nome que não existe mesmo).
export function neonMirrorState(): {
  pullFailed: boolean;
  pullPending: boolean;
  pullEverSucceeded: boolean;
  misconfigured: boolean;
  external: boolean;
  configured: boolean | null;
  lastPullOutcome: NeonPullStatus | "none";
  lastPullOkAt: number;
  lastPushOkAt: number;
  lastPushFailed: boolean;
  lastPushFailedTables: string[];
  lastErrorKind: string | null;
} {
  const misconfigured =
    lastPullOutcome === "misconfigured" || neonMisconfigured();
  const pullPending =
    lastPullOutcome !== "disabled" &&
    !misconfigured &&
    !pullEverSucceeded &&
    (pullInFlight !== null || lastPullOutcome === "none");
  return {
    pullFailed:
      lastPullOutcome === "failed" || pullPending || misconfigured,
    pullPending,
    pullEverSucceeded,
    misconfigured,
    external: bridgeExternal,
    configured: bridgeConfigured,
    lastPullOutcome,
    lastPullOkAt,
    lastPushOkAt,
    lastPushFailed,
    lastPushFailedTables: [...lastPushFailedTables],
    lastErrorKind: lastNeonErrorKind,
  };
}

// impressão digital da linha inteira (não só o updated_at):
// mudança que não mexe no updated_at — migração que restaura
// pontos, por exemplo — também conta como mudança e sobe pro
// Neon; antes ela era dada como sincronizada e a baixa
// seguinte sobrescrevia a restauração com a cópia velha.
// Número que volta do Neon como texto (BIGINT) normaliza pra
// número, pra mesma linha ter a mesma impressão dos dois lados.
function versionOf(
  table: DurableTable,
  row: Record<string, unknown>,
): string {
  return JSON.stringify(
    table.columns.map((c) => {
      const raw = row[c.name] ?? row[camelOf(c.name)] ?? null;
      if (raw === null) return null;
      return c.kind === "text" ? String(raw) : Number(raw);
    }),
  );
}

// linha local (camelCase do Drizzle) na forma do Neon
// (snake_case, números como número), pra fundir/comparar
function snakeRowOf(
  table: DurableTable,
  row: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const column of table.columns) {
    const raw = row[column.name] ?? row[camelOf(column.name)] ?? null;
    out[column.name] =
      raw === null
        ? null
        : column.kind === "text"
          ? String(raw)
          : Number(raw);
  }
  return out;
}

// Marca do ajuste pedido pelo dono em 2026-12-29: só a
// conta exata dele (danielserra) fica com as estatísticas da
// Ranqueada Online zeradas (vitórias/derrotas do online em
// 0; Contra Bot, pontos e XP intactos). A marca mora em
// owner_repairs (espelhada no Neon) e é gravada pelo ajuste
// em actions.ts (applyOwnerOnlineStatsReset). Ela precisa
// ser conhecida aqui porque a fusão abaixo trata
// vitórias/derrotas como "só sobem" (vale o maior): sem a
// exceção, a cópia velha do Neon com o histórico antigo
// (8 vitórias/1 derrota) ressuscitaria o histórico zerado
// na primeira baixa depois de ele jogar uma online. Com a
// marca, só nas linhas do nome exato dele, vitórias/derrotas
// do online seguem a cópia do progresso (dominância sem
// essas duas colunas, depois a mais recente) em vez do
// maior — igual aos pontos, que derrota derruba de verdade.
// Nenhuma outra conta muda de regra.
// A marca é a "-zero-2": a primeira ("-zero") zerou só as
// linhas do nome exato, mas o registro antigo dele com o
// nome cortado ("danielser") continuou com as 7 vitórias e
// ressuscitava o histórico em todo sync/tabela (vale o
// maior), então no Render continuou 7V/0D mesmo com os
// pontos já em Bronze I. A marca nova recomeça o zero
// cobrindo também o nome cortado dele (actions.ts) e a
// fusão abaixo reconhece o cortado como linha dele.
// Rodada nova ("-zero-3", prints das 23:32-23:35 de
// 2026-12-29): um envio parcial pro GitHub subiu código
// VELHO por cima do completo (actions/neon/game antigos,
// sem a migração 0048) e o deploy desse código velho
// ressuscitou a conta antiga dele (Bronze I, 7V/0D no
// online, sem verificado, Entrar = "usuário não
// encontrado"). As marcas da rodada anterior já tinham
// fechado (ele entrou e a conta estava certa, Platina IV),
// então sem marca nova nenhuma trava segurava o estado
// certo. Esta rodada recomeça zero/recuperação/restauração
// do bot com marcas novas; a causa raiz (envio parcial) tá
// documentada em DEPLOY-RENDER.md e o envio desta correção
// é o código inteiro num commit só, conferido arquivo a
// arquivo contra o repo.
export const OWNER_ONLINE_STATS_RESET_MARK =
  "online-stats:danielserra:2026-12-29-zero-3";

// Marcas da recuperação da conta do dono pedida em
// 2026-12-29 à noite (print do Render: ENTRAR danielserra =
// "usuário não encontrado", CRIAR CONTA = nome igual ao do
// ranking — a linha da conta sumiu de novo, só o registro
// dele no ranking sobrou). A recuperação em actions.ts
// (applyOwnerAccountRecovery) recria/restaura SÓ a conta
// exata dele no estado que ele confirmou — Ranqueada Contra
// Bot Platina IV, 2.655 pontos; Ranqueada Online Bronze I,
// 1.000 pontos, estatísticas do online zeradas; verificado,
// ID 10000001 — e a senha dele entra (hash guardado que
// ainda exista é preservado; sem hash, o Entrar no aparelho
// dele, com o perfil salvo e o token batendo com o registro
// dele no ranking, define a senha digitada uma vez). As
// marcas moram aqui porque a fusão precisa delas: os
// valores restaurados são MENORES que os da cópia velha do
// Neon (online 1.000/0V contra 2.135/7V), então a cópia
// velha "domina" o progresso e, sem exceção, a baixa/subida
// desfaria a recuperação na hora. Com a marca de
// recuperação ativa, só nas linhas dele (nome exato ou
// cortado), pontos dos dois modos e vitórias/derrotas do
// online seguem a cópia MAIS RECENTE (a restaurada, e
// depois o que ele jogar), e a senha definida no Entrar da
// recuperação sobe por cima do hash velho. A marca de fim
// grava quando ele entra (senha certa ou definida) e a
// exceção continua valendo por uma graça curta depois dela
// pra subida dessa mesma ação gravar os valores restaurados
// no Neon; passado isso, volta a regra normal pra todo
// mundo, inclusive pra ele. Nenhuma outra conta muda.
// Rodada "-restore-3": ver o bloco do "-zero-3" acima —
// código velho deployado por cima derrubou a conta de novo
// depois que a recuperação anterior já tinha fechado.
export const OWNER_ACCOUNT_RECOVERY_MARK =
  "account-recovery:danielserra:2026-12-29-restore-3";
export const OWNER_ACCOUNT_RECOVERY_DONE_MARK =
  `${OWNER_ACCOUNT_RECOVERY_MARK}:done`;
const OWNER_ACCOUNT_RECOVERY_GRACE_MS = 15 * 60_000;

// Restauração da Ranqueada Contra Bot do dono pedida de novo
// em 2026-12-29 à noite (print do Meu Perfil no Render, depois
// da recuperação da conta dar certo): ele entrou, a Online
// ficou Bronze I/1.000 com estatísticas zeradas como pedido,
// mas a Contra Bot voltou pra Bronze I/1.000 em vez de Platina
// IV/2.655. Causa: as marcas anteriores já tinham fechado —
// o ajuste do modo bot gravou a marca de fim quando ele jogou
// e subiu de Platina III pra IV, e a recuperação gravou a
// marca de fim quando ele entrou — então nenhuma trava
// segurava mais os 2.655, e a cópia velha do espelho (1.000,
// escrita depois pela instância antiga do deploy) venceu a
// fusão pelo relógio. Esta marca NOVA ("-restore-2") recomeça
// a restauração SÓ do modo bot da conta exata dele: o ajuste
// em actions.ts (applyOwnerBotRankAdjustment) volta os
// points_bot pra 2.655 depois de cada baixa e segura o valor
// no sync/salvamento até ele terminar uma ranqueada contra
// bot depois desta marca; a fusão abaixo e a subida pro Neon
// também respeitam a marca nas linhas dele (nome exato ou
// cortado), pra cópia velha com relógio na frente não
// derrubar os 2.655 de novo. Online (pontos e estatísticas),
// XP e histórico dos dois modos não são tocados aqui, e
// nenhuma outra conta muda de regra. Terminou uma contra
// bot, a marca de fim grava e vale a regra normal: o
// desfecho já moveu os pontos a partir dos 2.655.
// Rodada "-restore-3": ver o bloco do "-zero-3" acima.
export const OWNER_BOT_RANK_RESTORE_MARK =
  "bot-rank:danielserra:2026-12-29-platina-iv-2655-restore-3";
export const OWNER_BOT_RANK_RESTORE_DONE_MARK =
  `${OWNER_BOT_RANK_RESTORE_MARK}:done`;
export const OWNER_BOT_RANK_RESTORE_POINTS = 2655; // Platina IV

// restauração do modo bot ativa pra fusão: marca presente e
// sem marca de fim (a de fim só grava depois que ele termina
// uma ranqueada contra bot já a partir dos 2.655)
function ownerBotRankRestoreActiveFromMarks(
  marks: { subject: string }[],
): boolean {
  return (
    marks.some((m) => m.subject === OWNER_BOT_RANK_RESTORE_MARK) &&
    !marks.some((m) => m.subject === OWNER_BOT_RANK_RESTORE_DONE_MARK)
  );
}

async function ownerBotRankRestoreMarked(ctx: Ctx): Promise<boolean> {
  try {
    const db = ctx.db<typeof schema>();
    const rows = await db.select().from(schema.ownerRepairs);
    return ownerBotRankRestoreActiveFromMarks(rows);
  } catch {
    return false;
  }
}

// recuperação ativa pra fusão: marca presente e (sem marca
// de fim, ou fim gravado há pouco — a subida da ação que
// concluiu a recuperação ainda precisa gravar os valores
// restaurados e a senha definida no Neon)
function ownerAccountRecoveryActiveFromMarks(
  marks: { subject: string; repairedAt: number }[],
  now: number,
): boolean {
  if (!marks.some((m) => m.subject === OWNER_ACCOUNT_RECOVERY_MARK)) {
    return false;
  }
  const doneAt = Math.max(
    0,
    ...marks
      .filter((m) => m.subject === OWNER_ACCOUNT_RECOVERY_DONE_MARK)
      .map((m) => m.repairedAt),
  );
  return doneAt === 0 || now - doneAt < OWNER_ACCOUNT_RECOVERY_GRACE_MS;
}

async function ownerAccountRecoveryMarked(ctx: Ctx): Promise<boolean> {
  try {
    const db = ctx.db<typeof schema>();
    const rows = await db.select().from(schema.ownerRepairs);
    return ownerAccountRecoveryActiveFromMarks(rows, Date.now());
  } catch {
    return false;
  }
}

function isOwnerRowName(name: unknown): boolean {
  if (typeof name !== "string") return false;
  const key = name
    .trim()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  // nome exato dele, ou o nome cortado dele de aparelho
  // antigo (começo do nome completo, faltando 1-3 letras —
  // mesma regra do isTruncatedVariant em actions.ts): o
  // registro cortado é o mesmo jogador e funde no grupo
  // dele na tabela, então a exceção do zero vale pra ele
  // também, senão a cópia velha dele ressuscita as vitórias
  return (
    key === "danielserra" ||
    (key.length >= 6 &&
      "danielserra".length - key.length >= 1 &&
      "danielserra".length - key.length <= 3 &&
      "danielserra".startsWith(key))
  );
}

// a marca do zero das estatísticas online do dono já existe
// neste banco local? (na baixa, a marca que veio do Neon
// nesta mesma baixa também conta — ver neonPullOnce)
async function ownerOnlineStatsResetMarked(ctx: Ctx): Promise<boolean> {
  try {
    const db = ctx.db<typeof schema>();
    const rows = await db.select().from(schema.ownerRepairs);
    return rows.some((r) => r.subject === OWNER_ONLINE_STATS_RESET_MARK);
  } catch {
    // tabela de marcas ausente/ilegível no local: sem marca
    // legível, vale a regra normal (maior histórico) e o
    // ajuste em actions.ts tenta de novo na próxima ação
    return false;
  }
}

// ---------- fusão segura local x Neon (v215) ----------
// Progresso do jogador nas tabelas profiles/players. Cópia
// que está atrás (ou igual) em TODOS eles e atrás em pelo
// menos um é snapshot velho: ela não rebaixa a outra, mesmo
// se o relógio dela estiver na frente (instância antiga do
// deploy escrevendo depois, servidor que reiniciou com banco
// velho). Estado legítimo mais novo nunca está atrás em
// tudo: vitória sobe pontos/vitórias/XP, derrota derruba os
// pontos mas sobe derrotas e XP, abandono sobe derrotas, e
// ajuste/país/foto/senha não mexem no progresso (empate em
// tudo = vale a versão mais recente).
const PROGRESS_COLUMNS = [
  "points",
  "points_bot",
  "xp",
  "wins",
  "losses",
  "wins_bot",
  "losses_bot",
] as const;

function isProgressTable(table: DurableTable): boolean {
  return table.name === "profiles" || table.name === "players";
}

function progressNum(row: Record<string, unknown>, col: string): number {
  const v = Number(row[col] ?? 0);
  return Number.isFinite(v) ? v : 0;
}

// `a` está na frente de `b` no progresso (nada atrás, algo na
// frente): `b` é cópia velha de `a`. `cols` permite ignorar
// vitórias/derrotas do online na conta do dono depois do
// zero pedido por ele (ver OWNER_ONLINE_STATS_RESET_MARK):
// cópia com o histórico antigo maior não domina a zerada
// só por causa dele
function progressDominates(
  a: Record<string, unknown>,
  b: Record<string, unknown>,
  cols: readonly string[] = PROGRESS_COLUMNS,
): boolean {
  let ahead = false;
  for (const col of cols) {
    const av = progressNum(a, col);
    const bv = progressNum(b, col);
    if (av < bv) return false;
    if (av > bv) ahead = true;
  }
  return ahead;
}

// Linha antiga (antes da separação Ranqueada Bot x Online):
// points_bot vazio/zero copia os pontos que a conta já tinha,
// pra patente atual valer nos dois modos e ninguém resetar.
// Idem histórico do bot. Valor de verdade nunca é zero:
// pontos têm piso de 1.000.
function normalizeModeProgress(
  row: Record<string, unknown>,
): Record<string, unknown> {
  const out = { ...row };
  if (!(Number(out.points_bot ?? 0) > 0)) {
    out.points_bot = Number(out.points ?? 1000) || 1000;
  }
  if (out.wins_bot === null || out.wins_bot === undefined) {
    out.wins_bot = Number(out.wins ?? 0) || 0;
  }
  if (out.losses_bot === null || out.losses_bot === undefined) {
    out.losses_bot = Number(out.losses ?? 0) || 0;
  }
  return out;
}

// Funde a linha local com a do Neon (as duas em snake_case,
// mesma chave primária = mesma conta/registro, nada vaza pra
// outra conta) e devolve a linha que vale. Regras:
// - progresso: o da cópia que domina; sem dominância (ex.:
//   derrota nova de um lado, vitória nova do outro), o da
//   versão mais recente — empate de relógio fica com o local,
//   nunca com a cópia que acabou de baixar;
// - resto dos campos: os da versão mais recente, menos se ela
//   for a cópia velha do progresso (aí vale a cópia com o
//   progresso mais novo inteira, pra snapshot antigo não
//   reverter senha, foto, país nem ajustes);
// - senha guardada nunca é apagada por cópia sem senha;
// - selo de verificado nunca some na fusão;
// - partida ranqueada resolvida nunca volta a ficar ativa;
// - created_at é o mais antigo, updated_at o mais recente.
export function mergeMirrorRow(
  tableName: string,
  local: Record<string, unknown>,
  remote: Record<string, unknown>,
  // marca do zero das estatísticas online do dono já existe
  // (local ou vinda do Neon nesta baixa): só a linha exata
  // dele funde vitórias/derrotas do online pela cópia do
  // progresso, sem o maior ressuscitar o histórico zerado
  ownerOnlineStatsReset = false,
  // recuperação da conta do dono ativa (2026-12-29, ver
  // OWNER_ACCOUNT_RECOVERY_MARK): só nas linhas dele,
  // pontos dos dois modos e vitórias/derrotas do online
  // seguem a cópia mais recente — os valores restaurados
  // (online 1.000/0V) são menores que os da cópia velha e a
  // dominância de progresso desfaria a recuperação
  ownerAccountRecovery = false,
  // restauração da Ranqueada Contra Bot do dono ativa
  // (2026-12-29 à noite, ver OWNER_BOT_RANK_RESTORE_MARK):
  // só nas linhas dele, points_bot volta pra Platina IV,
  // 2.655 — a cópia velha de 1.000 com relógio na frente
  // não derruba a patente restaurada de novo
  ownerBotRankRestore = false,
): Record<string, unknown> {
  const localAt = progressNum(local, "updated_at");
  const remoteAt = progressNum(remote, "updated_at");
  if (tableName === "ranked_matches") {
    const localDone = local.status !== "active";
    const remoteDone = remote.status !== "active";
    if (localDone && !remoteDone) return { ...local };
    if (remoteDone && !localDone) return { ...remote };
    const base = remoteAt > localAt ? { ...remote } : { ...local };
    if (!localDone && !remoteDone) {
      base.heartbeat_count = Math.max(
        progressNum(local, "heartbeat_count"),
        progressNum(remote, "heartbeat_count"),
      );
    }
    return base;
  }
  if (tableName === "profile_friends") {
    // amizade aceita nunca volta a ser pedido pendente por
    // cópia velha (recusar/remover é exclusão da linha, não
    // volta pra pending)
    if (local.status === "accepted" && remote.status !== "accepted") {
      return { ...local };
    }
    if (remote.status === "accepted" && local.status !== "accepted") {
      return { ...remote };
    }
    return remoteAt > localAt ? { ...remote } : { ...local };
  }
  if (tableName !== "profiles" && tableName !== "players") {
    // profile_saves: versão mais recente; empate fica com o
    // local (baixar a mesma linha não apaga sessão daqui)
    return remoteAt > localAt ? { ...remote } : { ...local };
  }
  local = normalizeModeProgress(local);
  remote = normalizeModeProgress(remote);
  // zero das estatísticas online do dono (2026-12-29): na
  // linha exata dele, vitórias/derrotas do online saem da
  // dominância e do maior — a cópia velha com 8V/1D não
  // domina nem ressuscita o histórico zerado; vale a cópia
  // do progresso (pontos/XP/modo bot) ou a mais recente.
  // Contra Bot (wins_bot/losses_bot) continua só subindo.
  const ownerRow = isOwnerRowName(local.name) || isOwnerRowName(remote.name);
  const ownerStatsReset = ownerOnlineStatsReset && ownerRow;
  const ownerRecovery = ownerAccountRecovery && ownerRow;
  const dominanceCols = ownerStatsReset
    ? PROGRESS_COLUMNS.filter((c) => c !== "wins" && c !== "losses")
    : PROGRESS_COLUMNS;
  const localDominates = progressDominates(local, remote, dominanceCols);
  const remoteDominates = progressDominates(remote, local, dominanceCols);
  const base =
    remoteAt > localAt && (!localDominates || ownerRecovery)
      ? { ...remote }
      : { ...local };
  // Pontos de cada modo fundem pelo SEU modo (2026-12-31,
  // bug da patente que voltava): progresso novo da Contra
  // Bot de um lado e progresso novo do Online do outro não
  // se anulam — cada modo segue a cópia que domina nele
  // (atrás em tudo daquele modo = snapshot velho) ou, sem
  // dominância (derrota nova derruba ponto mas sobe
  // derrota), a cópia mais recente. Antes era um bloco só:
  // bastava um modo estar atrás pra cópia inteira perder e
  // a patente do outro modo voltar junto.
  const modeSource = (cols: readonly string[]) => {
    const usable = ownerStatsReset
      ? cols.filter((c) => c !== "wins" && c !== "losses")
      : cols;
    if (progressDominates(local, remote, usable)) return local;
    if (progressDominates(remote, local, usable)) return remote;
    return remoteAt > localAt ? remote : local;
  };
  const onlineSource = ownerRecovery
    ? remoteAt > localAt
      ? remote
      : local
    : modeSource(["points", "wins", "losses"]);
  const botSource = modeSource(["points_bot", "wins_bot", "losses_bot"]);
  base.points = onlineSource.points ?? 0;
  base.wins = onlineSource.wins ?? 0;
  base.losses = onlineSource.losses ?? 0;
  base.points_bot = botSource.points_bot ?? 0;
  base.wins_bot = botSource.wins_bot ?? 0;
  base.losses_bot = botSource.losses_bot ?? 0;
  base.xp = Math.max(progressNum(local, "xp"), progressNum(remote, "xp"));
  // ajustes/personagem equipado seguem a cópia MAIS RECENTE,
  // mesmo se o progresso dela estiver atrás (b20261231-8):
  // equipar o Bebê Stive mexe em set_character/updated_at,
  // não em pontos/XP — a dominância de progresso da outra
  // cópia não pode desfazer a escolha nem a foto/país/modo
  // do menu. Progresso continua fundindo pelas regras acima.
  const newerRow = remoteAt > localAt ? remote : local;
  for (const col of [
    "name",
    "country",
    "avatar_blob_key",
    "set_weapon",
    "set_red_weapon",
    "set_fps",
    "set_quality",
    "set_show_fps",
    "set_music_on",
    "set_arena",
    "set_character",
    "set_red_character",
    "set_skin",
    "set_difficulty",
    "set_ranked_kind",
    "set_controls_opacity",
  ]) {
    if (col in newerRow) base[col] = newerRow[col] ?? null;
  }
  // restauração do modo bot do dono ativa: points_bot da
  // linha dele tem PISO de Platina IV, 2.655, mesmo se a
  // cópia velha (1.000) tiver relógio na frente — era ela
  // que zerava a patente depois de ele entrar. Piso, nunca
  // teto (2026-12-31): ele jogou, subiu pra Platina V
  // (2.790, print dele) e a restauração ainda ativa forçava
  // 2.655 de volta a cada servidor que reiniciava sem a
  // marca de fim — "sempre volta pro mesmo lugar". Cópia
  // com MAIS partidas contra bot já jogou depois da
  // restauração: vale o total dela como está (vitória acima
  // do piso e derrota abaixo dele contam normalmente).
  // Online, XP e histórico não mudam aqui.
  if (ownerBotRankRestore && ownerRow) {
    const localBotGames =
      progressNum(local, "wins_bot") + progressNum(local, "losses_bot");
    const remoteBotGames =
      progressNum(remote, "wins_bot") + progressNum(remote, "losses_bot");
    base.points_bot =
      localBotGames === remoteBotGames
        ? Math.max(
            OWNER_BOT_RANK_RESTORE_POINTS,
            progressNum(local, "points_bot"),
            progressNum(remote, "points_bot"),
          )
        : progressNum(
            localBotGames > remoteBotGames ? local : remote,
            "points_bot",
          ) || OWNER_BOT_RANK_RESTORE_POINTS;
  }
  // recuperação da conta do dono ativa: o modo bot dela é
  // piso igual (2.655), nunca teto — cópia com total maior
  // do bot é progresso jogado depois da recuperação e não
  // volta atrás pela cópia restaurada com relógio na frente
  if (ownerRecovery && ownerRow) {
    const localGames =
      progressNum(local, "wins_bot") + progressNum(local, "losses_bot");
    const remoteGames =
      progressNum(remote, "wins_bot") + progressNum(remote, "losses_bot");
    if (localGames === remoteGames) {
      base.points_bot = Math.max(
        OWNER_BOT_RANK_RESTORE_POINTS,
        progressNum(local, "points_bot"),
        progressNum(remote, "points_bot"),
        progressNum(base, "points_bot"),
      );
    }
  }
  // XP/vitórias/derrotas só sobem: cópia com pontos mais
  // novos mas XP velho (sync do menu gravando o total antes
  // de o desfecho fechar, outra instância atrasada) nunca
  // reverte o XP já ganho — vale o maior de cada um, dos
  // dois lados. Só os pontos seguem a cópia do progresso
  // (derrota derruba ponto de verdade).
  for (const col of ["xp", "wins", "losses", "wins_bot", "losses_bot"] as const) {
    // estatísticas online do dono zeradas a pedido dele (ou
    // recuperação da conta dele ativa): o maior não vale pra
    // wins/losses da linha dele — fica o valor da cópia do
    // progresso (já gravado acima)
    if (
      (ownerStatsReset || ownerRecovery) &&
      (col === "wins" || col === "losses")
    ) {
      continue;
    }
    base[col] = Math.max(progressNum(local, col), progressNum(remote, col));
  }
  // cópia sem senha nunca apaga a senha guardada (era isso
  // que fazia o Entrar dizer que a conta não tinha senha e
  // obrigava a redefinir em Criar Conta) — vale pra conta
  // (profiles) e pra cópia do hash no registro do ranking
  // (players, b20261231-6). Na recuperação da conta do dono,
  // a senha definida no Entrar dele (cópia mais recente) vale
  // por cima do hash velho que sobrou no Neon — senão a
  // senha que ele acabou de usar pra entrar não entraria na
  // próxima vez
  // hash da cópia mais recente ganha (b20261231-8): senha
  // definida/trocada numa cópia com progresso atrás não pode
  // perder pra dominância de pontos da outra — era o caminho
  // pra senha que ele acabou de usar não entrar depois do
  // reinício. Cópia sem hash nunca apaga o guardado.
  {
    const newer = remoteAt > localAt ? remote : local;
    const older = remoteAt > localAt ? local : remote;
    base.password_hash =
      newer.password_hash ?? older.password_hash ?? null;
  }
  if (tableName === "profiles") {
    base.verified = Math.max(
      progressNum(local, "verified"),
      progressNum(remote, "verified"),
    );
    // ID do jogador é permanente: cópia sem ID nunca apaga o
    // ID atribuído, e divergência (dois servidores atribuíram
    // antes de sincronizar) converge pro menor dos dois
    const playerIds = [local.player_id, remote.player_id]
      .map((v) => Number(v ?? 0))
      .filter((v) => v > 0);
    base.player_id = playerIds.length > 0 ? Math.min(...playerIds) : null;
  }
  const created = [local.created_at, remote.created_at]
    .map((v) => Number(v ?? 0))
    .filter((v) => v > 0);
  if (created.length > 0) base.created_at = Math.min(...created);
  base.updated_at = Math.max(localAt, remoteAt);
  return base;
}

// ---------- baixar do Neon pro banco local ----------

// Coluna vazia (NULL) numa linha antiga do Neon — coluna que
// nasceu depois via ALTER TABLE, por exemplo — ganha o
// padrão do jogo na baixa em vez de derrubar a inserção e,
// com ela, a baixa inteira: uma linha velha não pode deixar
// TODAS as contas "não encontradas" num servidor novo. A
// linha no Neon não é apagada nem rebaixada por isso; a
// subida seguinte grava o padrão fundido de volta.
const PULL_COLUMN_DEFAULTS: Record<string, unknown> = {
  points: 1000,
  points_bot: 1000,
  wins_bot: 0,
  losses_bot: 0,
  xp: 0,
  wins: 0,
  losses: 0,
  verified: 0,
  country: "BR",
  kind: "bot",
  points_before: 1000,
  delta: 0,
  heartbeat_count: 0,
  x: 0.5,
  y: 0.5,
  scale: 1,
};

function pullValue(
  table: DurableTable,
  column: Column,
  raw: unknown,
  now: number,
): unknown {
  if (raw !== null && raw !== undefined) {
    return column.kind === "text" ? String(raw) : Number(raw);
  }
  if (column.name === "status") {
    // status vazio: amizade volta a pedido, partida volta a
    // ativa (a varredura de abandono resolve depois)
    return table.name === "profile_friends" ? "pending" : "active";
  }
  if (
    column.name === "created_at" ||
    column.name === "updated_at" ||
    column.name === "repaired_at"
  ) {
    return now;
  }
  return PULL_COLUMN_DEFAULTS[column.name] ?? null;
}

// linha do Neon sem o mínimo pra existir no banco local
// (conta sem nome, sessão sem perfil, partida sem token):
// ela fica guardada no Neon como está — append-only, nunca
// apagada daqui — e só não entra no local nesta baixa
function pullRowUsable(
  table: DurableTable,
  row: Record<string, unknown>,
): boolean {
  if (table.name === "profiles" || table.name === "players") {
    return typeof row.name === "string" && row.name.trim().length > 0;
  }
  if (table.name === "profile_saves") {
    return typeof row.profile_id === "string" && row.profile_id.length > 0;
  }
  if (table.name === "ranked_matches") {
    return typeof row.token === "string" && row.token.length > 0;
  }
  return true;
}

async function neonPullOnce(ctx: Ctx): Promise<NeonPullResult> {
  try {
    await ensureTables(ctx);
    const selectOf = (table: DurableTable): NeonQuery => ({
      query: `SELECT ${table.columns.map((c) => `"${c.name}"`).join(", ")} FROM "${table.name}"`,
      params: [],
    });
    let results: Record<string, unknown>[][];
    try {
      results = await neonSql(ctx, TABLES.map(selectOf));
    } catch (error) {
      if (error instanceof NeonDisabled) throw error;
      const message = error instanceof Error ? error.message : "";
      // tabela nova ainda ausente/recusada no Neon (ex.:
      // profile_friends/owner_repairs) não pode derrubar a
      // baixa das contas (v224): baixa tabela a tabela, a
      // que recusar entra vazia nesta vez (seen vazio = nada
      // é apagado dela na subida) e a próxima baixa tenta de
      // novo. Conta (profiles/players) recusando é falha de
      // verdade: sobe e a ação responde server_loading.
      // Falha de rede/tempo também sobe direto, sem repetir
      // a espera tabela a tabela.
      if (!/Neon respondeu 4\d\d/.test(message)) throw error;
      results = [];
      for (const table of TABLES) {
        try {
          const [rows] = await neonSql(ctx, [selectOf(table)]);
          results.push(rows ?? []);
        } catch (singleError) {
          if (
            singleError instanceof NeonDisabled ||
            table.name === "profiles" ||
            table.name === "players"
          ) {
            throw singleError;
          }
          console.warn(
            `Neon: tabela ${table.name} não baixou agora, seguindo com as contas.`,
            singleError instanceof Error
              ? singleError.message
              : singleError,
          );
          results.push([]);
        }
      }
    }
    const db = ctx.db<typeof schema>();
    const now = Date.now();
    // marca do zero das estatísticas online do dono: vale a
    // que já tá neste banco OU a que veio do Neon nesta
    // mesma baixa (servidor novo: a marca baixa junto com as
    // contas e a fusão já respeita o zero, sem esperar a
    // próxima ação) — ver OWNER_ONLINE_STATS_RESET_MARK
    const ownerRepairsIdx = TABLES.findIndex(
      (t) => t.name === "owner_repairs",
    );
    const ownerOnlineStatsReset =
      (await ownerOnlineStatsResetMarked(ctx)) ||
      (ownerRepairsIdx >= 0 &&
        (results[ownerRepairsIdx] ?? []).some(
          (r) => r.subject === OWNER_ONLINE_STATS_RESET_MARK,
        ));
    // recuperação da conta do dono ativa: marca local ou a
    // que veio do Neon nesta baixa (servidor novo baixa a
    // marca junto com as contas e a fusão já respeita os
    // valores restaurados) — ver OWNER_ACCOUNT_RECOVERY_MARK
    const remoteMarks = (results[ownerRepairsIdx] ?? []).map((r) => ({
      subject: String(r.subject ?? ""),
      repairedAt: Number(r.repaired_at ?? 0) || 0,
    }));
    const ownerAccountRecovery =
      (await ownerAccountRecoveryMarked(ctx)) ||
      ownerAccountRecoveryActiveFromMarks(remoteMarks, now);
    // restauração do modo bot do dono ativa: marca local ou a
    // que veio do Neon nesta baixa — a fusão já segura os
    // 2.655 da Contra Bot dele (ver OWNER_BOT_RANK_RESTORE_MARK)
    const ownerBotRankRestore =
      (await ownerBotRankRestoreMarked(ctx)) ||
      ownerBotRankRestoreActiveFromMarks(remoteMarks);
    const seen = new Map<string, Set<string>>();
    // linhas de conta (profiles/players) que existiam no
    // Neon mas não entraram no local nesta baixa
    // (b20261231-5): baixa assim NÃO é completa — marcar ela
    // como sucesso fazia o Entrar tratar conta presente no
    // Neon como "usuário não encontrado". Com a contagem, o
    // fim da baixa marca o estado como falhado, o Entrar
    // responde server_loading (ou autocura com prova do
    // aparelho) e a próxima ação baixa de novo
    let accountRowsFailed = 0;
    for (let t = 0; t < TABLES.length; t++) {
      const table = TABLES[t];
      const rows = results[t] ?? [];
      if (!table) continue;
      const present = new Set<string>();
      seen.set(table.name, present);
      const synced =
        syncedVersion.get(table.name) ?? new Map<string, string>();
      syncedVersion.set(table.name, synced);
      // linhas locais atuais, pra só sobrescrever com o que
      // estiver mais novo no Neon. Tabela local nova ausente
      // (amigos/marcas num standalone sem a migração) não
      // derruba a baixa das contas (v224): ela é pulada nesta
      // vez e a autocura do schema local a recria; conta
      // (profiles/players) ilegível é falha de verdade
      let localRows: Record<string, unknown>[];
      try {
        localRows = (await db
          .select()
          .from(table.local as never)) as unknown as Record<
          string,
          unknown
        >[];
      } catch (error) {
        if (table.name === "profiles" || table.name === "players") {
          throw error;
        }
        console.warn(
          `Neon: tabela local ${table.name} ilegível agora, pulando ela nesta baixa.`,
          error instanceof Error ? error.message : error,
        );
        continue;
      }
      const localByKey = new Map(
        localRows.map((row) => [pkKeyOf(table, row), row]),
      );
      for (const row of rows) {
        const key = pkKeyOf(table, row);
        // o que está no Neon é a base sincronizada: se a fusão
        // guardar algo diferente dele (progresso local mais
        // novo que a cópia do Neon), a impressão difere e a
        // subida manda a versão fundida de volta
        synced.set(key, versionOf(table, row));
        if (!pullRowUsable(table, row)) continue;
        const local = localByKey.get(key);
        const remote = snakeRowOf(table, row);
        // FUNDE em vez de sobrescrever (v215): cópia velha do
        // Neon não rebaixa progresso, não apaga senha nem selo
        // e não reativa partida resolvida — ver mergeMirrorRow.
        // Tabela sem updated_at (layout dos botões) continua
        // valendo a cópia do Neon, como antes.
        let merged =
          local && table.versioned
            ? mergeMirrorRow(
                table.name,
                snakeRowOf(table, local),
                remote,
                ownerOnlineStatsReset,
                ownerAccountRecovery,
                ownerBotRankRestore,
              )
            : isProgressTable(table)
              ? normalizeModeProgress(remote)
              : remote;
        if (
          local &&
          versionOf(table, merged) === versionOf(table, snakeRowOf(table, local))
        ) {
          present.add(key);
          continue;
        }
        // v224: esta baixa pode terminar em segundo plano
        // enquanto o Entrar do dono já restaurou/definiu a
        // senha no local (orçamento de tempo da ação de
        // entrada). Antes de gravar, relê a linha local: se
        // ela mudou desde o snapshot, funde de novo com a
        // linha atual — a baixa atrasada nunca apaga a senha
        // recém-definida nem rebaixa a conta restaurada
        if (table.versioned) {
          try {
            const currentRows = (await db
              .select()
              .from(table.local as never)) as unknown as Record<
              string,
              unknown
            >[];
            const current = currentRows.find(
              (r) => pkKeyOf(table, r) === key,
            );
            if (
              current &&
              versionOf(table, snakeRowOf(table, current)) !==
                versionOf(
                  table,
                  local ? snakeRowOf(table, local) : {},
                )
            ) {
              merged = mergeMirrorRow(
                table.name,
                snakeRowOf(table, current),
                remote,
                ownerOnlineStatsReset,
                ownerAccountRecovery,
                ownerBotRankRestore,
              );
              if (
                versionOf(table, merged) ===
                versionOf(table, snakeRowOf(table, current))
              ) {
                present.add(key);
                continue;
              }
            }
          } catch {
            // reler falhou: vale a fusão do snapshot, como antes
          }
        }
        const values: Record<string, unknown> = {};
        for (const column of table.columns) {
          values[camelOf(column.name)] = pullValue(
            table,
            column,
            merged[column.name],
            now,
          );
        }
        try {
          await db
            .insert(table.local as never)
            .values(values as never)
            .onConflictDoUpdate({
              target: table.localPk as never,
              set: values as never,
            });
          present.add(key);
        } catch (error) {
          // uma linha que não entra no local não derruba a
          // baixa das outras contas nem marca a linha como
          // vista pra exclusão: ela continua no Neon e a
          // próxima baixa tenta de novo. Linha de CONTA que
          // falhou conta pra baixa não se dizer completa
          // (b20261231-5, ver accountRowsFailed)
          if (table.name === "profiles" || table.name === "players") {
            accountRowsFailed++;
          }
          console.warn(
            `Neon: linha de ${table.name} não entrou no banco local agora, seguindo com as outras.`,
            error instanceof Error ? error.message : error,
          );
        }
      }
    }
    if (accountRowsFailed > 0) {
      // baixa parcial de contas (b20261231-5): o que entrou
      // fica, mas o estado do espelho continua "falhado" —
      // ausência local de conta não vira "usuário não
      // encontrado", a próxima ação baixa de novo (sem
      // esperar intervalo) e nenhuma exclusão pelo espelho
      // usa este snapshot
      lastPullOutcome = "failed";
      console.warn(
        `Neon: ${accountRowsFailed} linha(s) de conta não entraram no banco local nesta baixa; tentando de novo na próxima ação.`,
      );
      return { status: "failed", seen: new Map() };
    }
    pullEverSucceeded = true;
    lastPullOkAt = Date.now();
    lastPullOutcome = "ok";
    lastSeenKeys = seen;
    // foto é enfeite: falha ao hidratar foto NÃO marca a
    // baixa das contas como falhada (antes marcava, e o
    // estado do espelho ficava mentindo pras ações seguintes)
    try {
      await hydrateAvatars(ctx);
    } catch (error) {
      if (!(error instanceof NeonDisabled)) {
        console.warn(
          "Neon: foto de perfil não baixou agora, contas já estão no local.",
          error instanceof Error ? error.message : error,
        );
      }
    }
    return { status: "ok", seen };
  } catch (error) {
    if (error instanceof NeonDisabled) {
      const status = bridgeExternal ? "misconfigured" : "disabled";
      lastPullOutcome = status;
      if (status === "misconfigured") {
        console.warn(
          "Neon: servidor público sem NEON_DATABASE_URL válida; contas não são criadas nem confirmadas no banco local efêmero.",
        );
      }
      return { status, seen: new Map() };
    }
    lastPullOutcome = "failed";
    lastNeonErrorKind = neonErrorKind(error);
    console.warn(
      "Neon: não consegui baixar as contas agora, seguindo no banco local e tentando de novo na próxima ação.",
      error instanceof Error ? error.message : error,
    );
    return { status: "failed", seen: new Map() };
  }
}

export async function neonPull(ctx: Ctx): Promise<NeonPullResult> {
  if (!neonEnabled()) {
    const status = bridgeExternal ? "misconfigured" : "disabled";
    lastPullOutcome = status;
    return { status, seen: new Map() };
  }
  const now = Date.now();
  // intervalo só depois de baixa que deu certo: servidor
  // novo (banco local vazio) e baixa falhada tentam de novo
  // já nesta ação, nunca rodam no vazio achando que a conta
  // não existe
  if (
    pullEverSucceeded &&
    !lastPushFailed &&
    now - lastPullOkAt < PULL_INTERVAL_MS
  ) {
    return { status: "fresh", seen: lastSeenKeys };
  }
  if (!pullInFlight) {
    pullInFlight = neonPullOnce(ctx).finally(() => {
      pullInFlight = null;
    });
  }
  return pullInFlight;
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

// Tabelas em que apagar a linha é ação de verdade do jogador
// e a exclusão precisa espelhar: sessão do perfil (logout/
// esquecer perfil), layout dos botões refeito, amigo
// removido/pedido recusado e partida ranqueada antiga limpa.
// Conta (profiles), registro do ranking (players) e marca de
// reparo (owner_repairs) NÃO estão aqui de propósito: não
// existe apagar conta no jogo, então linha de conta ausente
// no banco local é servidor novo/baixa atrasada/instância
// velha — nunca ordem de apagar. O Neon é a fonte durável e
// a subida de conta é append-only (só INSERT fundindo): nem
// pull vazio, nem mirror, nem migração, nem reparo, nem
// ID/amigos, nem redeploy apagam uma conta que já existe.
const MIRROR_DELETABLE_TABLES = new Set([
  "profile_saves",
  "profile_control_spots",
  "profile_friends",
  "ranked_matches",
]);

async function neonSqlWithRetry(
  ctx: Ctx,
  queries: NeonQuery[],
): Promise<void> {
  // tentativas extras na hora: progresso que só fica no
  // banco local some se o servidor reiniciar/redeployar
  // antes da próxima ação durável (foi assim que vitória
  // já mostrada na tela voltava atrás ao reentrar). Erro de
  // SQL recusado (4xx, menos 429) não adianta repetir.
  const delays = [400, 1_200];
  let lastError: unknown = null;
  for (let attempt = 0; attempt <= delays.length; attempt++) {
    try {
      await neonSql(ctx, queries);
      return;
    } catch (error) {
      if (error instanceof NeonDisabled) throw error;
      lastError = error;
      const message = error instanceof Error ? error.message : "";
      const sqlRefused =
        /Neon respondeu 4\d\d/.test(message) &&
        !/Neon respondeu 429/.test(message);
      if (sqlRefused || attempt === delays.length) throw error;
      await new Promise((r) => setTimeout(r, delays[attempt]));
    }
  }
  throw lastError;
}

// Resultado da subida pro Neon, entregue pra ação durável:
// ok=false com Neon ligado quer dizer que o progresso desta
// ação ainda NÃO está no banco durável — quem chamou tenta
// de novo em vez de responder "salvo" pro jogador (era esse
// OK mentiroso que fazia a patente voltar quando o servidor
// caía/reiniciava: 503, Platina V virava Platina IV).
export type NeonPushResult = {
  ok: boolean;
  disabled: boolean;
  failedTables: string[];
};

// subida desligada só é sucesso dentro da Muse (banco local
// durável). No servidor público, desligada = variável
// ausente/inválida e NADA está durável: ok=false pra ação de
// conta falhar fechada em vez de responder "salvo" e sumir
// no reinício (b20261231-8)
function disabledPushResult(): NeonPushResult {
  if (!bridgeExternal) {
    return { ok: true, disabled: true, failedTables: [] };
  }
  lastPushFailed = true;
  lastPushFailedTables = ["profiles", "players"];
  lastNeonErrorKind = "misconfigured";
  return {
    ok: false,
    disabled: true,
    failedTables: [...lastPushFailedTables],
  };
}

// confere a linha de conta relida do Neon depois da subida
// (b20261231-8): antes, divergência só deixava a linha
// "suja" pra próxima ação e a ação atual respondia sucesso
// mesmo assim — servidor caindo antes da próxima ação
// (503/reinício) perdia patente, nível e personagem já
// mostrados na tela. Agora divergência nos campos críticos
// é subida FALHADA: ação de conta não confirma sucesso e a
// nova tentativa em segundo plano continua tentando.
// Cópia remota comprovadamente mais nova (outra instância
// gravou depois) ou com mais partidas no modo pode ter
// valor diferente legítimo (derrota derruba ponto, senha/
// personagem trocados lá): isso não é falha.
export function accountReadbackMatches(
  tableName: string,
  local: Record<string, unknown>,
  remote: Record<string, unknown>,
  ownerOnlineStatsReset: boolean,
  ownerAccountRecovery: boolean,
): boolean {
  const localAt = progressNum(local, "updated_at");
  const remoteAt = progressNum(remote, "updated_at");
  const remoteNewer = remoteAt > localAt;
  if (
    String(local.name ?? "").toLowerCase() !==
    String(remote.name ?? "").toLowerCase()
  ) {
    return false;
  }
  if (local.password_hash && remote.password_hash !== local.password_hash) {
    if (!remoteNewer) return false;
  }
  const ownerRow = isOwnerRowName(local.name) || isOwnerRowName(remote.name);
  const onlineGames = (row: Record<string, unknown>) =>
    progressNum(row, "wins") + progressNum(row, "losses");
  const botGames = (row: Record<string, unknown>) =>
    progressNum(row, "wins_bot") + progressNum(row, "losses_bot");
  if (
    progressNum(remote, "points") < progressNum(local, "points") &&
    onlineGames(remote) <= onlineGames(local) &&
    !((ownerOnlineStatsReset || ownerAccountRecovery) && ownerRow && remoteNewer)
  ) {
    return false;
  }
  if (
    progressNum(remote, "points_bot") < progressNum(local, "points_bot") &&
    botGames(remote) <= botGames(local)
  ) {
    return false;
  }
  for (const col of ["xp", "wins", "losses", "wins_bot", "losses_bot"]) {
    if (progressNum(remote, col) >= progressNum(local, col)) continue;
    if (
      (ownerOnlineStatsReset || ownerAccountRecovery) &&
      ownerRow &&
      (col === "wins" || col === "losses") &&
      remoteNewer
    ) {
      continue;
    }
    return false;
  }
  if (tableName === "profiles") {
    if (
      progressNum(local, "verified") > 0 &&
      progressNum(remote, "verified") === 0
    ) {
      return false;
    }
    if (
      progressNum(local, "player_id") > 0 &&
      progressNum(remote, "player_id") === 0
    ) {
      return false;
    }
    if (
      local.set_character &&
      remote.set_character !== local.set_character &&
      !remoteNewer
    ) {
      return false;
    }
    if (
      local.set_ranked_kind &&
      remote.set_ranked_kind !== local.set_ranked_kind &&
      !remoteNewer
    ) {
      return false;
    }
  }
  return true;
}

async function neonPushOnce(
  ctx: Ctx,
  pull?: NeonPullResult,
): Promise<NeonPushResult> {
  if (!neonEnabled()) {
    return disabledPushResult();
  }
  try {
    await ensureTables(ctx);
  } catch (error) {
    if (error instanceof NeonDisabled) {
      return disabledPushResult();
    }
    console.warn(
      "Neon: não consegui preparar as tabelas pra subir as contas agora, tento de novo na próxima ação.",
      error instanceof Error ? error.message : error,
    );
    lastPushFailed = true;
    lastPushFailedTables = TABLES.map((t) => t.name);
    lastNeonErrorKind = neonErrorKind(error);
    return {
      ok: false,
      disabled: false,
      failedTables: [...lastPushFailedTables],
    };
  }
  const db = ctx.db<typeof schema>();
  // exclusão pelo espelho só com snapshot de baixa que
  // completou (nesta ação ou há poucos segundos, com as
  // ações duráveis em fila): o que estava no Neon, estava
  // no local ao fim da baixa e sumiu do local durante a
  // ação foi apagado pelo jogador de verdade. Baixa falhada
  // ou desligada não apaga nada — e conta nunca apaga,
  // com baixa ou sem (MIRROR_DELETABLE_TABLES acima).
  const canDelete =
    pull !== undefined && (pull.status === "ok" || pull.status === "fresh");
  // marca do zero das estatísticas online do dono neste
  // banco: com ela, a subida de wins/losses da linha exata
  // dele segue a cópia mais recente em vez do GREATEST —
  // senão o histórico antigo guardado no Neon (8V/1D) nunca
  // zerava lá e voltava na baixa seguinte
  const ownerOnlineStatsReset = await ownerOnlineStatsResetMarked(ctx);
  // recuperação da conta do dono ativa neste banco: a subida
  // dos valores restaurados (menores que os da cópia velha
  // do Neon) e da senha definida no Entrar dele segue a
  // cópia mais recente só nas linhas dele — ver
  // OWNER_ACCOUNT_RECOVERY_MARK
  const ownerAccountRecovery = await ownerAccountRecoveryMarked(ctx);
  // restauração do modo bot do dono ativa neste banco: a
  // subida dos points_bot dele grava Platina IV, 2.655 no
  // Neon mesmo se a cópia velha de lá (1.000) tiver relógio
  // na frente — ver OWNER_BOT_RANK_RESTORE_MARK
  const ownerBotRankRestore = await ownerBotRankRestoreMarked(ctx);
  const failedTables: string[] = [];
  for (const table of TABLES) {
    try {
      const localRows = (await db
        .select()
        .from(table.local as never)) as unknown as Record<string, unknown>[];
      const synced =
        syncedVersion.get(table.name) ?? new Map<string, string>();
      syncedVersion.set(table.name, synced);
      const localKeys = new Set<string>();
      const changed: Record<string, unknown>[] = [];
      const pushedVersions: { key: string; version: string }[] = [];
      for (const row of localRows) {
        const key = pkKeyOf(table, row);
        localKeys.add(key);
        const version = versionOf(table, row);
        if (synced.get(key) !== version) {
          changed.push(row);
          pushedVersions.push({ key, version });
        }
      }
      // sobe em lotes (INSERT com várias linhas de uma vez),
      // fundindo com o que já está no Neon em vez de
      // sobrescrever cego (v215, mesma regra da baixa em
      // mergeMirrorRow): instância com cópia velha — deploy
      // antigo ainda servindo, servidor que reiniciou com
      // banco velho — não rebaixa no Neon o progresso que
      // outra instância já subiu, não apaga senha nem selo e
      // não reativa partida resolvida.
      const colNames = table.columns.map((c) => `"${c.name}"`).join(", ");
      const existing = (col: string) => `"${table.name}"."${col}"`;
      const incoming = (col: string) => `EXCLUDED."${col}"`;
      // dominância por modo, igual à baixa (mergeMirrorRow):
      // pontos do Online comparam com o Online, pontos da
      // Contra Bot com a Contra Bot — progresso novo de um
      // modo não perde pro snapshot velho do outro
      const dominatesSql = (
        cols: readonly string[],
        ahead: (c: string) => string,
        behind: (c: string) => string,
      ) =>
        `(${cols.map((c) => `COALESCE(${ahead(c)}, 0) >= COALESCE(${behind(c)}, 0)`).join(" AND ")} AND (${cols.map((c) => `COALESCE(${ahead(c)}, 0) > COALESCE(${behind(c)}, 0)`).join(" OR ")}))`;
      const existingDominatesOnline = dominatesSql(
        ["points", "wins", "losses"],
        existing,
        incoming,
      );
      const incomingDominatesOnline = dominatesSql(
        ["points", "wins", "losses"],
        incoming,
        existing,
      );
      const existingDominatesBot = dominatesSql(
        ["points_bot", "wins_bot", "losses_bot"],
        existing,
        incoming,
      );
      const incomingDominatesBot = dominatesSql(
        ["points_bot", "wins_bot", "losses_bot"],
        incoming,
        existing,
      );
      const incomingNewer = `${incoming("updated_at")} >= ${existing("updated_at")}`;
      // linha do dono (nome exato ou cortado dele): na
      // recuperação ativa, ela segue a cópia mais recente
      const ownerRowSql = `lower(COALESCE(${incoming("name")}, '')) IN ('danielserra', 'danielserr', 'danielser', 'danielse')`;
      const updates = table.columns
        .filter((c) => !table.primaryKey.includes(c.name))
        .map((c) => {
          const col = c.name;
          if (!table.versioned) return `"${col}" = ${incoming(col)}`;
          if (col === "created_at") {
            return `"${col}" = LEAST(${existing(col)}, ${incoming(col)})`;
          }
          if (col === "updated_at") {
            return `"${col}" = GREATEST(${existing(col)}, ${incoming(col)})`;
          }
          if (isProgressTable(table)) {
            // XP/vitórias/derrotas dos DOIS modos só sobem
            // (igual mergeMirrorRow): subida com pontos novos
            // e XP/histórico velho não reverte o que já tá
            // gravado no Neon — wins_bot/losses_bot fora do
            // GREATEST fazia o histórico da Contra Bot voltar
            // atrás junto com a patente
            if (
              col === "xp" ||
              col === "wins" ||
              col === "losses" ||
              col === "wins_bot" ||
              col === "losses_bot"
            ) {
              if (col === "wins_bot" || col === "losses_bot") {
                return `"${col}" = GREATEST(COALESCE(${existing(col)}, 0), COALESCE(${incoming(col)}, 0))`;
              }
              // estatísticas online do dono zeradas a pedido
              // dele (marca em owner_repairs): só na linha do
              // nome exato dele, wins/losses seguem a cópia
              // mais recente — o zero sobe pro Neon e o
              // histórico antigo de lá não volta. XP e todas
              // as outras contas continuam no maior.
              if (ownerOnlineStatsReset && col !== "xp") {
                return `"${col}" = CASE WHEN lower(COALESCE(${incoming("name")}, '')) = 'danielserra' AND ${incomingNewer} THEN COALESCE(${incoming(col)}, 0) ELSE GREATEST(COALESCE(${existing(col)}, 0), COALESCE(${incoming(col)}, 0)) END`;
              }
              // recuperação da conta do dono ativa: vitórias/
              // derrotas do online restauradas (0/0) sobem
              // pela cópia mais recente, sem o maior da cópia
              // velha ressuscitar o histórico
              if (ownerAccountRecovery && col !== "xp") {
                return `"${col}" = CASE WHEN ${ownerRowSql} AND ${incomingNewer} THEN COALESCE(${incoming(col)}, 0) WHEN ${ownerRowSql} THEN COALESCE(${existing(col)}, 0) ELSE GREATEST(COALESCE(${existing(col)}, 0), COALESCE(${incoming(col)}, 0)) END`;
              }
              return `"${col}" = GREATEST(COALESCE(${existing(col)}, 0), COALESCE(${incoming(col)}, 0))`;
            }
            if ((PROGRESS_COLUMNS as readonly string[]).includes(col)) {
              // restauração do modo bot do dono ativa: só
              // points_bot, só nas linhas dele, sobe Platina
              // IV, 2.655 — mesma guarda de histórico da
              // baixa (mergeMirrorRow): cópia com mais
              // partidas contra bot já jogou depois da
              // restauração e o total dela vale. As outras
              // colunas (online incluso) seguem a regra de
              // sempre, sem esta exceção.
              const modeExistingDominates =
                col === "points_bot"
                  ? existingDominatesBot
                  : existingDominatesOnline;
              const modeIncomingDominates =
                col === "points_bot"
                  ? incomingDominatesBot
                  : incomingDominatesOnline;
              if (ownerBotRankRestore && col === "points_bot") {
                const existingBotGames = `(COALESCE(${existing("wins_bot")}, 0) + COALESCE(${existing("losses_bot")}, 0))`;
                const incomingBotGames = `(COALESCE(${incoming("wins_bot")}, 0) + COALESCE(${incoming("losses_bot")}, 0))`;
                // PISO de 2.655, nunca teto: total maior já
                // jogado (Platina V, 2.790) sobe como está
                return `"${col}" = CASE WHEN ${ownerRowSql} AND ${existingBotGames} = ${incomingBotGames} THEN GREATEST(${OWNER_BOT_RANK_RESTORE_POINTS}, COALESCE(${existing(col)}, 0), COALESCE(${incoming(col)}, 0)) WHEN ${ownerRowSql} AND ${incomingBotGames} > ${existingBotGames} THEN ${incoming(col)} WHEN ${ownerRowSql} THEN ${existing(col)} WHEN ${modeExistingDominates} THEN ${existing(col)} WHEN ${modeIncomingDominates} THEN ${incoming(col)} WHEN ${incomingNewer} THEN ${incoming(col)} ELSE ${existing(col)} END`;
              }
              // recuperação da conta do dono ativa: pontos do
              // online restaurados (1.000) sobem pela cópia
              // mais recente só nas linhas dele — a cópia
              // velha maior no Neon não bloqueia. O modo bot
              // da recuperação é piso (2.655), igual acima:
              // total maior jogado depois não volta atrás
              if (ownerAccountRecovery) {
                if (col === "points_bot") {
                  const existingBotGames = `(COALESCE(${existing("wins_bot")}, 0) + COALESCE(${existing("losses_bot")}, 0))`;
                  const incomingBotGames = `(COALESCE(${incoming("wins_bot")}, 0) + COALESCE(${incoming("losses_bot")}, 0))`;
                  return `"${col}" = CASE WHEN ${ownerRowSql} AND ${existingBotGames} = ${incomingBotGames} THEN GREATEST(${OWNER_BOT_RANK_RESTORE_POINTS}, COALESCE(${existing(col)}, 0), COALESCE(${incoming(col)}, 0)) WHEN ${ownerRowSql} AND ${incomingBotGames} > ${existingBotGames} THEN ${incoming(col)} WHEN ${ownerRowSql} THEN ${existing(col)} WHEN ${modeExistingDominates} THEN ${existing(col)} WHEN ${modeIncomingDominates} THEN ${incoming(col)} WHEN ${incomingNewer} THEN ${incoming(col)} ELSE ${existing(col)} END`;
                }
                return `"${col}" = CASE WHEN ${ownerRowSql} AND ${incomingNewer} THEN ${incoming(col)} WHEN ${ownerRowSql} THEN ${existing(col)} WHEN ${modeExistingDominates} THEN ${existing(col)} WHEN ${modeIncomingDominates} THEN ${incoming(col)} WHEN ${incomingNewer} THEN ${incoming(col)} ELSE ${existing(col)} END`;
              }
              return `"${col}" = CASE WHEN ${modeExistingDominates} THEN ${existing(col)} WHEN ${modeIncomingDominates} THEN ${incoming(col)} WHEN ${incomingNewer} THEN ${incoming(col)} ELSE ${existing(col)} END`;
            }
            if (col === "player_id") {
              return `"${col}" = CASE WHEN ${existing(col)} IS NULL THEN ${incoming(col)} WHEN ${incoming(col)} IS NULL THEN ${existing(col)} ELSE LEAST(${existing(col)}, ${incoming(col)}) END`;
            }
            if (col === "verified") {
              return `"${col}" = GREATEST(COALESCE(${existing(col)}, 0), COALESCE(${incoming(col)}, 0))`;
            }
            if (col === "password_hash") {
              // senha segue a cópia mais recente (b20261231-8,
              // igual mergeMirrorRow): hash definido/trocado
              // numa cópia com progresso atrás sobe por cima
              // do velho; cópia sem hash nunca apaga o guardado
              return `"${col}" = CASE WHEN ${incomingNewer} THEN COALESCE(${incoming(col)}, ${existing(col)}) ELSE COALESCE(${existing(col)}, ${incoming(col)}) END`;
            }
            // ajustes/personagem equipado/foto/país seguem a
            // cópia mais recente (b20261231-8): dominância de
            // progresso da outra cópia não desfaz o Bebê
            // Stive equipado nem o modo do menu
            return `"${col}" = CASE WHEN ${incomingNewer} THEN ${incoming(col)} ELSE ${existing(col)} END`;
          }
          return `"${col}" = ${incoming(col)}`;
        })
        .join(", ");
      // partida resolvida é terminal e sessão velha não
      // sobrescreve a mais nova: nesses casos o UPDATE nem
      // acontece (a baixa seguinte funde o resto)
      const updateGuard =
        table.name === "ranked_matches"
          ? ` WHERE ${existing("status")} = 'active' AND ${incomingNewer}`
          : table.name === "profile_saves"
            ? ` WHERE ${incomingNewer}`
            : table.name === "profile_friends"
              ? ` WHERE (${existing("status")} = 'pending' AND ${incoming("status")} = 'accepted') OR (${incomingNewer} AND NOT (${existing("status")} = 'accepted' AND ${incoming("status")} = 'pending'))`
              : "";
      const conflict = table.primaryKey.map((c) => `"${c}"`).join(", ");
      const upsertQueries: NeonQuery[] = [];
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
        upsertQueries.push({
          query: `INSERT INTO "${table.name}" (${colNames}) VALUES ${tuples.join(", ")} ON CONFLICT (${conflict}) DO UPDATE SET ${updates}${updateGuard}`,
          params,
        });
      }
      const deleteQueries: NeonQuery[] = [];
      const deletedVersions: { key: string; version: string }[] = [];
      if (canDelete && MIRROR_DELETABLE_TABLES.has(table.name)) {
        const seen = pull.seen.get(table.name) ?? new Set<string>();
        for (const key of seen) {
          if (localKeys.has(key)) continue;
          const parts = key.split("\u0001");
          const where = table.primaryKey
            .map((col, idx) => `"${col}" = $${idx + 1}`)
            .join(" AND ");
          deleteQueries.push({
            query: `DELETE FROM "${table.name}" WHERE ${where}`,
            // chave numérica vai como número (ID de amigo):
            // texto em coluna inteira fazia a subida inteira
            // falhar e levava junto a persistência das contas
            params: table.primaryKey.map((col, idx) => {
              const column = table.columns.find((c) => c.name === col);
              const part = parts[idx] ?? "";
              return column && column.kind !== "text"
                ? Number(part)
                : part;
            }),
          });
          deletedVersions.push({ key, version: "" });
        }
      }
      if (upsertQueries.length === 0 && deleteQueries.length === 0) {
        continue;
      }
      // sobe esta tabela sozinha: falha aqui (amigos, por
      // exemplo) não bloqueia a subida das contas nas outras
      // tabelas, e exclusão só acontece depois que a subida
      // da mesma tabela deu certo
      if (upsertQueries.length > 0) {
        await neonSqlWithRetry(ctx, upsertQueries);
      }
      if (deleteQueries.length > 0) {
        await neonSqlWithRetry(ctx, deleteQueries);
      }
      for (const pushed of deletedVersions) {
        synced.delete(pushed.key);
      }
      if (
        pushedVersions.length > 0 &&
        (table.name === "profiles" || table.name === "players")
      ) {
        // CONFERE a subida relendo as linhas de conta no
        // Neon (2026-12-31): o UPDATE fundido pode ter
        // mantido a cópia de lá (dominância/piso) e marcar a
        // linha local como sincronizada mesmo assim fazia o
        // progresso novo nunca mais subir — servidor caía
        // (503) e a patente voltava pro valor velho do Neon.
        // A base sincronizada passa a ser o que o Neon TEM:
        // se difere do local, a próxima ação sobe de novo e
        // a baixa funde o resto.
        const pk = table.primaryKey[0] ?? "profile_id";
        const keys = pushedVersions.map((p) => p.key);
        const [rows] = await neonSql(ctx, [
          {
            query: `SELECT ${table.columns.map((c) => `"${c.name}"`).join(", ")} FROM "${table.name}" WHERE "${pk}" = ANY($1)`,
            params: [keys],
          },
        ]);
        const byKey = new Map(
          (rows ?? []).map((row) => [pkKeyOf(table, row), row]),
        );
        const changedByKey = new Map(
          changed.map((row) => [pkKeyOf(table, row), row]),
        );
        let readbackMismatch = false;
        for (const pushed of pushedVersions) {
          const remote = byKey.get(pushed.key);
          if (remote) synced.set(pushed.key, versionOf(table, remote));
          else synced.delete(pushed.key);
          const localRow = changedByKey.get(pushed.key);
          if (
            !remote ||
            (localRow &&
              !accountReadbackMatches(
                table.name,
                snakeRowOf(table, localRow),
                remote,
                ownerOnlineStatsReset,
                ownerAccountRecovery,
              ))
          ) {
            readbackMismatch = true;
          }
        }
        if (readbackMismatch) {
          // o Neon não ficou com a conta/progresso/personagem
          // que a tela já mostrou: subida falhada de verdade
          // (b20261231-8), não sucesso com linha suja
          throw new Error(
            `Neon readback divergente em ${table.name}: conta ainda não confirmada no banco durável.`,
          );
        }
      } else {
        for (const pushed of pushedVersions) {
          synced.set(pushed.key, pushed.version);
        }
      }
    } catch (error) {
      if (error instanceof NeonDisabled) {
        return disabledPushResult();
      }
      failedTables.push(table.name);
      lastNeonErrorKind = neonErrorKind(error);
      console.warn(
        `Neon: não consegui subir ${table.name} agora, tento de novo na próxima ação (as outras tabelas seguem).`,
        error instanceof Error ? error.message : error,
      );
    }
  }
  lastPushFailed = failedTables.length > 0;
  lastPushFailedTables = [...failedTables];
  if (!lastPushFailed) {
    lastPushOkAt = Date.now();
    lastNeonErrorKind = null;
  }
  return {
    ok: failedTables.length === 0,
    disabled: false,
    failedTables,
  };
}

// ---------- subida com fila única e nova tentativa ----------
// b20261231-8: subidas nunca rodam ao mesmo tempo (ação que
// passou do orçamento + ação seguinte + tentativa de fundo
// disputavam o syncedVersion) e subida falhada com Neon
// ligado agenda nova tentativa sozinha, com espera crescente,
// mesmo se nenhuma ação nova chegar — progresso confirmado
// na tela não pode depender de o jogador fazer outra ação
// antes de o servidor cair. A tentativa de fundo usa
// snapshot sem exclusões: ausência local nunca apaga linha
// durável por snapshot velho.
let pushChain: Promise<unknown> = Promise.resolve();
let pushRetryTimer: ReturnType<typeof setTimeout> | null = null;
let pushRetryAttempt = 0;
const PUSH_RETRY_DELAYS_MS = [5_000, 15_000, 30_000, 60_000, 120_000];

function schedulePushRetry(ctx: Ctx): void {
  if (pushRetryTimer !== null || pushRetryAttempt >= 12) return;
  const delay =
    PUSH_RETRY_DELAYS_MS[
      Math.min(pushRetryAttempt, PUSH_RETRY_DELAYS_MS.length - 1)
    ] ?? 120_000;
  pushRetryAttempt++;
  pushRetryTimer = setTimeout(() => {
    pushRetryTimer = null;
    void neonPush(ctx, { status: "failed", seen: new Map() }).catch(() => {
      // neonPush já registra a falha e reagenda sozinho
    });
  }, delay);
  const timer = pushRetryTimer as { unref?: () => void };
  timer.unref?.();
}

export async function neonPush(
  ctx: Ctx,
  pull?: NeonPullResult,
): Promise<NeonPushResult> {
  const run = pushChain.then(
    () => neonPushOnce(ctx, pull),
    () => neonPushOnce(ctx, pull),
  );
  pushChain = run.then(
    () => undefined,
    () => undefined,
  );
  const result = await run;
  if (result.ok) {
    pushRetryAttempt = 0;
    if (pushRetryTimer !== null) {
      clearTimeout(pushRetryTimer);
      pushRetryTimer = null;
    }
  } else if (!result.disabled) {
    schedulePushRetry(ctx);
  }
  return result;
}

// ---------- diagnóstico de persistência (b20261231-8) ----------
// Prova escrita+leitura no Neon sem expor segredo: grava um
// nonce numa tabelinha própria e lê de volta. É o que
// distingue, depois do deploy, "variável ausente/errada no
// Render" (misconfigured) de "Neon ligado mas escrita
// falhando" (failed) de "persistência funcionando" (ok) —
// antes não havia como saber sem o jogador perder a conta.
export type NeonPersistenceProbe = {
  status: "disabled" | "misconfigured" | "ok" | "failed";
  external: boolean;
  configured: boolean | null;
  errorKind: string | null;
  remoteProfiles: number | null;
  remotePlayers: number | null;
  owner: {
    pointsBot: number;
    pointsOnline: number;
    xp: number;
    character: string | null;
    verified: boolean;
    playerId: number | null;
    hasPassword: boolean;
  } | null;
};

export async function neonPersistenceProbe(
  ctx: Ctx,
): Promise<NeonPersistenceProbe> {
  const base = {
    external: bridgeExternal,
    configured: bridgeConfigured,
    remoteProfiles: null,
    remotePlayers: null,
    owner: null,
  };
  try {
    const nonce = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    const results = await neonSql(ctx, [
      {
        query: `CREATE TABLE IF NOT EXISTS "persistence_probe" ("id" TEXT PRIMARY KEY, "nonce" TEXT NOT NULL, "updated_at" BIGINT NOT NULL)`,
        params: [],
      },
      {
        query: `INSERT INTO "persistence_probe" ("id", "nonce", "updated_at") VALUES ('probe', $1, $2) ON CONFLICT ("id") DO UPDATE SET "nonce" = EXCLUDED."nonce", "updated_at" = EXCLUDED."updated_at"`,
        params: [nonce, Date.now()],
      },
      {
        query: `SELECT "nonce" FROM "persistence_probe" WHERE "id" = 'probe'`,
        params: [],
      },
    ]);
    const readBack = results[2]?.[0]?.nonce;
    if (readBack !== nonce) {
      return {
        ...base,
        external: bridgeExternal,
        configured: bridgeConfigured,
        status: "failed",
        errorKind: "readback_mismatch",
      };
    }
    await ensureTables(ctx);
    const [profileCount, playerCount, ownerRows] = await neonSql(ctx, [
      { query: `SELECT COUNT(*) AS "n" FROM "profiles"`, params: [] },
      { query: `SELECT COUNT(*) AS "n" FROM "players"`, params: [] },
      {
        query: `SELECT "points", "points_bot", "xp", "set_character", "verified", "player_id", ("password_hash" IS NOT NULL) AS "has_password" FROM "profiles" WHERE lower("name") = 'danielserra' ORDER BY "points_bot" DESC, "xp" DESC LIMIT 1`,
        params: [],
      },
    ]);
    const owner = ownerRows?.[0];
    return {
      status: "ok",
      external: bridgeExternal,
      configured: bridgeConfigured,
      errorKind: null,
      remoteProfiles: Number(profileCount?.[0]?.n ?? 0),
      remotePlayers: Number(playerCount?.[0]?.n ?? 0),
      owner: owner
        ? {
            pointsBot: Number(owner.points_bot ?? 0),
            pointsOnline: Number(owner.points ?? 0),
            xp: Number(owner.xp ?? 0),
            character:
              typeof owner.set_character === "string"
                ? owner.set_character
                : null,
            verified: Number(owner.verified ?? 0) > 0,
            playerId:
              owner.player_id === null || owner.player_id === undefined
                ? null
                : Number(owner.player_id),
            hasPassword:
              owner.has_password === true ||
              owner.has_password === 1 ||
              owner.has_password === "true",
          }
        : null,
    };
  } catch (error) {
    if (error instanceof NeonDisabled) {
      return {
        ...base,
        external: bridgeExternal,
        configured: bridgeConfigured,
        status: bridgeExternal ? "misconfigured" : "disabled",
        errorKind: bridgeExternal ? "misconfigured" : null,
      };
    }
    return {
      ...base,
      external: bridgeExternal,
      configured: bridgeConfigured,
      status: "failed",
      errorKind: neonErrorKind(error),
    };
  }
}

// ---------- foto de perfil no Neon ----------

export async function neonSaveAvatar(
  ctx: Ctx,
  key: string,
  bytes: Uint8Array,
): Promise<boolean> {
  if (!neonEnabled()) return !bridgeExternal;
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
    return true;
  } catch (error) {
    if (error instanceof NeonDisabled) return !bridgeExternal;
    lastNeonErrorKind = neonErrorKind(error);
    console.warn(
      "Neon: não consegui guardar a foto de perfil no banco externo.",
      error instanceof Error ? error.message : error,
    );
    return false;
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
