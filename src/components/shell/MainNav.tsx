"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  IconChart,
  IconChat,
  IconFunnel,
  IconGear,
  IconHome,
  IconPool,
  IconUsers,
  type IconProps,
} from "@/components/icons";
import "@/components/mesajlar/nav-badge.css";
import { UnreadBadge } from "@/components/mesajlar/UnreadBadge";
import { BottomSheet } from "./BottomSheet";
import "./nav-more.css";

export function IconReport(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className="i" aria-hidden="true" focusable="false" {...props}>
      <path d="M6 3h8l5 5v13H6zM14 3v5h5M9.5 13h6M9.5 17h4" />
    </svg>
  );
}

export function IconDevice(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className="i" aria-hidden="true" focusable="false" {...props}>
      <path d="M7.5 2.5h9a1.5 1.5 0 0 1 1.5 1.5v16a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 20V4a1.5 1.5 0 0 1 1.5-1.5zM10.5 18.5h3" />
    </svg>
  );
}

export type NavKey = "bugun" | "musteriler" | "havuz" | "huni" | "mesajlar" | "yonetim" | "raporlar" | "ayarlar" | "cihazlar";

export const NAV_ITEMS: { key: NavKey; href: string; label: string; Icon: (p: IconProps) => React.ReactElement }[] = [
  { key: "bugun", href: "/bugun", label: "Bugün", Icon: IconHome },
  { key: "musteriler", href: "/musteriler", label: "Müşteriler", Icon: IconUsers },
  { key: "havuz", href: "/havuz", label: "Havuz", Icon: IconPool },
  { key: "huni", href: "/huni", label: "Huni", Icon: IconFunnel },
  { key: "mesajlar", href: "/mesajlar", label: "Mesajlar", Icon: IconChat },
  { key: "yonetim", href: "/yonetim", label: "Yönetim", Icon: IconChart },
  { key: "raporlar", href: "/raporlar", label: "Raporlar", Icon: IconReport },
  { key: "ayarlar", href: "/ayarlar", label: "Ayarlar", Icon: IconGear },
  { key: "cihazlar", href: "/cihazlar", label: "Cihazlar", Icon: IconDevice },
];

/** Zaten açık olan menüye tekrar basınca sayfayı yeniler (aynı adres Link için işlem yapmaz). */
export function useNavRefresh() {
  const router = useRouter();
  const path = usePathname();
  return (href: string) => {
    if (path !== href) return;
    router.refresh();
    window.scrollTo({ top: 0 });
  };
}

/** Menü sayı rozeti (Cihazlar: geciken talep sayısı). */
export function NavBadge({ count, label = "okunmamış" }: { count?: number; label?: string }) {
  if (!count || count <= 0) return null;
  return (
    <span className="nav-badge" aria-label={`${count} ${label}`}>
      {count > 99 ? "99+" : count}
    </span>
  );
}

export function MainNav({ visible, badges }: { visible: NavKey[]; badges?: Partial<Record<NavKey, number>> }) {
  const path = usePathname();
  const refreshIfCurrent = useNavRefresh();
  const [sheet, setSheet] = useState(false);
  const items = NAV_ITEMS.filter((i) => visible.includes(i.key));
  const overflow = splitNav(items.map((i) => i.key));
  const isActive = (href: string) => path === href || path.startsWith(href + "/");
  const moreActive = items.some((i) => overflow.includes(i.key) && isActive(i.href));
  return (
    <>
      <nav className="nav" aria-label="Ana menü">
        {items.map(({ key, href, label, Icon }) => (
          <Link
            prefetch={false}
            key={key}
            href={href}
            aria-current={isActive(href) ? "page" : undefined}
            aria-label={label}
            className={overflow.includes(key) ? "nav-more-item" : undefined}
            onClick={() => refreshIfCurrent(href)}
          >
            <Icon />
            <span>{label}</span>
            {key === "mesajlar" ? <UnreadBadge initial={badges?.[key] ?? 0} /> : <NavBadge count={badges?.[key]} label={key === "cihazlar" ? "geciken" : undefined} />}
          </Link>
        ))}
        {overflow.length > 0 ? (
          <button
            type="button"
            className="nav-more-btn"
            aria-label="Diğer"
            aria-haspopup="dialog"
            aria-expanded={sheet}
            data-active={moreActive ? "true" : undefined}
            onClick={() => setSheet(true)}
          >
            <IconMore />
            <span>Diğer</span>
          </button>
        ) : null}
      </nav>
      <BottomSheet open={sheet} onClose={() => setSheet(false)} title="Diğer">
        {items
          .filter((i) => overflow.includes(i.key))
          .map(({ key, href, label, Icon }) => (
            <Link
              key={key}
              prefetch={false}
              href={href}
              className="bsheet-item"
              aria-current={isActive(href) ? "page" : undefined}
              onClick={() => {
                setSheet(false);
                refreshIfCurrent(href);
              }}
            >
              <Icon />
              {label}
              {badges?.[key] ? <em>{badges[key]}</em> : null}
            </Link>
          ))}
      </BottomSheet>
    </>
  );
}

/** Mobilde (<=760px) alt menüde en çok 4 birincil öğe + "Diğer" görünür; sıra: Bugün, Müşteriler, Mesajlar, Cihazlar (yoksa Havuz). */
const PRIMARY_ORDER: NavKey[] = ["bugun", "musteriler", "mesajlar", "cihazlar", "havuz", "huni", "yonetim", "raporlar", "ayarlar"];
function splitNav(visible: NavKey[]): NavKey[] {
  if (visible.length <= 5) return [];
  const primary = PRIMARY_ORDER.filter((k) => visible.includes(k)).slice(0, 4);
  return visible.filter((k) => !primary.includes(k));
}

function IconMore(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className="i" aria-hidden="true" focusable="false" {...props}>
      <path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}
