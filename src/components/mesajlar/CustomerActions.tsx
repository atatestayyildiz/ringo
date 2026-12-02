"use client";

import Link from "next/link";
import type { CustomerRef } from "./data";

/** Müşteri kartına giden adres. Müşteriler sayfasında kimlikle açılış yok; ada göre arama açılır. */
export function customerHref(name: string): string {
  return `/musteriler?q=${encodeURIComponent(name)}`;
}

/**
 * Sohbet başlığındaki müşteri alanı.
 * - Bağlı ve görünür: müşteri hapı (kart bağlantısı).
 * - Bağlı ama RLS ile görünmüyor: bağlantısız "Müşteri kaydı var" hapı.
 * - Bağlı değil: "Müşteri olarak ekle" ve "Bağla". Pencereleri başka şerit açar: onAddCustomer/onLink verilene
 *   kadar düğmeler devre dışıdır (title "Yakında").
 */
export function CustomerActions({
  customerId,
  customer,
  onAddCustomer,
  onLink,
}: {
  customerId: string | null;
  /** null: henüz yüklenmedi. */
  customer: CustomerRef | null;
  onAddCustomer?: () => void;
  onLink?: () => void;
}) {
  if (customerId) {
    if (customer === null) return <span className="msg-pill msg-pill-wait">Müşteri</span>;
    if (customer === "hidden") return <span className="msg-pill">Müşteri kaydı var</span>;
    return (
      <Link prefetch={false} href={customerHref(customer.full_name)} className="msg-pill msg-pill-link" title="Müşteri kartını aç">
        {customer.full_name}
      </Link>
    );
  }
  return (
    <span className="msg-cust-actions">
      <button
        type="button"
        className="btn btn-brand btn-sm"
        disabled={!onAddCustomer}
        title={onAddCustomer ? undefined : "Yakında"}
        onClick={onAddCustomer}
      >
        Müşteri olarak ekle
      </button>
      <button
        type="button"
        className="btn btn-soft btn-sm"
        disabled={!onLink}
        title={onLink ? undefined : "Yakında"}
        onClick={onLink}
      >
        Bağla
      </button>
    </span>
  );
}
