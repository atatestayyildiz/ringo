// Saf ayrıştırma: webhook entry.messaging -> sade olay listesi. Ağ ve DB yok.

export type AttachmentKind = "image" | "video" | "audio" | "file" | "location" | "other";

export type EventAttachment = { kind: AttachmentKind; url: string | null };

export type MessagingEvent = {
  direction: "in" | "out";
  pageId: string;
  /** Her iki yönde kullanıcının PSID'si. */
  psid: string;
  mid: string;
  text: string | null;
  sentAt: Date | null;
  attachments: EventAttachment[];
  /** Echo'da Send API metadata'sından gelen Ringo mesaj kimliği (UUID ise). */
  ringoMessage: string | null;
};

// Kullanıcı (PSID) ve sayfa kimlikleri gerçekte rakamdır; ileride biçim genişlerse diye harf, _, . ve - de kabul edilir.
const ID = /^[0-9A-Za-z_.-]{1,128}$/;
// Meta mesaj kimlikleri biçimsizdir ("mid.1457764197618:41d1...", "mid.$cAAJ...", uzun "m_..."); yalnız uzunluk sınırlanır.
const MAX_MID = 512;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const obj = (v: unknown): Record<string, unknown> | null =>
  v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
const str = (v: unknown): string | null => (typeof v === "string" || typeof v === "number" ? String(v) : null);

export function attachmentKind(type: unknown): AttachmentKind {
  switch (type) {
    case "image":
    case "video":
    case "audio":
    case "file":
    case "location":
      return type;
    default:
      return "other";
  }
}

/**
 * Bir entry'nin messaging dizisinden gelen (message) ve giden echo (message.is_echo) olaylarını çıkarır.
 * read, delivery, postback vb. ve bozuk kayıtlar yok sayılır.
 */
export function parseMessaging(entry: unknown): { events: MessagingEvent[]; ignored: number; invalid: string[] } {
  const e = obj(entry);
  const list = Array.isArray(e?.messaging) ? (e.messaging as unknown[]) : [];
  const events: MessagingEvent[] = [];
  let ignored = 0;
  /** Mesaj olduğu halde alanları uyumsuz yüzünden atlananlar (içerik değil, yalnız neden). */
  const invalid: string[] = [];
  for (const raw of list) {
    const ev = obj(raw);
    const msg = obj(ev?.message);
    if (!ev || !msg) {
      ignored++;
      continue;
    }
    const mid = str(msg.mid);
    const senderId = str(obj(ev.sender)?.id);
    const recipientId = str(obj(ev.recipient)?.id);
    const bad = !mid || mid.trim() === "" || mid.length > MAX_MID ? "mid" : !senderId || !ID.test(senderId) ? "sender" : !recipientId || !ID.test(recipientId) ? "recipient" : null;
    if (bad || !mid || !senderId || !recipientId) {
      ignored++;
      invalid.push(bad ?? "alan");
      continue;
    }
    const echo = msg.is_echo === true;
    const text = typeof msg.text === "string" && msg.text.trim() !== "" ? msg.text : null;
    const ts = typeof ev.timestamp === "number" && Number.isFinite(ev.timestamp) ? new Date(ev.timestamp) : null;
    const attachments = (Array.isArray(msg.attachments) ? msg.attachments : []).flatMap((a): EventAttachment[] => {
      const att = obj(a);
      if (!att) return [];
      const url = str(obj(att.payload)?.url);
      return [{ kind: attachmentKind(att.type), url }];
    });
    const meta = typeof msg.metadata === "string" ? msg.metadata.trim() : "";
    events.push({
      direction: echo ? "out" : "in",
      // Gelen: gönderen kullanıcı, alıcı sayfa. Echo: gönderen sayfa, alıcı kullanıcı.
      pageId: echo ? senderId : recipientId,
      psid: echo ? recipientId : senderId,
      mid,
      text,
      sentAt: ts && !Number.isNaN(ts.getTime()) ? ts : null,
      attachments,
      ringoMessage: echo && UUID.test(meta) ? meta.toLowerCase() : null,
    });
  }
  return { events, ignored, invalid };
}

/** Meta'nın görsel adresleri yalnız bu alan adlarından indirilir (SSRF koruması). */
export function isAllowedMediaUrl(raw: string | null): raw is string {
  if (!raw) return false;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" || u.username || u.password) return false;
  const h = u.hostname.toLowerCase();
  return ["fbcdn.net", "fbsbx.com", "facebook.com", "cdninstagram.com"].some((d) => h === d || h.endsWith(`.${d}`));
}
