import { isAllowedMediaUrl } from "./events";
import type { MessengerDb } from "./rpc";

export const MEDIA_BUCKET = "messenger-media";
const MAX_BYTES = 10 * 1024 * 1024;
const TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" };

/**
 * Meta'daki (süreli) görseli indirip özel bucket'a yükler. Yol: <tenant>/<thread>/<mesaj>-<sıra>.<uzantı>.
 * Başarısızlıkta null (ek yalnız tür olarak kaydedilir); hata metni dışarı verilmez.
 */
export async function storeImage(
  db: MessengerDb,
  p: { tenantId: string; threadId: string; messageId: string; position: number; url: string | null; timeoutMs?: number },
  fetchImpl: typeof fetch = fetch,
): Promise<string | null> {
  if (!isAllowedMediaUrl(p.url)) return null;
  try {
    const res = await fetchImpl(p.url, { redirect: "error", signal: AbortSignal.timeout(p.timeoutMs ?? 10_000), cache: "no-store" });
    if (!res.ok) return null;
    const type = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    const ext = TYPES[type];
    if (!ext) return null;
    const declared = Number(res.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > MAX_BYTES) return null;
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.byteLength === 0 || buf.byteLength > MAX_BYTES) return null;
    const path = `${p.tenantId}/${p.threadId}/${p.messageId}-${p.position}.${ext}`;
    const up = await db.storage.from(MEDIA_BUCKET).upload(path, buf, { contentType: type, upsert: true });
    return up.error ? null : path;
  } catch {
    return null;
  }
}
