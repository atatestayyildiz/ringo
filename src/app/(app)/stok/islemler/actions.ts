"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/components/ayarlar/shared";
import type { PurchaseDetail, SaleDetail, TxKind } from "@/components/stok/islemler/shared";
import { toUserMessage, type ErrorLike } from "@/lib/errors";
import { getSessionContext } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

const NOT_MANAGER = "Bu işlemi yalnız yönetici yapabilir.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Stok RPC'lerinin Türkçe iş kuralı hataları (22023, 23505) olduğu gibi gösterilir; gerisi genel mesaja çevrilir. */
function stokError(error: ErrorLike): string {
  const code = error?.code ?? "";
  const message = error?.message ?? "";
  if ((code === "22023" || code === "23505") && message && !/duplicate key|unique constraint/i.test(message)) {
    return message;
  }
  return toUserMessage(error);
}

export async function txDetailAction(
  kind: TxKind,
  id: string,
): Promise<ActionResult<{ kind: TxKind; detail: PurchaseDetail | SaleDetail }>> {
  const ctx = await getSessionContext();
  if (ctx.member.role !== "manager") return { ok: false, error: NOT_MANAGER };
  if (!UUID.test(String(id))) return { ok: false, error: "Kayıt bulunamadı." };
  const supabase = await createClient();
  const res =
    kind === "purchase"
      ? await supabase.rpc("stock_purchase_detail", { p_id: id })
      : await supabase.rpc("stock_sale_detail", { p_id: id });
  if (res.error || !res.data) return { ok: false, error: stokError(res.error) };
  return { ok: true, kind, detail: res.data as unknown as PurchaseDetail | SaleDetail };
}

/** Alışı ya da satışı iptal eder (gerekçe zorunlu). DB'nin ret mesajları (ör. "Önce sonraki işlemleri iptal edin") olduğu gibi döner. */
export async function cancelTxAction(kind: TxKind, id: string, reason: string): Promise<ActionResult> {
  const ctx = await getSessionContext();
  if (ctx.member.role !== "manager") return { ok: false, error: NOT_MANAGER };
  if (!UUID.test(String(id))) return { ok: false, error: "Kayıt bulunamadı." };
  const why = String(reason ?? "").replace(/\s+/g, " ").trim();
  if (!why) return { ok: false, error: "İptal gerekçesini yazın." };
  const supabase = await createClient();
  const { error } =
    kind === "purchase"
      ? await supabase.rpc("stock_cancel_purchase", { p_id: id, p_reason: why })
      : await supabase.rpc("stock_cancel_sale", { p_id: id, p_reason: why });
  if (error) return { ok: false, error: stokError(error) };
  revalidatePath("/stok", "layout");
  return { ok: true };
}
