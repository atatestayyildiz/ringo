"use server";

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
