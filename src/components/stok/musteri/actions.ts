"use server";

import type { ActionResult } from "@/components/ayarlar/shared";
import { toUserMessage } from "@/lib/errors";
import { getSessionContext } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { activeHistory, type CustomerHistory } from "./shared";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Müşteri kartı Stok bloğu verisi (stock_customer_history). Yönetici dışına veri istemi yapılmaz. */
export async function loadCustomerStokAction(customerId: string): Promise<ActionResult<{ history: CustomerHistory }>> {
  const ctx = await getSessionContext();
  if (ctx.member.role !== "manager") return { ok: false, error: "Bu bilgiyi yalnız yönetici görebilir." };
  if (!UUID.test(String(customerId ?? ""))) return { ok: false, error: "Müşteri bulunamadı." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("stock_customer_history", { p_customer: customerId });
  if (error) return { ok: false, error: toUserMessage(error) };
  return { ok: true, history: activeHistory(data as unknown as Partial<CustomerHistory>) };
}
