import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

export type DbError = { code?: string | null; message?: string | null; hint?: string | null; details?: string | null };
export type DbResult = { data: unknown; error: DbError | null };

/** Yalnız kullanılan yüzey: rpc, tek satır okuma, storage. */
export type MessengerDb = {
  rpc(fn: string, args?: Record<string, unknown>): PromiseLike<DbResult>;
  from(table: string): {
    select(cols: string): {
      eq(col: string, v: string): { eq(col: string, v: string): { maybeSingle(): PromiseLike<DbResult> } };
    };
  };
  storage: {
    from(bucket: string): {
      upload(
        path: string,
        body: ArrayBuffer | Uint8Array,
        opts: { contentType: string; upsert: boolean },
      ): PromiseLike<{ error: { message?: string } | null }>;
    };
  };
};

/**
 * Gerçek (tipli) Supabase istemcisini bu dar yüzeye çevirir. Yüzey yalnız test sahtelerinin uygulayabileceği kadar dardır;
 * rpc adları ve bağımsız değişkenleri Database tiplerine göre sunucu tarafında zaten doğrulanır.
 */
export const asMessengerDb = (client: SupabaseClient<Database>): MessengerDb => client as unknown as MessengerDb;
