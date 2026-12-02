/**
 * Mesajlar ekranının saf mantığı (gruplama, gün ayracı, göreli zaman, 24 saat, süzme).
 * Tarayıcıya ve sunucuya bağımlı değildir; testi model.test.ts.
 */
import { dayDiff, dayKey, formatDate, formatDayMonth, TZ } from "@/lib/format";

export type Direction = "in" | "out";
export type MessageSource = "ringo" | "business_suite";
export type MessageStatus = "pending" | "sent" | "failed";

export type Thread = {
  id: string;
  full_name: string | null;
  customer_id: string | null;
  last_inbound_at: string | null;
  last_message_at: string;
  last_snippet: string | null;
  last_direction: Direction | null;
  unread_count: number;
};

export type Attachment = {
  id: string;
  kind: "image" | "video" | "audio" | "file" | "location" | "other";
  /** Imzalı adres; fotoğraf değilse ya da dosya yoksa null. */
  url: string | null;
};

export type Msg = {
  id: string;
  thread_id: string;
  direction: Direction;
  source: MessageSource | null;
  body: string | null;
  sender_member_id: string | null;
  status: MessageStatus;
  error: string | null;
  created_at: string;
  attachments: Attachment[];
};

export type QuickReply = { id: string; title: string; body: string };

export const THREAD_COLUMNS =
  "id, full_name, customer_id, last_inbound_at, last_message_at, last_snippet, last_direction, unread_count";
export const MESSAGE_COLUMNS = "id, thread_id, direction, source, body, sender_member_id, status, error, created_at";

export const PAGE_SIZE = 50;
/** Arka arkaya balonlar bu süreden uzun aralıkla gelirse ayrı grup olur. */
export const GROUP_GAP_MS = 10 * 60_000;
export const REPLY_WINDOW_MS = 24 * 3_600_000;
export const TMP_PREFIX = "tmp:";

export const isTmp = (id: string) => id.startsWith(TMP_PREFIX);

export function threadName(t: Pick<Thread, "full_name">): string {
  return t.full_name?.trim() || "Adsız kişi";
}

/* ---------- zaman ---------- */

/** Gün ayracı: Bugün, Dün, "12 Kasım", farklı yıldaysa "12 Kasım 2025". */
export function dayLabel(iso: string, now: Date | number = new Date()): string {
  const d = dayDiff(iso, now);
  if (d === 0) return "Bugün";
  if (d === -1) return "Dün";
  const sameYear = dayKey(iso).slice(0, 4) === dayKey(now).slice(0, 4);
  return sameYear ? formatDayMonth(iso) : formatDate(iso);
}

/** Liste için kısa zaman: şimdi, 5 dk, 3 sa, Dün, Sal, 12 Kas. */
export function shortTime(iso: string, now: Date | number = new Date()): string {
  const nowMs = typeof now === "number" ? now : now.getTime();
  const diff = nowMs - new Date(iso).getTime();
  if (diff < 60_000) return "şimdi";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} dk`;
  const d = dayDiff(iso, now);
  if (d === 0) return `${Math.floor(diff / 3_600_000)} sa`;
  if (d === -1) return "Dün";
  if (d > -7) {
    return new Date(iso).toLocaleDateString("tr-TR", { weekday: "short", timeZone: TZ });
  }
  const sameYear = dayKey(iso).slice(0, 4) === dayKey(now).slice(0, 4);
  return new Date(iso).toLocaleDateString("tr-TR", {
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
    timeZone: TZ,
  });
}

export type ReplyWindow = { open: boolean; msLeft: number; label: string };

/** 24 saat kuralı: DB ile aynı (last_inbound_at > şimdi - 24 sa ise açık). */
export function replyWindow(lastInboundAt: string | null, now: Date | number = new Date()): ReplyWindow {
  const nowMs = typeof now === "number" ? now : now.getTime();
  if (!lastInboundAt) return { open: false, msLeft: 0, label: "" };
  const left = new Date(lastInboundAt).getTime() + REPLY_WINDOW_MS - nowMs;
  if (left <= 0) return { open: false, msLeft: 0, label: "" };
  const hours = Math.floor(left / 3_600_000);
  const mins = Math.max(1, Math.ceil(left / 60_000));
  const label = hours >= 1 ? `Cevap için ${hours} sa kaldı` : `Cevap için ${mins} dk kaldı`;
  return { open: true, msLeft: left, label };
}

/* ---------- gruplama ---------- */

export type GroupPos = "single" | "first" | "middle" | "last";
export type ChatItem =
  | { type: "day"; key: string; label: string }
  | { type: "msg"; key: string; msg: Msg; pos: GroupPos; showMeta: boolean };

function sameGroup(a: Msg, b: Msg): boolean {
  if (a.direction !== b.direction) return false;
  if (dayKey(a.created_at) !== dayKey(b.created_at)) return false;
  if (new Date(b.created_at).getTime() - new Date(a.created_at).getTime() > GROUP_GAP_MS) return false;
  if (a.direction === "out" && (a.sender_member_id !== b.sender_member_id || a.source !== b.source)) return false;
  return true;
}

/** Saat: "18:47" (İstanbul saati). */
export function clockLabel(iso: string): string {
  return new Date(iso).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit", timeZone: TZ });
}

/** Ayraç: "Bugün 18:47", "Dün 14:42", "9 Kasım 14:42" (Messenger gibi gün + saat). */
export function stampLabel(iso: string, now: Date | number = new Date()): string {
  return `${dayLabel(iso, now)} ${clockLabel(iso)}`;
}

/** Balonun üzerine gelince: "2 Aralık 2026 18:47". */
export function fullStamp(iso: string): string {
  const date = new Date(iso).toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric", timeZone: TZ });
  return `${date} ${clockLabel(iso)}`;
}

/** Aynı gün içinde bu kadar sessizlikten sonra yeni zaman ayracı. */
const STAMP_GAP_MS = 60 * 60 * 1000;

/** Zaman sırasındaki mesajları tarih-saat ayraçlı, gruplanmış öğelere çevirir. */
export function buildChatItems(msgs: Msg[], now: Date | number = new Date()): ChatItem[] {
  const out: ChatItem[] = [];
  for (let i = 0; i < msgs.length; i++) {
    const m = msgs[i];
    const prev = msgs[i - 1];
    const next = msgs[i + 1];
    const newDay = !prev || dayKey(prev.created_at) !== dayKey(m.created_at);
    const longGap = !!prev && new Date(m.created_at).getTime() - new Date(prev.created_at).getTime() > STAMP_GAP_MS;
    if (newDay || longGap) {
      out.push({ type: "day", key: `d:${m.id}`, label: stampLabel(m.created_at, now) });
    }
    const joinPrev = !!prev && sameGroup(prev, m);
    const joinNext = !!next && sameGroup(m, next);
    const pos: GroupPos = joinPrev ? (joinNext ? "middle" : "last") : joinNext ? "first" : "single";
    out.push({ type: "msg", key: m.id, msg: m, pos, showMeta: !joinNext && m.direction === "out" });
  }
  return out;
}

/** Giden balonun altındaki küçük etiket: "Ayşe", "Ayşe · Business Suite", "Business Suite". */
export function metaLabel(m: Pick<Msg, "direction" | "source" | "sender_member_id">, senderName: string | null): string {
  if (m.direction !== "out") return "";
  const parts: string[] = [];
  if (senderName) parts.push(senderName);
  if (m.source === "business_suite") parts.push("Business Suite");
  return parts.join(" · ");
}

/* ---------- mesaj listesi birleştirme ---------- */

function byTime(a: Msg, b: Msg): number {
  const d = new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
  return d !== 0 ? d : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * Gelen satırları (DB ya da canlı olay) mevcut listeye ekler/günceller. Aynı gövdeli iyimser (tmp) giden mesaj,
 * gerçek giden satır gelince listeden düşer (yarış: canlı olay action dönüşünden önce gelebilir).
 * Gelen satırın eki yoksa mevcut ekler korunur.
 */
export function mergeMessages(current: Msg[], incoming: Msg[]): Msg[] {
  const map = new Map(current.map((m) => [m.id, m]));
  for (const inc of incoming) {
    const old = map.get(inc.id);
    if (old && inc.attachments.length === 0 && old.attachments.length > 0) {
      map.set(inc.id, { ...inc, attachments: old.attachments });
      continue;
    }
    if (!old && inc.direction === "out" && !isTmp(inc.id)) {
      const tmp = [...map.values()].find(
        (m) => isTmp(m.id) && m.direction === "out" && (m.body ?? "").trim() === (inc.body ?? "").trim(),
      );
      if (tmp) map.delete(tmp.id);
    }
    map.set(inc.id, inc);
  }
  return [...map.values()].sort(byTime);
}

/* ---------- konuşma listesi ---------- */

export type ThreadFilter = "all" | "unread" | "nocustomer";

export const trLower = (s: string) => s.toLocaleLowerCase("tr");

export function matchesThread(t: Thread, filter: ThreadFilter, search: string): boolean {
  if (filter === "unread" && t.unread_count <= 0) return false;
  if (filter === "nocustomer" && t.customer_id) return false;
  const q = trLower(search.trim());
  if (!q) return true;
  return trLower(threadName(t)).includes(q) || trLower(t.last_snippet ?? "").includes(q);
}

export function sortThreads(list: Thread[]): Thread[] {
  return [...list].sort((a, b) => {
    const d = new Date(b.last_message_at).getTime() - new Date(a.last_message_at).getTime();
    return d !== 0 ? d : a.id < b.id ? -1 : 1;
  });
}

/** Canlı olayla gelen/güncellenen konuşmayı listeye koyar; süzgece uymuyorsa (ve seçili değilse) çıkarır. */
export function upsertThread(
  list: Thread[],
  t: Thread,
  filter: ThreadFilter,
  search: string,
  selectedId: string | null,
): Thread[] {
  const rest = list.filter((x) => x.id !== t.id);
  if (!matchesThread(t, filter, search) && t.id !== selectedId) return rest;
  return sortThreads([...rest, t]);
}

export function totalUnread(list: Pick<Thread, "unread_count">[]): number {
  return list.reduce((n, t) => n + Math.max(0, t.unread_count), 0);
}

/** ilike ve PostgREST or() süzgecini bozan karakterleri temizler. */
export function cleanSearch(s: string): string {
  return s.replace(/[,()\\"%*_:]/g, " ").replace(/\s+/g, " ").trim();
}

export function snippetLine(t: Pick<Thread, "last_snippet" | "last_direction">): string {
  const s = t.last_snippet?.trim() ?? "";
  if (!s) return "";
  return t.last_direction === "out" ? `Sen: ${s}` : s;
}

/* ---------- hazır cevap ---------- */

/**
 * Metin "/" ile başlıyor ve satır sonu/boşluk içermiyorsa seçiciyi açan sorguyu döndürür ("/mer" -> "mer").
 * Aksi halde null.
 */
export function slashQuery(text: string): string | null {
  if (!text.startsWith("/")) return null;
  const rest = text.slice(1);
  return /\s/.test(rest) ? null : rest;
}

export function filterQuickReplies(list: QuickReply[], query: string): QuickReply[] {
  const q = trLower(query.trim());
  if (!q) return list;
  return list.filter((r) => trLower(r.title).includes(q) || trLower(r.body).includes(q));
}

/** Seçilen hazır cevabı yazı kutusuna ekler. Slash ile açıldıysa "/xyz" yerine geçer; düğmeyle açıldıysa sona eklenir. */
export function insertQuickReply(text: string, body: string, viaSlash: boolean): string {
  if (viaSlash || !text.trim()) return body;
  return `${text.replace(/\s+$/, "")}\n${body}`;
}
