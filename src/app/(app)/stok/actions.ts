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

/** Stok RPC'lerinin Türkçe iş kuralı hataları (22023) olduğu gibi gösterilir; gerisi genel mesaja çevrilir. */
function stokError(error: { code?: string; message?: string }): string {
  const message = error.message ?? "";
  if (error.code === "22023" && message) return message;
  return toUserMessage(error);
}

/** Kullanılmamış stok kartını siler. Kullanım ve yetki kontrolü DB'de (stock_delete_product). */
export async function deleteProductAction(id: string): Promise<ActionResult> {
  const ctx = await getSessionContext();
  if (ctx.member.role !== "manager") return { ok: false, error: NOT_MANAGER };
  if (!id) return { ok: false, error: "Stok kartı bulunamadı." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("stock_delete_product", { p_id: id });
  if (error) return { ok: false, error: stokError(error) };

  revalidatePath("/stok");
  return { ok: true };
}
