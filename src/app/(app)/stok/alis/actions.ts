"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/components/ayarlar/shared";
import type { AlisCustomer } from "@/components/stok/alis/shared";
import { toUserMessage, type ErrorLike } from "@/lib/errors";
import { getSessionContext } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

const NOT_MANAGER = "Bu işlemi yalnız yönetici yapabilir.";

/** Stok RPC'lerinin Türkçe iş kuralı hataları (22023, 23505) olduğu gibi gösterilir; gerisi genel mesaja çevrilir. */
function stokError(error: ErrorLike): string {
  const code = error?.code ?? "";
  const message = error?.message ?? "";
  if ((code === "22023" || code === "23505") && message && !/duplicate key|unique constraint/i.test(message)) {
    return message;
  }
  return toUserMessage(error);
}

function cleanTerm(s: string): string {
  return s.replace(/[,()\\"%*_:]/g, " ").replace(/\s+/g, " ").trim();
}

/** Ringo müşterisi arama (ad ya da telefon). Yönetici tüm müşterileri RLS ile görür. */
export async function searchCustomersAction(raw: string): Promise<ActionResult<{ items: AlisCustomer[] }>> {
  const ctx = await getSessionContext();
  if (ctx.member.role !== "manager") return { ok: false, error: NOT_MANAGER };
  const q = cleanTerm(String(raw ?? ""));
  if (q.length < 2) return { ok: true, items: [] };

  let digits = q.replace(/\D/g, "");
  if (digits.startsWith("90") && digits.length >= 6) digits = digits.slice(2);
  const hasLetters = /[\p{L}]/u.test(q);
  const parts: string[] = [];
  if (hasLetters || digits.length < 3) parts.push(`full_name.ilike.%${q}%`);
  if (digits.length >= 3) parts.push(`phone.ilike.%${digits}%`);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("customers")
    .select("id, full_name, phone")
    .or(parts.join(","))
    .order("full_name")
    .limit(8);
  if (error) return { ok: false, error: toUserMessage(error) };
  return { ok: true, items: (data ?? []) as AlisCustomer[] };
}

export type QuickPartyInput = { kind: "firm" | "person"; name: string; phone: string };

/** Hızlı cari ekleme (stock_save_party). */
export async function quickPartyAction(
  v: QuickPartyInput,
): Promise<ActionResult<{ party: { id: string; name: string; phone: string | null; kind: "firm" | "person" } }>> {
  const ctx = await getSessionContext();
  if (ctx.member.role !== "manager") return { ok: false, error: NOT_MANAGER };
  const name = String(v?.name ?? "").trim();
  if (!name) return { ok: false, error: "Cari adı boş olamaz." };
  const payload: Record<string, string> = { kind: v.kind === "person" ? "person" : "firm", name };
  const phone = String(v?.phone ?? "").trim();
  if (phone) payload.phone = phone;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("stock_save_party", { p: payload });
  if (error) return { ok: false, error: stokError(error) };
  const row = data as { id: string; name: string; phone: string | null; kind: "firm" | "person" };
  revalidatePath("/stok/cariler");
  return { ok: true, party: { id: row.id, name: row.name, phone: row.phone ?? null, kind: row.kind } };
}

export type NewCardInput = {
  category_id: string;
  brand: string;
  model: string;
  attrs: Record<string, string | number>;
};

/** Alış sırasında yeni stok kartı (stock_save_product). */
export async function newCardAction(
  v: NewCardInput,
): Promise<ActionResult<{ product: { id: string; category_id: string; brand: string; model: string } }>> {
  const ctx = await getSessionContext();
  if (ctx.member.role !== "manager") return { ok: false, error: NOT_MANAGER };
  const brand = String(v?.brand ?? "").trim();
  const model = String(v?.model ?? "").trim();
  if (!v?.category_id) return { ok: false, error: "Kategori seçin." };
  if (!brand || !model) return { ok: false, error: "Marka ve model boş olamaz." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("stock_save_product", {
    p: { category_id: v.category_id, brand, model, attrs: v.attrs ?? {} } as never,
  });
  if (error) return { ok: false, error: stokError(error) };
  const row = data as { id: string; category_id: string; brand: string; model: string };
  revalidatePath("/stok");
  return { ok: true, product: { id: row.id, category_id: row.category_id, brand: row.brand, model: row.model } };
}

export type PurchaseInput = {
  header: {
    source: "line" | "supplier";
    party_id?: string;
    customer_id?: string;
    payment_method: "cash" | "card";
    purchased_on: string;
    note?: string;
    operator?: string;
    installment_total?: number;
    installment_months?: number;
  };
  lines: {
    product_id: string;
    unit_cost: number;
    serial?: string;
    serial2?: string;
    attrs?: Record<string, string | number>;
    qty?: number;
  }[];
};

/** Alışı kaydeder (stock_create_purchase). Tüm iş kuralları DB'de. */
export async function createPurchaseAction(input: PurchaseInput): Promise<ActionResult<{ id: string; total: number }>> {
  const ctx = await getSessionContext();
  if (ctx.member.role !== "manager") return { ok: false, error: NOT_MANAGER };
  if (!input || !Array.isArray(input.lines) || input.lines.length === 0) {
    return { ok: false, error: "En az bir satır ekleyin." };
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("stock_create_purchase", {
    p_header: input.header as never,
    p_lines: input.lines as never,
  });
  if (error) return { ok: false, error: stokError(error) };
  revalidatePath("/stok");
  const r = data as { id: string; total: number };
  return { ok: true, id: r.id, total: Number(r.total) };
}
