"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { customerHref } from "./customer";
import type { CustomerRef } from "./data";

export { customerHref };

/**
 * Sohbet başlığındaki müşteri alanı.
 * - Bağlı ve görünür: müşteri hapı (kimlikle kart bağlantısı) + küçük menü (Bağlantıyı kaldır).
 * - Bağlı ama RLS ile görünmüyor: bağlantısız "Müşteri kaydı var" hapı + menü.
 * - Bağlı değil: "Müşteri olarak ekle" ve "Bağla".
 */
export function CustomerActions({
  customerId,
  customer,
  onAddCustomer,
  onLink,
  onUnlink,
}: {
  customerId: string | null;
  /** null: henüz yüklenmedi. */
  customer: CustomerRef | null;
  onAddCustomer?: () => void;
  onLink?: () => void;
  onUnlink?: () => void;
}) {
  if (customerId) {
    let pill;
    if (customer === null) pill = <span className="msg-pill msg-pill-wait">Müşteri</span>;
    else if (customer === "hidden") pill = <span className="msg-pill">Müşteri kaydı var</span>;
    else {
      pill = (
        <Link prefetch={false} href={customerHref(customer.id)} className="msg-pill msg-pill-link" title="Müşteri kartını aç">
          {customer.full_name}
        </Link>
      );
    }
    return (
      <span className="msg-cust-actions">
        {pill}
        {onUnlink ? <UnlinkMenu onUnlink={onUnlink} /> : null}
      </span>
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

function UnlinkMenu({ onUnlink }: { onUnlink: () => void }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <span className="msg-menu" ref={wrap}>
      <button
        type="button"
        className="round msg-menu-btn"
        aria-label="Müşteri bağlantısı seçenekleri"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span aria-hidden="true">⋯</span>
      </button>
      {open ? (
        <div className="msg-menu-pop" role="menu">
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onUnlink();
            }}
          >
            Bağlantıyı kaldır
          </button>
        </div>
      ) : null}
    </span>
  );
}
