// Son N gün (varsayılan 90) Messenger konuşmalarını ve mesajlarını _messenger_ingest ile içe alır.
// Idempotent (mid benzersiz); okunmamış sayacı ve bildirim yok (p_count_unread=false). Tekrar çalıştırmak güvenli.
// Kullanım (Node 24):
//   node --env-file=.env.local --env-file=.env.deploy scripts/messenger-backfill.ts [--days=90] [--dry]
// Ortam: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (hedef veritabanı), META_ACCESS_TOKEN, META_PAGE_ID;
// isteğe bağlı META_GRAPH_VERSION. Hiçbir anahtar ve mesaj metni yazdırılmaz; yalnız sayılar.
import { createClient } from "@supabase/supabase-js";

const DRY = process.argv.includes("--dry");
const daysArg = process.argv.find((a) => a.startsWith("--days="));
const DAYS = daysArg ? Math.max(1, Math.min(365, Number(daysArg.slice(7)) || 90)) : 90;
const BASE = "https://graph.facebook.com";

const sbUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const sbKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const sysToken = process.env.META_ACCESS_TOKEN?.trim();
const version = process.env.META_GRAPH_VERSION?.trim() || "v23.0";
if (!sbUrl || !sbKey || !sysToken) {
  console.error("NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY ve META_ACCESS_TOKEN tanımlı olmalı.");
  process.exit(2);
}
const db = createClient(sbUrl, sbKey, { auth: { persistSession: false, autoRefreshToken: false } });

async function graph<T>(path: string, tok: string, params: Record<string, string> = {}): Promise<T> {
  const qs = Object.keys(params).length ? `?${new URLSearchParams(params)}` : "";
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${BASE}/${version}/${path}${qs}`, { headers: { authorization: `Bearer ${tok}` }, signal: AbortSignal.timeout(20_000) });
    if (res.ok) return (await res.json()) as T;
    const json = (await res.json().catch(() => null)) as { error?: { code?: number } } | null;
    const code = json?.error?.code;
    // İstek sınırı (4, 17, 32, 613) ya da geçici hata: bekleyip tekrar dene
    if (attempt < 4 && (res.status >= 500 || res.status === 429 || [4, 17, 32, 613].includes(code ?? -1))) {
      await new Promise((r) => setTimeout(r, 2000 * 2 ** attempt));
      continue;
    }
    throw new Error(`Graph HTTP ${res.status}${code ? ` kod ${code}` : ""}`);
  }
}

type Paged = { data?: Record<string, unknown>[]; paging?: { cursors?: { after?: string }; next?: string } };
async function* pages(path: string, tok: string, params: Record<string, string>) {
  let after: string | undefined;
  for (let i = 0; i < 200; i++) {
    const p = await graph<Paged>(path, tok, { ...params, ...(after ? { after } : {}) });
    yield p.data ?? [];
    after = p.paging?.next ? p.paging.cursors?.after : undefined;
    if (!after) return;
  }
}

const s = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v) : null);
const o = (v: unknown) => (v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const when = (v: unknown) => {
  const t = s(v);
  const d = t ? new Date(t.replace(/([+-]\d\d)(\d\d)$/, "$1:$2")) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
};

const IMG_HOSTS = ["fbcdn.net", "fbsbx.com", "facebook.com", "cdninstagram.com"];
const EXT: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" };
async function storeImage(tenant: string, thread: string, message: string, pos: number, url: string | null): Promise<string | null> {
  try {
    if (!url) return null;
    const u = new URL(url);
    if (u.protocol !== "https:" || !IMG_HOSTS.some((d) => u.hostname === d || u.hostname.endsWith(`.${d}`))) return null;
    const res = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(15_000) });
    const type = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    if (!res.ok || !EXT[type]) return null;
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.byteLength === 0 || buf.byteLength > 10 * 1024 * 1024) return null;
    const path = `${tenant}/${thread}/${message}-${pos}.${EXT[type]}`;
    const up = await db.storage.from("messenger-media").upload(path, buf, { contentType: type, upsert: true });
    return up.error ? null : path;
  } catch {
    return null;
  }
}

let pageIds: string[] = [];
if (process.env.META_PAGE_ID?.trim()) pageIds = [process.env.META_PAGE_ID.trim()];
else {
  const r = await db.from("meta_connections").select("page_id");
  pageIds = (r.data ?? []).map((x) => String(x.page_id)).filter(Boolean);
}
if (pageIds.length === 0) {
  console.error("Sayfa bulunamadı (META_PAGE_ID ya da meta_connections).");
  process.exit(2);
}

const sinceMs = Date.now() - DAYS * 86_400_000;
const total = { conversations: 0, messages: 0, inserted: 0, duplicate: 0, matched: 0, unknownPage: 0, attachments: 0, failed: 0 };

for (const pageId of pageIds) {
  const pt = (await graph<{ access_token?: string }>(encodeURIComponent(pageId), sysToken, { fields: "access_token" })).access_token;
  if (!pt) throw new Error("Sayfa erişim anahtarı alınamadı");

  for await (const batch of pages(`${encodeURIComponent(pageId)}/conversations`, pt, {
    platform: "messenger",
    fields: "id,updated_time,participants",
    limit: "25",
  })) {
    let reachedOld = false;
    for (const conv of batch) {
      const updated = when(conv.updated_time);
      if (updated && updated.getTime() < sinceMs) {
        reachedOld = true;
        continue;
      }
      const convId = s(conv.id);
      const parts = ((o(conv.participants)?.data as unknown[] | undefined) ?? []).map((p) => ({ id: s(o(p)?.id), name: s(o(p)?.name) }));
      const user = parts.find((p) => p.id && p.id !== pageId);
      if (!convId || !user?.id) continue;
      total.conversations++;

      // Eskiden yeniye işlenir: son_mesaj / last_inbound_at doğru kalır
      const msgs: Record<string, unknown>[] = [];
      for await (const mb of pages(`${encodeURIComponent(convId)}/messages`, pt, {
        fields: "id,message,from,created_time,attachments{mime_type,image_data,file_url}",
        limit: "50",
      })) {
        msgs.push(...mb);
        const last = when(mb[mb.length - 1]?.created_time);
        if (last && last.getTime() < sinceMs) break;
      }
      msgs.reverse();

      for (const m of msgs) {
        const created = when(m.created_time);
        const mid = s(m.id);
        const fromId = s(o(m.from)?.id);
        if (!mid || !fromId || (created && created.getTime() < sinceMs)) continue;
        total.messages++;
        const atts = ((o(m.attachments)?.data as unknown[] | undefined) ?? []).map((a) => {
          const mime = s(o(a)?.mime_type) ?? "";
          const kind = mime.startsWith("image/") ? "image" : mime.startsWith("video/") ? "video" : mime.startsWith("audio/") ? "audio" : "file";
          return { kind, url: kind === "image" ? (s(o(o(a)?.image_data)?.url) ?? s(o(a)?.file_url)) : null };
        });
        if (DRY) continue;
        const res = await db.rpc("_messenger_ingest", {
          p_page_id: pageId,
          p_psid: user.id,
          p_mid: mid,
          p_direction: fromId === pageId ? "out" : "in",
          p_text: typeof m.message === "string" && m.message.trim() !== "" ? m.message : null,
          p_sent_at: (created ?? new Date()).toISOString(),
          p_name: fromId === pageId ? null : user.name,
          p_attachment_kinds: atts.map((a) => a.kind),
          p_ringo_message: null,
          p_count_unread: false,
        });
        if (res.error) {
          total.failed++;
          continue;
        }
        const r = res.data as { result?: string; tenant_id?: string; thread_id?: string; message_id?: string };
        if (r.result === "inserted") total.inserted++;
        else if (r.result === "matched") total.matched++;
        else if (r.result === "unknown_page") total.unknownPage++;
        else total.duplicate++;
        if (!r.tenant_id || !r.thread_id || !r.message_id || r.result === "unknown_page") continue;
        for (const [pos, a] of atts.entries()) {
          const path = a.kind === "image" ? await storeImage(r.tenant_id, r.thread_id, r.message_id, pos, a.url) : null;
          const add = await db.rpc("_messenger_add_attachment", { p_message: r.message_id, p_position: pos, p_kind: a.kind, p_storage_path: path });
          if (add.error) total.failed++;
          else total.attachments++;
        }
      }
    }
    if (reachedOld) break;
  }
}

console.log(`${DRY ? "KURU ÇALIŞMA " : ""}Bitti:`, JSON.stringify(total));
if (total.failed > 0) process.exit(1);
