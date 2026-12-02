"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/components/ayarlar/shared";
import { toUserMessage } from "@/lib/errors";
import { getSessionContext } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

const NOT_MANAGER = "Bu işlemi yalnız yönetici yapabilir.";

export type SaveProductInput = {
  id?: string | null;
  category_id: string;
  brand: string;
  model: string;
  attrs: Record<string, string | number>;
  is_active?: boolean;
};

/** Stok kartı (marka + model) ekler ya da günceller. İş kuralları ve doğrulama DB'de (stock_save_product). */
export async function saveProductAction(input: SaveProductInput): Promise<ActionResult<{ id: string }>> {
  const ctx = await getSessionContext();
  if (ctx.member.role !== "manager") return { ok: false, error: NOT_MANAGER };

  const brand = String(input?.brand ?? "").trim();
  const model = String(input?.model ?? "").trim();
  if (!input?.category_id) return { ok: false, error: "Kategori seçin." };
  if (!brand) return { ok: false, error: "Marka boş olamaz." };
  if (!model) return { ok: false, error: "Model boş olamaz." };

  const payload: Record<string, unknown> = {
    category_id: input.category_id,
    brand,
    model,
    attrs: input.attrs && typeof input.attrs === "object" && !Array.isArray(input.attrs) ? input.attrs : {},
  };
  if (input.id) payload.id = input.id;
  if (typeof input.is_active === "boolean") payload.is_active = input.is_active;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("stock_save_product", { p: payload as never });
  if (error) return { ok: false, error: toUserMessage(error) };

  revalidatePath("/stok");
  const id = (data as { id?: string } | null)?.id ?? "";
  return { ok: true, id };
}
