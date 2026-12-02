// Messenger Graph istemcisi. Sistem kullanıcısı anahtarı (META_ACCESS_TOKEN) yalnız sayfa anahtarını almak için
// kullanılır; Send API ve konuşma okuma sayfa erişim anahtarıyla yapılır. Sayfa anahtarı kısa süreli bellekte tutulur.
import { GraphError, graphVersion } from "@/lib/meta/graph";

const BASE = "https://graph.facebook.com";
const TOKEN_TTL_MS = 30 * 60_000;
const MAX_PAGES = 50;

export class SendError extends GraphError {
  readonly subcode: number | null;
  constructor(status: number, code: number | null, subcode: number | null) {
    super(status, code);
    this.name = "SendError";
    this.subcode = subcode;
  }
}

/** Meta'nın 24 saat penceresi hatası (kod 10, alt kod 2018278). */
export const isWindowClosed = (e: unknown) => e instanceof SendError && e.code === 10 && e.subcode === 2018278;

/** Kullanıcıya gösterilebilir, sızıntısız Türkçe metin. */
export function describeSendError(e: unknown): string {
  if (isWindowClosed(e)) return "Müşterinin son mesajından 24 saat geçti, Facebook kuralı gereği cevap yazılamıyor.";
  if (e instanceof GraphError) {
    if (e.code === 190 || e.status === 401) return "Meta erişim anahtarı geçersiz veya süresi dolmuş. Yöneticinize bildirin.";
    if (e.code === 551) return "Müşteriye şu an mesaj gönderilemiyor.";
    if (e.code === 10 || e.code === 200 || e.status === 403) return "Meta bu sayfa için mesaj göndermeye izin vermedi. Yöneticinize bildirin.";
    if (e.status === 429 || e.code === 4 || e.code === 17 || e.code === 32) return "Meta istek sınırına takıldı. Biraz sonra tekrar deneyin.";
    if (e.status === 0) return "Meta'ya bağlanılamadı. Tekrar deneyin.";
    if (e.status === 400 || e.status === 404) return "Meta mesajı kabul etmedi.";
    return "Meta geçici olarak yanıt vermedi. Tekrar deneyin.";
  }
  return "Mesaj gönderilemedi. Tekrar deneyin.";
}

export type ConversationSummary = { id: string; updatedAt: Date | null; participants: { id: string; name: string | null }[] };

export type HistoryMessage = {
  mid: string;
  fromId: string;
  text: string | null;
  createdAt: Date | null;
  attachments: { kind: "image" | "video" | "audio" | "file" | "location" | "other"; url: string | null }[];
};

export type MessengerGraph = {
  sendText(pageId: string, psid: string, text: string, metadata: string): Promise<{ messageId: string }>;
  /** Kullanıcının adı (konuşma katılımcılarından); bulunamazsa null. */
  userName(pageId: string, psid: string): Promise<string | null>;
  /** En yeni güncellenen konuşma önde; `sinceMs`ten eskiye inince durur. */
  conversations(pageId: string, sinceMs: number): Promise<ConversationSummary[]>;
  /** Bir konuşmanın mesajları (Graph sırası: yeniden eskiye), en çok `max` adet. */
  messages(pageId: string, conversationId: string, max: number): Promise<HistoryMessage[]>;
};

type Fetch = typeof fetch;

const obj = (v: unknown): Record<string, unknown> | null =>
  v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
const str = (v: unknown): string | null => (typeof v === "string" || typeof v === "number" ? String(v) : null);
const date = (v: unknown): Date | null => {
  const s = str(v);
  if (!s) return null;
  // Graph "2026-10-07T10:00:00+0000" biçimini +00:00 olmadan verir
  const d = new Date(s.replace(/([+-]\d\d)(\d\d)$/, "$1:$2"));
  return Number.isNaN(d.getTime()) ? null : d;
};

export function createMessengerGraph(
  systemToken: string,
  fetchImpl: Fetch = fetch,
  version: string = graphVersion(),
  now: () => number = Date.now,
): MessengerGraph {
  const tokens = new Map<string, { token: string; at: number }>();

  async function call<T>(
    path: string,
    o: { method?: "GET" | "POST"; params?: Record<string, string>; json?: unknown; token: string },
  ): Promise<T> {
    const method = o.method ?? "GET";
    const qs = method === "GET" && o.params ? `?${new URLSearchParams(o.params)}` : "";
    let res: Response;
    try {
      res = await fetchImpl(`${BASE}/${version}/${path}${qs}`, {
        method,
        headers: { authorization: `Bearer ${o.token}`, ...(o.json !== undefined ? { "content-type": "application/json" } : {}) },
        body: o.json !== undefined ? JSON.stringify(o.json) : undefined,
        signal: AbortSignal.timeout(10_000),
        cache: "no-store",
      });
    } catch {
      throw new SendError(0, null, null);
    }
    let json: unknown = null;
    try {
      json = await res.json();
    } catch {
      /* gövde yok */
    }
    if (!res.ok) {
      const err = obj(obj(json)?.error);
      const code = err?.code;
      const sub = err?.error_subcode;
      throw new SendError(res.status, typeof code === "number" ? code : null, typeof sub === "number" ? sub : null);
    }
    return json as T;
  }

  async function pageToken(pageId: string, fresh = false): Promise<string> {
    const hit = tokens.get(pageId);
    if (!fresh && hit && now() - hit.at < TOKEN_TTL_MS) return hit.token;
    const r = await call<{ access_token?: string }>(encodeURIComponent(pageId), { params: { fields: "access_token" }, token: systemToken });
    if (!r.access_token) throw new SendError(403, null, null);
    tokens.set(pageId, { token: r.access_token, at: now() });
    return r.access_token;
  }

  /** Sayfa anahtarıyla çağırır; anahtar geçersizse (190) bir kez yenileyip tekrar dener. */
  async function withPage<T>(pageId: string, fn: (token: string) => Promise<T>): Promise<T> {
    try {
      return await fn(await pageToken(pageId));
    } catch (e) {
      if (e instanceof GraphError && e.code === 190) {
        tokens.delete(pageId);
        return fn(await pageToken(pageId, true));
      }
      throw e;
    }
  }

  async function paged(pageId: string, path: string, params: Record<string, string>, stop: (row: Record<string, unknown>) => boolean): Promise<Record<string, unknown>[]> {
    const out: Record<string, unknown>[] = [];
    let after: string | undefined;
    for (let i = 0; i < MAX_PAGES; i++) {
      const page = await withPage(pageId, (token) =>
        call<{ data?: unknown[]; paging?: { cursors?: { after?: string }; next?: string } }>(path, {
          params: { ...params, ...(after ? { after } : {}) },
          token,
        }),
      );
      let done = false;
      for (const raw of page.data ?? []) {
        const row = obj(raw);
        if (!row) continue;
        if (stop(row)) {
          done = true;
          break;
        }
        out.push(row);
      }
      // paging.next kullanılmaz (anahtar taşıyabilir); yalnız imleç.
      after = page.paging?.next ? page.paging.cursors?.after : undefined;
      if (done || !after) break;
    }
    return out;
  }

  const participantsOf = (row: Record<string, unknown>) =>
    (Array.isArray(obj(row.participants)?.data) ? (obj(row.participants)!.data as unknown[]) : []).flatMap((p) => {
      const o = obj(p);
      const id = str(o?.id);
      return id ? [{ id, name: str(o?.name) }] : [];
    });

  return {
    sendText: async (pageId, psid, text, metadata) => {
      const r = await withPage(pageId, (token) =>
        call<{ message_id?: string }>(`${encodeURIComponent(pageId)}/messages`, {
          method: "POST",
          token,
          json: { recipient: { id: psid }, messaging_type: "RESPONSE", message: { text, metadata } },
        }),
      );
      if (!r.message_id) throw new SendError(502, null, null);
      return { messageId: r.message_id };
    },

    userName: async (pageId, psid) => {
      const r = await withPage(pageId, (token) =>
        call<{ data?: unknown[] }>(`${encodeURIComponent(pageId)}/conversations`, {
          params: { platform: "messenger", user_id: psid, fields: "participants", limit: "1" },
          token,
        }),
      );
      const row = obj(r.data?.[0]);
      if (!row) return null;
      const list = participantsOf(row);
      return (list.find((p) => p.id === psid) ?? list.find((p) => p.id !== pageId))?.name ?? null;
    },

    conversations: async (pageId, sinceMs) => {
      const rows = await paged(
        pageId,
        `${encodeURIComponent(pageId)}/conversations`,
        { platform: "messenger", fields: "id,updated_time,participants", limit: "50" },
        (row) => {
          const d = date(row.updated_time);
          return d !== null && d.getTime() < sinceMs;
        },
      );
      return rows.flatMap((r) => {
        const id = str(r.id);
        return id ? [{ id, updatedAt: date(r.updated_time), participants: participantsOf(r) }] : [];
      });
    },

    messages: async (pageId, conversationId, max) => {
      const rows = await paged(
        pageId,
        `${encodeURIComponent(conversationId)}/messages`,
        { fields: "id,message,from,created_time,attachments{mime_type,image_data,file_url}", limit: "50" },
        () => false,
      );
      const out: HistoryMessage[] = [];
      for (const r of rows.slice(0, max)) {
        const mid = str(r.id);
        const fromId = str(obj(r.from)?.id);
        if (!mid || !fromId) continue;
        const attData = Array.isArray(obj(r.attachments)?.data) ? (obj(r.attachments)!.data as unknown[]) : [];
        out.push({
          mid,
          fromId,
          text: typeof r.message === "string" && r.message.trim() !== "" ? r.message : null,
          createdAt: date(r.created_time),
          attachments: attData.flatMap((a) => {
            const o = obj(a);
            if (!o) return [];
            const mime = str(o.mime_type) ?? "";
            const url = str(obj(o.image_data)?.url) ?? str(o.file_url);
            const kind = mime.startsWith("image/")
              ? "image"
              : mime.startsWith("video/")
                ? "video"
                : mime.startsWith("audio/")
                  ? "audio"
                  : "file";
            return [{ kind, url: kind === "image" ? url : null }];
          }),
        });
      }
      return out;
    },
  };
}

/** META_ACCESS_TOKEN yoksa null. */
export function messengerGraphFromEnv(): MessengerGraph | null {
  const t = process.env.META_ACCESS_TOKEN?.trim();
  return t ? createMessengerGraph(t) : null;
}
