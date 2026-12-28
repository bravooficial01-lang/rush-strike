import { z } from "zod";
import type { BunSQLiteDatabase } from "drizzle-orm/bun-sqlite";

export { z };

export interface BlobHead {
  key: string;
  size: number;
  contentType?: string;
}

export interface BlobPutOptions {
  contentType?: string;
  public?: boolean;
}

export interface BlobStore {
  getUrl(key: string, options?: { public?: boolean }): Promise<string>;
  head(key: string): Promise<BlobHead | null>;
  put(key: string, data: Uint8Array | ArrayBuffer | string, options?: BlobPutOptions): Promise<void>;
  delete(key: string): Promise<void>;
}

export interface Ctx {
  db<TSchema extends Record<string, unknown> = Record<string, never>>(): BunSQLiteDatabase<TSchema>;
  blobs: BlobStore;
  viewer?: {
    isOwner?: boolean;
    id?: string;
  } | null;
  invalidateQueries(): void;
  agent: {
    spawnTask(prompt: string, options?: { expectsAction?: string }): Promise<unknown>;
  };
}

export interface ActionDefinition<
  TReq extends z.ZodTypeAny = z.ZodTypeAny,
  TRes extends z.ZodTypeAny = z.ZodTypeAny,
> {
  description?: string;
  request: TReq;
  response: TRes;
  handler(ctx: Ctx, args: z.infer<TReq>): Promise<z.infer<TRes>> | z.infer<TRes>;
}

export type ActionsModule = Record<string, ActionDefinition<any, any>>;

export function defineAction<TReq extends z.ZodTypeAny, TRes extends z.ZodTypeAny>(
  def: ActionDefinition<TReq, TRes>,
): ActionDefinition<TReq, TRes> {
  return def;
}
