import { toUserMessage } from "@/lib/errors";
import { describeSendError, type MessengerGraph } from "./graph";
import type { DbResult, MessengerDb } from "./rpc";

export type SendResult = { ok: true; messageId: string } | { ok: false; error: string; messageId?: string };
// messageId: gönderim hazırlığından sonra başarısız olduysa DB satırının kimliği (Tekrar dene aynı satırı yeniden dener).

export const WINDOW_CLOSED_TEXT = "Müşterinin son mesajından 24 saat geçti, Facebook kuralı gereği cevap yazılamıyor.";
const NOT_CONFIGURED = "Messenger bağlantısı yapılandırılmadı. Yöneticinize bildirin.";

type Prepared = { message_id?: string; page_id?: string; psid?: string; text?: string };

/**
 * prepare/retry (kullanıcı oturumu) -> Send API (metadata = message_id) -> complete_send (aynı oturum).
 * `db` kullanıcı oturumlu istemcidir; service role bu yola girmez.
 */
export async function sendPreparedMessage(db: MessengerDb, graph: MessengerGraph | null, prepare: () => PromiseLike<DbResult>): Promise<SendResult> {
  const prep = await prepare();
  if (prep.error) {
    if (prep.error.hint === "messenger_window_closed") return { ok: false, error: WINDOW_CLOSED_TEXT };
    return { ok: false, error: toUserMessage(prep.error) };
  }
  const p = (prep.data ?? {}) as Prepared;
  if (!p.message_id || !p.page_id || !p.psid || !p.text) return { ok: false, error: toUserMessage(null) };
  const messageId = p.message_id;

  const complete = async (ok: boolean, mid: string | null, error: string | null) => {
    const r = await db.rpc("messenger_complete_send", { p_message: messageId, p_mid: mid as string, p_ok: ok, p_error: error as string });
    if (r.error) console.error("[messenger] gönderim sonucu yazılamadı:", r.error.code ?? "");
    return r;
  };

  if (!graph) {
    await complete(false, null, NOT_CONFIGURED);
    return { ok: false, error: NOT_CONFIGURED, messageId };
  }
  try {
    const sent = await graph.sendText(p.page_id, p.psid, p.text, messageId);
    // Sonuç yazılamazsa mesaj yine de gitmiştir; echo metadata ile satırı kapatır.
    await complete(true, sent.messageId, null);
    return { ok: true, messageId };
  } catch (e) {
    const text = describeSendError(e);
    console.error("[messenger] gönderilemedi:", e instanceof Error ? e.message : "hata");
    await complete(false, null, text);
    return { ok: false, error: text, messageId };
  }
}
