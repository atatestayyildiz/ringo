/** Bayiler ekranının ortak tipleri (saf). */

export type DealerRow = {
  id: string;
  name: string;
  phone: string | null;
  note: string | null;
  is_active: boolean;
};

export type DealerRequest = {
  id: string;
  customer_name: string;
  brand: string;
  model: string;
  imei: string | null;
  status: "waiting" | "arrived" | "cancelled";
  requested_on: string;
  arrived_on: string | null;
  is_overdue: boolean;
  days_waiting: number | null;
};
