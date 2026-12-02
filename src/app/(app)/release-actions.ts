"use server";

import { toUserMessage } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";

export type ReadResult = { ok: true } | { ok: false; error: string };

/** "Okudum": kişi bazında kayıt (DB'de idempotent). Ham DB metni kullanıcıya gitmez. */
export async function markReleaseNoteReadAction(noteId: string): Promise<ReadResult> {
  if (!/^[a-z0-9-]{1,40}$/.test(noteId)) return { ok: false, error: "Geçersiz not. Sayfayı yenileyip tekrar deneyin." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("mark_release_note_read", { p_note: noteId });
  if (error) return { ok: false, error: toUserMessage(error) };
  return { ok: true };
}
