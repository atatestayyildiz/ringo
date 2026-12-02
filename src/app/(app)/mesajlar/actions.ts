"use server";

import { revalidatePath } from "next/cache";
import { mapAddCustomerError, validateAddForm } from "@/components/mesajlar/customer";
import { toUserMessage } from "@/lib/errors";
import { sendPreparedMessage, type SendResult } from "@/lib/messenger/send";
import { asMessengerDb } from "@/lib/messenger/rpc";
import { messengerGraphFromEnv } from "@/lib/messenger/graph";
import { createClient } from "@/lib/supabase/server";

export async function sendMessage(threadId: string, text: string): Promise<SendResult> {
  const db = asMessengerDb(await createClient());
  return sendPreparedMessage(db, messengerGraphFromEnv(), () => db.rpc("messenger_prepare_send", { p_thread: threadId, p_text: text }));
}

export async function retryMessage(messageId: string): Promise<SendResult> {
  const db = asMessengerDb(await createClient());
  return sendPreparedMessage(db, messengerGraphFromEnv(), () => db.rpc("messenger_retry_send", { p_message: messageId }));
}

export async function markThreadRead(threadId: string): Promise<void> {
  const db = asMessengerDb(await createClient());
  const { error } = await db.rpc("messenger_mark_read", { p_thread: threadId });
  // Okundu işareti kritik değil; arayüze hata taşınmaz.
  if (error) console.error("[messenger] okundu işaretlenemedi:", toUserMessage(error));
}

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^\d{2}:\d{2}$/;

export type AddCustomerResult =
  | { ok: true; customerId: string }
  | { ok: false; error: string; existingCustomerId?: string };

/** Konuşmadaki kişiyi müşteri yapar ve "Dükkana gelecek" aşamasına alır (tek DB işlemi: messenger_add_customer). */
export async function addCustomerFromThread(
  threadId: string,
  v: { fullName: string; phone: string; day: string | null; time: string | null },
): Promise<AddCustomerResult> {
  const formErr = validateAddForm({ fullName: v.fullName ?? "", phone: v.phone ?? "" });
  if (formErr) return { ok: false, error: formErr };
  const day = v.day && DAY_RE.test(v.day) ? v.day : null;
  if (v.day && !day) return { ok: false, error: "Randevu günü geçersiz." };
  const time = day && v.time && TIME_RE.test(v.time) ? v.time : null;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("messenger_add_customer", {
    p_thread: threadId,
    p_full_name: v.fullName.trim(),
    p_phone: v.phone.trim(),
    p_appointment_day: day ?? undefined,
    p_appointment_time: time ?? undefined,
  });
  if (error) {
    const mapped = mapAddCustomerError(error);
    return { ok: false, error: mapped.message, existingCustomerId: mapped.existingCustomerId };
  }
  revalidatePath("/musteriler");
  revalidatePath("/mesajlar");
  return { ok: true, customerId: data.id };
}

export async function linkThreadCustomer(threadId: string, customerId: string): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("messenger_link_customer", { p_thread: threadId, p_customer: customerId });
  if (error) return { ok: false, error: toUserMessage(error) };
  revalidatePath("/mesajlar");
  return { ok: true };
}

export async function unlinkThreadCustomer(threadId: string): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("messenger_unlink_customer", { p_thread: threadId });
  if (error) return { ok: false, error: toUserMessage(error) };
  revalidatePath("/mesajlar");
  return { ok: true };
}

/* ---------- hazır cevaplar (yalnız yönetici; yetki DB'de) ---------- */

export async function saveQuickReply(id: string | null, title: string, body: string): Promise<Result<{ id: string }>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("quick_reply_upsert", { p_id: id as string /* null: yeni kayıt */, p_title: title, p_body: body });
  if (error) return { ok: false, error: toUserMessage(error) };
  revalidatePath("/ayarlar");
  revalidatePath("/mesajlar");
  return { ok: true, id: data.id };
}

export async function deleteQuickReply(id: string): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("quick_reply_delete", { p_id: id });
  if (error) return { ok: false, error: toUserMessage(error) };
  revalidatePath("/ayarlar");
  revalidatePath("/mesajlar");
  return { ok: true };
}

export async function reorderQuickReplies(ids: string[]): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("quick_reply_reorder", { p_ids: ids });
  if (error) return { ok: false, error: toUserMessage(error) };
  revalidatePath("/ayarlar");
  revalidatePath("/mesajlar");
  return { ok: true };
}

/* ---------- kişisel bildirim ---------- */

export async function setMyMessengerPush(enabled: boolean): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_my_messenger_push", { p_enabled: enabled });
  if (error) return { ok: false, error: toUserMessage(error) };
  revalidatePath("/profil");
  return { ok: true };
}
