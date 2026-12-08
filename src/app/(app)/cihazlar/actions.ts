"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/components/ayarlar/shared";
import { cleanImei, dbErrorText, imeiError, OPERATORS } from "@/lib/cihaz/model";
import { getSessionContext } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

/*
 * Cihaz talepleri sunucu action'ları. İş kuralı DB fonksiyonlarında (device_*); burada yalnız
 * hızlı girdi kontrolü ve hata metni çevirisi var (ham DB metni kullanıcıya gösterilmez).
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const GENERIC = "İşlem tamamlanamadı. Lütfen tekrar deneyin.";

export type SaveRequestInput = {
  id?: string | null;
  customer_id: string;
  operator: string;
  brand: string;
  model: string;
  imei?: string;
  dealer_id: string;
  requested_on?: string;
  note?: string;
};

export type CustomerHit = { id: string; full_name: string; phone: string };
export type DealerOption = { id: string; name: string };

export async function saveRequestAction(input: SaveRequestInput): Promise<ActionResult> {
  await getSessionContext();
  if (!UUID.test(input?.customer_id ?? "")) return { ok: false, error: "Müşteri seçin." };
  if (!OPERATORS.some((o) => o.value === input.operator)) return { ok: false, error: "Operatör seçin." };
  const brand = String(input.brand ?? "").trim();
  const model = String(input.model ?? "").trim();
  if (!brand) return { ok: false, error: "Marka girin." };
  if (!model) return { ok: false, error: "Model girin." };
  if (!UUID.test(input.dealer_id ?? "")) return { ok: false, error: "Bayi seçin." };
  const imeiErr = imeiError(input.imei ?? "");
  if (imeiErr) return { ok: false, error: imeiErr };
  const requestedOn = input.requested_on ?? "";
  if (requestedOn && !DAY.test(requestedOn)) return { ok: false, error: "Talep tarihi geçersiz." };

  // Düzenlemede TAM nesne gider: boş imei/note değeri DB'de siler.
  const payload: Record<string, unknown> = {
    customer_id: input.customer_id,
    operator: input.operator,
    brand,
    model,
    imei: cleanImei(input.imei ?? ""),
    dealer_id: input.dealer_id,
    note: String(input.note ?? "").trim(),
  };
  if (requestedOn) payload.requested_on = requestedOn;
  if (input.id) {
    if (!UUID.test(input.id)) return { ok: false, error: "Talep bulunamadı." };
    payload.id = input.id;
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("device_save_request", { p: payload as never });
  if (error) return { ok: false, error: dbErrorText(error) };
  revalidatePath("/cihazlar");
  return { ok: true };
}

export async function markArrivedAction(input: { id: string; arrived_on?: string; imei?: string }): Promise<ActionResult> {
  await getSessionContext();
  if (!UUID.test(input?.id ?? "")) return { ok: false, error: "Talep bulunamadı." };
  const day = input.arrived_on ?? "";
  if (day && !DAY.test(day)) return { ok: false, error: "Geliş tarihi geçersiz." };
  const imei = cleanImei(input.imei ?? "");
  if (imei) {
    const err = imeiError(imei);
    if (err) return { ok: false, error: err };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("device_mark_arrived", {
    p_id: input.id,
    p_arrived_on: day || null,
    p_imei: imei || null,
  });
  if (error) return { ok: false, error: dbErrorText(error) };
  revalidatePath("/cihazlar");
  return { ok: true };
}

export async function cancelRequestAction(input: { id: string; reason: string }): Promise<ActionResult> {
  await getSessionContext();
  if (!UUID.test(input?.id ?? "")) return { ok: false, error: "Talep bulunamadı." };
  const reason = String(input.reason ?? "").trim();
  if (reason.length < 3) return { ok: false, error: "Gerekçe girin (en az 3 karakter)." };
  if (reason.length > 500) return { ok: false, error: "Gerekçe en fazla 500 karakter olabilir." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("device_cancel_request", { p_id: input.id, p_reason: reason });
  if (error) return { ok: false, error: dbErrorText(error) };
  revalidatePath("/cihazlar");
  return { ok: true };
}

export async function reopenRequestAction(input: { id: string; reason: string }): Promise<ActionResult> {
  const { member } = await getSessionContext();
  if (member.role !== "manager") return { ok: false, error: "Bu işlemi yalnız yönetici yapabilir." };
  if (!UUID.test(input?.id ?? "")) return { ok: false, error: "Talep bulunamadı." };
  const reason = String(input.reason ?? "").trim();
  if (reason.length < 3) return { ok: false, error: "Gerekçe girin (en az 3 karakter)." };
  if (reason.length > 500) return { ok: false, error: "Gerekçe en fazla 500 karakter olabilir." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("device_reopen_request", { p_id: input.id, p_reason: reason });
  if (error) return { ok: false, error: dbErrorText(error) };
  revalidatePath("/cihazlar");
  return { ok: true };
}

export async function lookupCustomersAction(q: string): Promise<ActionResult<{ items: CustomerHit[] }>> {
  await getSessionContext();
  const term = String(q ?? "").trim();
  if (term.length < 2) return { ok: true, items: [] };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("device_customer_lookup", { p_q: term.slice(0, 80) });
  if (error) return { ok: false, error: dbErrorText(error) };
  return { ok: true, items: (data ?? []) as CustomerHit[] };
}

export async function suggestCatalogAction(q: string): Promise<ActionResult<{ items: { brand: string; model: string }[] }>> {
  await getSessionContext();
  const term = String(q ?? "").trim();
  if (term.length < 2) return { ok: true, items: [] };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("device_catalog_suggest", { p_q: term.slice(0, 80) });
  if (error) return { ok: false, error: GENERIC };
  return { ok: true, items: (data ?? []) as { brand: string; model: string }[] };
}

export async function quickAddDealerAction(input: { name: string; phone?: string }): Promise<ActionResult<{ dealer: DealerOption }>> {
  await getSessionContext();
  const name = String(input?.name ?? "").trim();
  if (name.length < 2) return { ok: false, error: "Bayi adı en az 2 karakter olmalı." };
  const payload: Record<string, unknown> = { name };
  const phone = String(input.phone ?? "").trim();
  if (phone) payload.phone = phone;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("device_save_dealer", { p: payload as never });
  if (error) return { ok: false, error: dbErrorText(error) };
  const row = data as { id?: string; name?: string } | null;
  if (!row?.id) return { ok: false, error: GENERIC };
  revalidatePath("/cihazlar");
  return { ok: true, dealer: { id: row.id, name: row.name ?? name } };
}
