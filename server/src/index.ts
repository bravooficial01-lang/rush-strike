import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, extname, join, normalize, resolve } from "node:path";
import type { BlobHead, BlobPutOptions, BlobStore, Ctx } from "@hatch/space-sdk";
import { Actions } from "./actions";
import { runNeonHttpSql, validNeonConnectionString } from "./neon-http";
import * as schema from "./schema";

const ROOT_DIR = resolve(import.meta.dir, "../..");
const DRIZZLE_DIR = join(ROOT_DIR, "drizzle");
const CLIENT_DIST_DIR = join(ROOT_DIR, "client", "dist");
const ASSETS_DIR = join(ROOT_DIR, "client", "src", "assets");
const DATA_DIR = resolve(process.env.DATA_DIR ?? join(ROOT_DIR, "data"));
const DB_PATH = resolve(process.env.DATABASE_PATH ?? join(DATA_DIR, "rush-strike.sqlite"));
const BLOBS_DIR = join(DATA_DIR, "blobs");
const PORT = Number(process.env.PORT ?? 3000);
const HOST = process.env.HOST ?? "0.0.0.0";

mkdirSync(DATA_DIR, { recursive: true });
mkdirSync(BLOBS_DIR, { recursive: true });

// ---- SQLite + Migrations ----
const sqlite = new Database(DB_PATH, { create: true });
sqlite.exec("PRAGMA journal_mode = WAL;");
sqlite.exec("PRAGMA busy_timeout = 5000;");
sqlite.exec("PRAGMA foreign_keys = OFF;");

function runMigrations(): void {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS _local_migrations (
      tag TEXT PRIMARY KEY,
      applied_at INTEGER NOT NULL
    );
  `);

  const journalPath = join(DRIZZLE_DIR, "meta", "_journal.json");
  const journal = JSON.parse(readFileSync(journalPath, "utf8")) as {
    entries: Array<{ idx: number; tag: string }>;
  };

  const applied = new Set(
    (sqlite.query("SELECT tag FROM _local_migrations").all() as Array<{ tag: string }>).map(
      (r) => r.tag,
    ),
  );

  const insertMigration = sqlite.prepare(
    "INSERT INTO _local_migrations (tag, applied_at) VALUES (?, ?)",
  );

  let appliedCount = 0;
  for (const entry of journal.entries) {
    if (applied.has(entry.tag)) continue;
    const sqlPath = join(DRIZZLE_DIR, `${entry.tag}.sql`);
    const sql = readFileSync(sqlPath, "utf8");
    sqlite.transaction(() => {
      sqlite.exec(sql);
      insertMigration.run(entry.tag, Date.now());
    })();
    appliedCount += 1;
  }

  if (appliedCount > 0) {
    console.log(`[db] Applied ${appliedCount} migration(s) to ${DB_PATH}`);
  } else {
    console.log(`[db] Database ready (${DB_PATH})`);
  }
}

runMigrations();

const orm = drizzle(sqlite, { schema });

// ---- Local Blob Store ----
function safeBlobPath(key: string): string {
  const cleaned = normalize(key).replace(/^(\.\.(\/|\\|$))+/, "").replace(/^\/+/, "");
  const full = resolve(BLOBS_DIR, cleaned);
  if (!full.startsWith(BLOBS_DIR + "/")) {
    throw new Error("Invalid blob key");
  }
  return full;
}

function encodeBlobUrl(key: string): string {
  return "/blobs/" + key.split("/").map(encodeURIComponent).join("/");
}

const MIME_BY_EXT: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".webp": "image/webp",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ico": "image/x-icon",
};

function guessMime(path: string): string {
  return MIME_BY_EXT[extname(path).toLowerCase()] ?? "application/octet-stream";
}

function createBlobStore(): BlobStore {
  return {
    async getUrl(key: string): Promise<string> {
      const full = safeBlobPath(key);
      if (!existsSync(full)) {
        throw new Error(`Blob not found: ${key}`);
      }
      return encodeBlobUrl(key);
    },
    async head(key: string): Promise<BlobHead | null> {
      const full = safeBlobPath(key);
      if (!existsSync(full)) return null;
      const st = statSync(full);
      let contentType = guessMime(full);
      const metaPath = `${full}.meta.json`;
      if (existsSync(metaPath)) {
        try {
          const meta = JSON.parse(readFileSync(metaPath, "utf8")) as { contentType?: string };
          if (meta.contentType) contentType = meta.contentType;
        } catch {
          // ignore invalid metadata
        }
      }
      return { key, size: st.size, contentType };
    },
    async put(
      key: string,
      data: Uint8Array | ArrayBuffer | string,
      options?: BlobPutOptions,
    ): Promise<void> {
      const full = safeBlobPath(key);
      mkdirSync(dirname(full), { recursive: true });
      const bytes =
        typeof data === "string"
          ? new TextEncoder().encode(data)
          : data instanceof ArrayBuffer
            ? new Uint8Array(data)
            : data;
      writeFileSync(full, bytes);
      const contentType = options?.contentType ?? guessMime(full);
      writeFileSync(`${full}.meta.json`, JSON.stringify({ contentType }), "utf8");
    },
    async delete(key: string): Promise<void> {
      const full = safeBlobPath(key);
      if (existsSync(full)) rmSync(full, { force: true });
      const metaPath = `${full}.meta.json`;
      if (existsSync(metaPath)) rmSync(metaPath, { force: true });
    },
  };
}

const blobStore = createBlobStore();

function seedMusicFromAssets(): void {
  const tracks: Array<{ key: string; file: string }> = [
    { key: "music/menu-music.mp3", file: "menu-music.mp3" },
    { key: "music/match-music.mp3", file: "match-music.mp3" },
  ];
  for (const track of tracks) {
    const src = join(ASSETS_DIR, track.file);
    if (!existsSync(src)) continue;
    const dst = safeBlobPath(track.key);
    const srcSize = statSync(src).size;
    if (!existsSync(dst) || statSync(dst).size !== srcSize) {
      mkdirSync(dirname(dst), { recursive: true });
      copyFileSync(src, dst);
      writeFileSync(`${dst}.meta.json`, JSON.stringify({ contentType: "audio/mpeg" }), "utf8");
      console.log(`[blobs] Seeded ${track.key} (${srcSize} bytes)`);
    }
  }
}

seedMusicFromAssets();

// ---- RPC Context ----
function createCtx(): Ctx {
  return {
    db: (<TSchema extends Record<string, unknown>>() =>
      orm as unknown as import("drizzle-orm/bun-sqlite").BunSQLiteDatabase<TSchema>),
    blobs: blobStore,
    // Ponte com o banco externo (Neon/Postgres) das contas,
    // fora da Muse: as ações duráveis chamam
    // ctx.executePrivileged(neonSqlContract, { queries })
    // (server/src/neon.ts) e aqui, do lado do servidor, a
    // variável NEON_DATABASE_URL é lida do ambiente (painel
    // do Render/Fly.io — a chave nunca vai no código nem no
    // chat) e as consultas rodam pela API HTTP do Neon
    // (server/src/neon-http.ts, a mesma que a ponte de
    // server/src/privileged.ts usa dentro da Muse). Este
    // servidor é o público (external: true): sem a variável
    // válida ele responde external/configured pra ação
    // falhar fechada (misconfigured, b20261231-8) em vez de
    // criar conta efêmera no banco local do Render, que
    // some no próximo reinício/deploy.
    async executePrivileged(contract, args) {
      if (contract?.name !== "neonSql") {
        throw new Error(
          `ctx.executePrivileged(${contract?.name ?? "?"}) não existe neste servidor`,
        );
      }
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
        } as never;
      }
      const { queries } = args as {
        queries: Parameters<typeof runNeonHttpSql>[1];
      };
      const result = await runNeonHttpSql(connectionString, queries);
      return { ...result, external: true, configured: true } as never;
    },
    viewer: {
      isOwner: process.env.RUSH_STRIKE_OWNER === "1",
    },
    invalidateQueries() {
      // Standalone server does not push server-side cache invalidations;
      // client queries refresh naturally via RPC responses and polling.
    },
    agent: {
      async spawnTask() {
        // Music tracks are seeded directly from client/src/assets on startup.
        seedMusicFromAssets();
        return { ok: true };
      },
    },
  };
}

// ---- HTTP Helpers ----
function serveFileWithRanges(req: Request, filePath: string, contentType: string, cacheControl: string): Response {
  const st = statSync(filePath);
  const total = st.size;
  const rangeHeader = req.headers.get("range");

  if (rangeHeader && rangeHeader.startsWith("bytes=")) {
    const [startRaw, endRaw] = rangeHeader.slice(6).split("-");
    const start = startRaw ? Number(startRaw) : 0;
    const end = endRaw ? Math.min(Number(endRaw), total - 1) : total - 1;
    if (
      Number.isInteger(start) &&
      Number.isInteger(end) &&
      start >= 0 &&
      end >= start &&
      start < total
    ) {
      const file = Bun.file(filePath).slice(start, end + 1);
      return new Response(file, {
        status: 206,
        headers: {
          "Content-Type": contentType,
          "Content-Length": String(end - start + 1),
          "Content-Range": `bytes ${start}-${end}/${total}`,
          "Accept-Ranges": "bytes",
          "Cache-Control": cacheControl,
        },
      });
    }
  }

  return new Response(Bun.file(filePath), {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Length": String(total),
      "Accept-Ranges": "bytes",
      "Cache-Control": cacheControl,
    },
  });
}

async function handleAction(req: Request): Promise<Response> {
  let body: { action?: unknown; args?: unknown };
  try {
    body = (await req.json()) as { action?: unknown; args?: unknown };
  } catch {
    return Response.json({ error: "Corpo JSON inválido." }, { status: 400 });
  }

  const actionName = typeof body?.action === "string" ? body.action : "";
  const actionMap = Actions as Record<string, (typeof Actions)[keyof typeof Actions]>;
  const def = Object.prototype.hasOwnProperty.call(actionMap, actionName)
    ? actionMap[actionName]
    : undefined;

  if (!def) {
    return Response.json({ error: `Ação desconhecida: ${actionName}` }, { status: 404 });
  }

  const parsed = def.request.safeParse(body.args ?? {});
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => ({
      path: issue.path.map((p) => (typeof p === "symbol" ? String(p) : p)),
      message: issue.message,
    }));
    const firstMsg = issues[0]?.message ?? "Dados inválidos.";
    return Response.json({ error: firstMsg, issues }, { status: 400 });
  }

  try {
    const result = await def.handler(createCtx(), parsed.data as never);
    return Response.json(result, { status: 200 });
  } catch (err) {
    console.error(`[action:${actionName}] error:`, err);
    return Response.json(
      { error: "Erro interno no servidor do jogo." },
      { status: 500 },
    );
  }
}

const server = Bun.serve({
  hostname: HOST,
  port: PORT,
  async fetch(req) {
    const url = new URL(req.url);
    const pathname = url.pathname;

    if (pathname === "/health" && req.method === "GET") {
      // marcador de build: prova qual código tá no ar no link
      // público (comparar com o rodapé da entrada do jogo e
      // com BUILD_MARKER em actions.ts/App.tsx). A versão
      // mostrada no jogo continua v1.0.
      return Response.json({ ok: true, game: "Rush Strike", build: "b20270101-18" });
    }

    if (pathname === "/actions" && req.method === "POST") {
      return handleAction(req);
    }

    if (pathname.startsWith("/blobs/") && (req.method === "GET" || req.method === "HEAD")) {
      const rawKey = pathname.slice("/blobs/".length);
      let decodedKey: string;
      try {
        decodedKey = rawKey.split("/").map(decodeURIComponent).join("/");
      } catch {
        return new Response("Bad Request", { status: 400 });
      }
      if (decodedKey.endsWith(".meta.json")) {
        return new Response("Not Found", { status: 404 });
      }
      try {
        const full = safeBlobPath(decodedKey);
        if (!existsSync(full) || statSync(full).isDirectory()) {
          return new Response("Not Found", { status: 404 });
        }
        let contentType = guessMime(full);
        const metaPath = `${full}.meta.json`;
        if (existsSync(metaPath)) {
          try {
            const meta = JSON.parse(readFileSync(metaPath, "utf8")) as { contentType?: string };
            if (meta.contentType) contentType = meta.contentType;
          } catch {
            // fallback to guessed mime
          }
        }
        const cacheControl = decodedKey.startsWith("music/")
          ? "public, max-age=86400"
          : "public, max-age=3600";
        return serveFileWithRanges(req, full, contentType, cacheControl);
      } catch {
        return new Response("Forbidden", { status: 403 });
      }
    }

    // Serve built client static files
    if (req.method === "GET" || req.method === "HEAD") {
      const rel = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
      const candidate = resolve(CLIENT_DIST_DIR, rel);
      if (
        candidate.startsWith(CLIENT_DIST_DIR + "/") &&
        existsSync(candidate) &&
        !statSync(candidate).isDirectory()
      ) {
        const cacheControl = rel === "index.html" ? "no-cache" : "public, max-age=31536000, immutable";
        return serveFileWithRanges(req, candidate, guessMime(candidate), cacheControl);
      }

      // SPA fallback for extensionless paths
      const indexHtml = join(CLIENT_DIST_DIR, "index.html");
      if (!extname(rel) && existsSync(indexHtml)) {
        return serveFileWithRanges(req, indexHtml, "text/html; charset=utf-8", "no-cache");
      }
    }

    return new Response("Not Found", { status: 404 });
  },
});

console.log(`[server] Rush Strike running on http://${server.hostname}:${server.port}`);

