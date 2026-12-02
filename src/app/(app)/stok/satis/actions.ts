"use server";

import type { ActionResult } from "@/components/ayarlar/shared";
import type {
  CustomerOpt,
  FoundProduct,
  FoundUnit,
} from "@/components/stok/satis/shared";
import { toUserMessage } from "@/lib/errors";
import { getSessionContext } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

const NOT_MANAGER = "Bu işlemi yalnız yönetici yapabilir.";

async function isManager() {
  const ctx = await getSessionContext();
  return ctx.member.role === "manager";
}

type SearchData = {
  units?: FoundUnit[];
  products?: FoundProduct[];
  customers?: CustomerOpt[];
};

async function search(q: string): Promise<ActionResult<{ data: SearchData }>> {
  if (!(await isManager())) return { ok: false, error: NOT_MANAGER };
  const term = String(q ?? "")
    .trim()
    .slice(0, 60);
  if (term.length < 2) return { ok: true, data: {} };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("stock_search", {
    p_q: term,
    p_limit: 20,
  });
  if (error) return { ok: false, error: toUserMessage(error) };
  return { ok: true, data: (data ?? {}) as unknown as SearchData };
}

/** IMEI/seri ya da ad yazılırken stoktaki cihaz ve adetli ürün önerileri. */
export async function findStockAction(
  q: string,
): Promise<ActionResult<{ units: FoundUnit[]; products: FoundProduct[] }>> {
  const r = await search(q);
  if (!r.ok) return r;
  return {
    ok: true,
    units: r.data.units ?? [],
    products: (r.data.products ?? []).filter(
      (p) => p.tracking === "qty" && Number(p.qty_on_hand) > 0,
    ),
  };
}

/** Ringo müşterisi arama (yalnız ad, telefon, id; stok sorgusu müşteriye dokunmaz). */
export async function findCustomersAction(
  q: string,
): Promise<ActionResult<{ customers: CustomerOpt[] }>> {
  const r = await search(q);
  if (!r.ok) return r;
  return { ok: true, customers: r.data.customers ?? [] };
}

/** Satış formundan hızlı cari ekleme. */
export async function quickPartyAction(v: {
  kind: "firm" | "person";
  name: string;
  phone: string;
}): Promise<
  ActionResult<{
    party: {
      id: string;
      kind: "firm" | "person";
      name: string;
      phone: string | null;
    };
  }>
> {
  if (!(await isManager())) return { ok: false, error: NOT_MANAGER };
  const name = String(v?.name ?? "").trim();
  if (!name) return { ok: false, error: "Cari adı boş olamaz." };
  const payload = {
    kind: v.kind === "person" ? "person" : "firm",
    name,
    phone: String(v?.phone ?? "").trim(),
  };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("stock_save_party", {
    p: payload as never,
  });
  if (error) return { ok: false, error: toUserMessage(error) };
  const row = data as unknown as {
    id: string;
    kind: "firm" | "person";
    name: string;
    phone: string | null;
  };
  return {
    ok: true,
    party: {
      id: row.id,
      kind: row.kind,
      name: row.name,
      phone: row.phone ?? null,
    },
  };
}

export type SaleInput = {
  buyer_kind: "party" | "customer" | "retail";
  party_id?: string;
  customer_id?: string;
  retail_name?: string;
  retail_phone?: string;
  payment_method: "cash" | "card" | "transfer";
  sold_on: string;
  note: string;
  lines: {
    unit_id?: string;
    product_id?: string;
    qty?: number;
    unit_price: number;
  }[];
};

export async function createSaleAction(
  input: SaleInput,
): Promise<ActionResult<{ id: string; total: number; profit: number }>> {
  if (!(await isManager())) return { ok: false, error: NOT_MANAGER };
  if (!Array.isArray(input?.lines) || input.lines.length === 0)
    return { ok: false, error: "En az bir ürün ekleyin." };

  const header: Record<string, unknown> = {
    buyer_kind: input.buyer_kind,
    payment_method: input.payment_method,
    sold_on: input.sold_on || undefined,
    note: String(input.note ?? "").trim() || undefined,
  };
  if (input.buyer_kind === "party") header.party_id = input.party_id;
  if (input.buyer_kind === "customer") header.customer_id = input.customer_id;
  if (input.buyer_kind === "retail") {
    header.retail_name = String(input.retail_name ?? "").trim();
    const ph = String(input.retail_phone ?? "").trim();
    if (ph) header.retail_phone = ph;
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("stock_create_sale", {
    p_header: header as never,
    p_lines: input.lines as never,
  });
  if (error) return { ok: false, error: toUserMessage(error) };
  const r = data as unknown as { id: string; total: number; profit: number };
  return {
    ok: true,
    id: r.id,
    total: Number(r.total),
    profit: Number(r.profit),
  };
}
