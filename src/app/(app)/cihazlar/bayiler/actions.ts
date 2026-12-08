"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/components/ayarlar/shared";
import type { DealerRequest } from "@/components/cihaz/bayiler/shared";
import { toUserMessage } from "@/lib/errors";
import { normalizePhone } from "@/lib/format";
import { getSessionContext } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LIMIT = 200;

export async function saveDealerAction(v: {
  id?: string;
  name: string;
  phone: string;
  note: string;
  is_active: boolean;
}): Promise<ActionResult> {
  await getSessionContext();
  const name = v.name.trim();
  if (!name) return { ok: false, error: "Bayi adı boş olamaz." };
  if (name.length > 80) return { ok: false, error: "Bayi adı en fazla 80 karakter olabilir." };
  const rawPhone = v.phone.trim();
  const phone = rawPhone ? normalizePhone(rawPhone) : "";
  if (rawPhone && !phone) return { ok: false, error: "Telefon 05XX XXX XX XX biçiminde olmalı." };
  const payload: Record<string, string | boolean> = {
    name,
    phone: phone ?? "",
    note: v.note.trim(),
    is_active: v.is_active,
  };
  if (v.id) {
    if (!UUID.test(v.id)) return { ok: false, error: "Bayi bulunamadı." };
    payload.id = v.id;
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("device_save_dealer", { p: payload });
  if (error) {
    if (error.code === "23505") return { ok: false, error: "Bu adla bir bayi zaten var." };
    return { ok: false, error: toUserMessage(error) };
  }
  revalidatePath("/cihazlar/bayiler");
  return { ok: true };
}

export async function dealerRequestsAction(
  id: string,
): Promise<ActionResult<{ rows: DealerRequest[]; total: number }>> {
  await getSessionContext();
  if (!UUID.test(id)) return { ok: false, error: "Bayi bulunamadı." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("device_list", {
    p_filter: "all",
    p_limit: LIMIT,
    p_offset: 0,
    p_dealer: id,
  });
  if (error) return { ok: false, error: toUserMessage(error) };
  const list = data ?? [];
  const rows: DealerRequest[] = list.map((r) => ({
    id: r.id,
    customer_name: r.customer_name,
    brand: r.brand,
    model: r.model,
    imei: r.imei,
    status: r.status === "arrived" || r.status === "cancelled" ? r.status : "waiting",
    requested_on: r.requested_on,
    arrived_on: r.arrived_on,
    is_overdue: r.is_overdue,
    days_waiting: r.days_waiting,
  }));
  return { ok: true, rows, total: list[0]?.total_count ?? 0 };
}
