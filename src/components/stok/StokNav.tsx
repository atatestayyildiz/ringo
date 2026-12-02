"use client";

import Link from "next/link";
import { useState } from "react";
import { usePathname } from "next/navigation";
import { BottomSheet } from "@/components/shell/BottomSheet";
import "./stok-nav.css";

const ITEMS = [
  { href: "/stok", label: "Stok" },
  { href: "/stok/alis", label: "Alış" },
  { href: "/stok/satis", label: "Satış" },
  { href: "/stok/islemler", label: "İşlemler" },
  { href: "/stok/rapor", label: "Rapor" },
  { href: "/stok/cariler", label: "Cariler" },
  { href: "/stok/ayarlar", label: "Ayarlar" },
];
/** Mobilde (<=760px) ilk 4 sekme görünür, kalanlar "Diğer" alt sayfasında. */
const PRIMARY_COUNT = 4;

/** Tüm stok sayfalarında sabit alt menü. Cihaz geçmişi ve sorgu "Stok" altında sayılır. */
export function StokNav() {
  const path = usePathname();
  const [sheet, setSheet] = useState(false);
  const activeHref =
    ITEMS.slice(1).find((i) => path === i.href || path.startsWith(i.href + "/"))?.href ?? "/stok";
  const overflow = ITEMS.slice(PRIMARY_COUNT);
  const moreActive = overflow.find((i) => i.href === activeHref);
  return (
    <>
      <nav className="sk-nav" aria-label="Stok menüsü">
        {ITEMS.map((i, idx) => (
          <Link
            key={i.href}
            href={i.href}
            prefetch={false}
            aria-current={i.href === activeHref ? "page" : undefined}
            className={idx >= PRIMARY_COUNT ? "sk-nav-item sk-nav-more-item" : "sk-nav-item"}
          >
            {i.label}
          </Link>
        ))}
        <button
          type="button"
          className="sk-nav-item sk-nav-more-btn"
          aria-haspopup="dialog"
          aria-expanded={sheet}
          data-active={moreActive ? "true" : undefined}
          onClick={() => setSheet(true)}
        >
          {moreActive ? moreActive.label : "Diğer"}
          <span aria-hidden="true"> ▾</span>
        </button>
      </nav>
      <BottomSheet open={sheet} onClose={() => setSheet(false)} title="Stok menüsü">
        {overflow.map((i) => (
          <Link
            key={i.href}
            href={i.href}
            prefetch={false}
            className="bsheet-item"
            aria-current={i.href === activeHref ? "page" : undefined}
            onClick={() => setSheet(false)}
          >
            {i.label}
          </Link>
        ))}
      </BottomSheet>
    </>
  );
}
