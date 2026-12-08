"use server";

import type { ActionResult } from "@/components/ayarlar/shared";
import { toUserMessage } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type CustomerDeviceRow = {
  id: string;
  brand: string;
  model: string;
  imei: string | null;
  dealer_name: string;
  operator: string;
  status: "waiting" | "arrived" | "cancelled";
  requested_on: string;
  arrived_on: string | null;
  is_overdue: boolean;
  days_waiting: number | null;
};

/** Müşteri kartı "Cihaz talepleri" bloğu: o müşterinin tüm talepleri (device_list, p_customer). Yetki DB'de. */
export async function loadCustomerDevicesAction(customerId: string): Promise<ActionResult<{ rows: CustomerDeviceRow[] }>> {
  if (!UUID.test(String(customerId ?? ""))) return { ok: false, error: "Müşteri bulunamadı." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("device_list", {
    p_filter: "all",
    p_limit: 50,
    p_offset: 0,
    p_customer: customerId,
  });
  if (error) return { ok: false, error: toUserMessage(error) };
  const rows = (data ?? []).map((r) => ({
    id: r.id,
    brand: r.brand,
    model: r.model,
    imei: r.imei,
    dealer_name: r.dealer_name,
    operator: r.operator,
    status: r.status as CustomerDeviceRow["status"],
    requested_on: r.requested_on,
    arrived_on: r.arrived_on,
    is_overdue: r.is_overdue,
    days_waiting: r.days_waiting,
  }));
  return { ok: true, rows };
}
