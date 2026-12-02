"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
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

/** Tüm stok sayfalarında sabit alt menü. Cihaz geçmişi ve sorgu "Stok" altında sayılır. */
export function StokNav() {
  const path = usePathname();
  const activeHref =
    ITEMS.slice(1).find((i) => path === i.href || path.startsWith(i.href + "/"))?.href ?? "/stok";
  return (
    <nav className="sk-nav" aria-label="Stok menüsü">
      {ITEMS.map((i) => (
        <Link
          key={i.href}
          href={i.href}
          prefetch={false}
          aria-current={i.href === activeHref ? "page" : undefined}
          className="sk-nav-item"
        >
          {i.label}
        </Link>
      ))}
    </nav>
  );
}
