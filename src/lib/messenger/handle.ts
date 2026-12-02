import type { SendFn } from "@/lib/push/send";
import type { MessengerGraph } from "./graph";
import { parseMessaging, type MessagingEvent } from "./events";
import { storeImage } from "./media";
import { pushNewMessage } from "./notify";
import type { MessengerDb } from "./rpc";

export type MessengerDeps = {
  /** null: META_ACCESS_TOKEN yok; ad aranmaz, olaylar yine kaydedilir. */
  graph: MessengerGraph | null;
  /** null: VAPID yok, bildirim gönderilmez. */
  sendPush: SendFn | null;
  fetchImpl?: typeof fetch;
};

export type MessagingCounts = { messageIn: number; messageEcho: number; ignored: number; unknownPage: number; failed: number };

type IngestResult = { result?: string; tenant_id?: string; thread_id?: string; message_id?: string; notify?: boolean };

const log = (what: string, e: unknown) => console.error(`[messenger] ${what}:`, e instanceof Error ? e.name : "hata");

/** Yeni konuşmada (ya da adı boş konuşmada) ad Graph'tan alınır; bulunamazsa null (konuşma yine açılır). */
async function resolveName(db: MessengerDb, deps: MessengerDeps, ev: MessagingEvent): Promise<string | null> {
  if (ev.direction !== "in" || !deps.graph) return null;
  try {
    const row = await db.from("messenger_threads").select("full_name").eq("page_id", ev.pageId).eq("psid", ev.psid).maybeSingle();
    if (!row.error && (row.data as { full_name?: string | null } | null)?.full_name) return null;
    return await deps.graph.userName(ev.pageId, ev.psid);
  } catch (e) {
    log("ad alınamadı", e);
    return null;
  }
}

/** Tek olay. Fırlatırsa çağıran 500 döner (Meta yeniden dener; mid idempotent). */
async function handleEvent(db: MessengerDb, deps: MessengerDeps, ev: MessagingEvent, counts: MessagingCounts) {
  const name = await resolveName(db, deps, ev);
  const kinds = ev.attachments.map((a) => a.kind);
  const res = await db.rpc("_messenger_ingest", {
    p_page_id: ev.pageId,
    p_psid: ev.psid,
    p_mid: ev.mid,
    p_direction: ev.direction,
    p_text: ev.text as string,
    p_sent_at: (ev.sentAt ?? new Date()).toISOString(),
    p_name: name as string,
    p_attachment_kinds: kinds,
    p_ringo_message: ev.ringoMessage as string,
    p_count_unread: true,
  });
  if (res.error) throw new Error("ingest");
  const r = (res.data ?? {}) as IngestResult;
  if (r.result === "unknown_page" || !r.tenant_id || !r.thread_id || !r.message_id) {
    counts.unknownPage++;
    return;
  }

  // Duplicate dahil: önceki deneme ekleri yarıda bırakmış olabilir; ek kaydı idempotent.
  for (const [position, a] of ev.attachments.entries()) {
    const path =
      a.kind === "image"
        ? await storeImage(db, { tenantId: r.tenant_id, threadId: r.thread_id, messageId: r.message_id, position, url: a.url }, deps.fetchImpl)
        : null;
    const add = await db.rpc("_messenger_add_attachment", {
      p_message: r.message_id,
      p_position: position,
      p_kind: a.kind,
      p_storage_path: path as string,
    });
    if (add.error) throw new Error("attachment");
  }

  if (r.notify && deps.sendPush) {
    const preview = ev.text ?? (kinds.includes("image") ? "Fotoğraf" : kinds.length > 0 ? "Ek" : null);
    await pushNewMessage(db, deps.sendPush, { tenantId: r.tenant_id, threadId: r.thread_id, name: name ?? (await threadName(db, ev)), text: preview });
  }
}

async function threadName(db: MessengerDb, ev: MessagingEvent): Promise<string | null> {
  try {
    const row = await db.from("messenger_threads").select("full_name").eq("page_id", ev.pageId).eq("psid", ev.psid).maybeSingle();
    return (row.data as { full_name?: string | null } | null)?.full_name ?? null;
  } catch {
    return null;
  }
}

/** entry.messaging olaylarını işler. `failed` > 0 ise çağıran 500 dönmelidir. */
export async function handleMessagingEntry(db: MessengerDb, deps: MessengerDeps, entry: unknown, counts: MessagingCounts): Promise<void> {
  const { events, ignored } = parseMessaging(entry);
  counts.ignored += ignored;
  for (const ev of events) {
    try {
      await handleEvent(db, deps, ev, counts);
      if (ev.direction === "in") counts.messageIn++;
      else counts.messageEcho++;
    } catch (e) {
      counts.failed++;
      log("olay işlenemedi", e);
    }
  }
}

export const emptyCounts = (): MessagingCounts => ({ messageIn: 0, messageEcho: 0, ignored: 0, unknownPage: 0, failed: 0 });
