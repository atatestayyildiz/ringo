// Messenger DB fonksiyonları ve tabloları src/lib/database.types.ts'e henüz üretilmedi.
// Tipler yenilenince bu dosya kaldırılıp doğrudan `client.rpc(...)` kullanılabilir.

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

/** Tipli Supabase istemcisini (admin ya da kullanıcı) bu dar yüzeye çevirir. */
export const asMessengerDb = (client: unknown): MessengerDb => client as MessengerDb;
