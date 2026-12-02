"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/components/ayarlar/shared";
import { toUserMessage } from "@/lib/errors";
import { getSessionContext } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

const NOT_MANAGER = "Bu işlem için yetkiniz yok.";

async function isManager() {
  const ctx = await getSessionContext();
  return ctx.member.role === "manager";
}

export async function saveCategoryAction(v: {
  id?: string;
  name: string;
  tracking: string;
  is_active: boolean;
}): Promise<ActionResult<{ id: string }>> {
  if (!(await isManager())) return { ok: false, error: NOT_MANAGER };
  const name = v.name.trim();
  if (!name) return { ok: false, error: "Kategori adı boş olamaz." };
  const supabase = await createClient();
  const payload: Record<string, string | boolean> = { name, tracking: v.tracking, is_active: v.is_active };
  if (v.id) payload.id = v.id;
  const { data, error } = await supabase.rpc("stock_save_category", { p: payload });
  if (error) return { ok: false, error: toUserMessage(error) };
  revalidatePath("/stok/ayarlar");
  const id = (data as { id?: string } | null)?.id ?? v.id ?? "";
  return { ok: true, id };
}

export async function reorderCategoriesAction(ids: string[]): Promise<ActionResult> {
  if (!(await isManager())) return { ok: false, error: NOT_MANAGER };
  const supabase = await createClient();
  const { error } = await supabase.rpc("stock_reorder_categories", { p_ids: ids });
  if (error) return { ok: false, error: toUserMessage(error) };
  revalidatePath("/stok/ayarlar");
  return { ok: true };
}

export async function saveFieldAction(v: {
  id?: string;
  category_id: string;
  label: string;
  type: string;
  level: string;
  options: string[];
  required: boolean;
  is_active: boolean;
}): Promise<ActionResult> {
  if (!(await isManager())) return { ok: false, error: NOT_MANAGER };
  const label = v.label.trim();
  if (!label) return { ok: false, error: "Alan adı boş olamaz." };
  const options = v.options.map((o) => o.trim()).filter(Boolean);
  if (v.type === "select" && options.length === 0) return { ok: false, error: "Seçim alanı için en az bir seçenek yazın." };
  const supabase = await createClient();
  const payload: Record<string, string | boolean | string[]> = {
    label,
    required: v.required,
    is_active: v.is_active,
  };
  if (v.type === "select") payload.options = options;
  if (v.id) payload.id = v.id;
  else {
    payload.category_id = v.category_id;
    payload.type = v.type;
    payload.level = v.level;
  }
  const { error } = await supabase.rpc("stock_save_field", { p: payload });
  if (error) return { ok: false, error: toUserMessage(error) };
  revalidatePath("/stok/ayarlar");
  return { ok: true };
}

export async function reorderFieldsAction(categoryId: string, ids: string[]): Promise<ActionResult> {
  if (!(await isManager())) return { ok: false, error: NOT_MANAGER };
  const supabase = await createClient();
  const { error } = await supabase.rpc("stock_reorder_fields", { p_category: categoryId, p_ids: ids });
  if (error) return { ok: false, error: toUserMessage(error) };
  revalidatePath("/stok/ayarlar");
  return { ok: true };
}
