"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/components/ayarlar/shared";
import { toUserMessage } from "@/lib/errors";
import { getSessionContext } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import type { PartyHistory } from "@/components/stok/cariler/shared";

const NOT_MANAGER = "Bu işlem için yetkiniz yok.";

export async function savePartyAction(v: {
  id?: string;
  kind: string;
  name: string;
  phone: string;
  note: string;
  is_active: boolean;
}): Promise<ActionResult> {
  const ctx = await getSessionContext();
  if (ctx.member.role !== "manager") return { ok: false, error: NOT_MANAGER };
  const name = v.name.trim();
  if (!name) return { ok: false, error: "Cari adı boş olamaz." };
  const payload: Record<string, string | boolean> = {
    kind: v.kind,
    name,
    phone: v.phone.trim(),
    note: v.note.trim(),
    is_active: v.is_active,
  };
  if (v.id) payload.id = v.id;
  const supabase = await createClient();
  const { error } = await supabase.rpc("stock_save_party", { p: payload });
  if (error) return { ok: false, error: toUserMessage(error) };
  revalidatePath("/stok/cariler");
  return { ok: true };
}

export async function partyHistoryAction(id: string): Promise<ActionResult<{ history: PartyHistory }>> {
  const ctx = await getSessionContext();
  if (ctx.member.role !== "manager") return { ok: false, error: NOT_MANAGER };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("stock_party_history", { p_party: id });
  if (error || !data) return { ok: false, error: toUserMessage(error) };
  return { ok: true, history: data as unknown as PartyHistory };
}
