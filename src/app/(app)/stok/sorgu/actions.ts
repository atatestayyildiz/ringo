"use server";

import type { ActionResult } from "@/components/ayarlar/shared";
import type { CustomerHistory } from "@/components/stok/sorgu/shared";
import { toUserMessage } from "@/lib/errors";
import { getSessionContext } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Bir Ringo müşterisinin hattından gelen ve ona satılan cihazlar (stock_customer_history). */
export async function customerHistoryAction(id: string): Promise<ActionResult<{ history: CustomerHistory }>> {
  const ctx = await getSessionContext();
  if (ctx.member.role !== "manager") return { ok: false, error: "Bu işlemi yalnız yönetici yapabilir." };
  if (!UUID.test(String(id))) return { ok: false, error: "Müşteri bulunamadı." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("stock_customer_history", { p_customer: id });
  if (error || !data) return { ok: false, error: toUserMessage(error) };
  return { ok: true, history: data as unknown as CustomerHistory };
}
