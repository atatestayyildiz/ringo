"use client";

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

export function IconReport(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className="i" aria-hidden="true" focusable="false" {...props}>
      <path d="M6 3h8l5 5v13H6zM14 3v5h5M9.5 13h6M9.5 17h4" />
    </svg>
  );
}

export function IconStock(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className="i" aria-hidden="true" focusable="false" {...props}>
      <path d="M3.5 8L12 3.5 20.5 8v8L12 20.5 3.5 16zM3.5 8L12 12.5 20.5 8M12 12.5v8" />
    </svg>
  );
}

export type NavKey = "bugun" | "musteriler" | "havuz" | "huni" | "mesajlar" | "yonetim" | "raporlar" | "ayarlar" | "stok";

export const NAV_ITEMS: { key: NavKey; href: string; label: string; Icon: (p: IconProps) => React.ReactElement }[] = [
  { key: "bugun", href: "/bugun", label: "Bugün", Icon: IconHome },
  { key: "musteriler", href: "/musteriler", label: "Müşteriler", Icon: IconUsers },
  { key: "havuz", href: "/havuz", label: "Havuz", Icon: IconPool },
  { key: "huni", href: "/huni", label: "Huni", Icon: IconFunnel },
  { key: "mesajlar", href: "/mesajlar", label: "Mesajlar", Icon: IconChat },
  { key: "yonetim", href: "/yonetim", label: "Yönetim", Icon: IconChart },
  { key: "raporlar", href: "/raporlar", label: "Raporlar", Icon: IconReport },
  { key: "ayarlar", href: "/ayarlar", label: "Ayarlar", Icon: IconGear },
  { key: "stok", href: "/stok", label: "Stok", Icon: IconStock },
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

/** Okunmamış sayısı rozeti (yalnız Mesajlar). */
export function NavBadge({ count }: { count?: number }) {
  if (!count || count <= 0) return null;
  return (
    <span className="nav-badge" aria-label={`${count} okunmamış`}>
      {count > 99 ? "99+" : count}
    </span>
  );
}

export function MainNav({ visible, badges }: { visible: NavKey[]; badges?: Partial<Record<NavKey, number>> }) {
  const path = usePathname();
  const refreshIfCurrent = useNavRefresh();
  return (
    <nav className="nav" aria-label="Ana menü">
      {NAV_ITEMS.filter((i) => visible.includes(i.key)).map(({ key, href, label, Icon }) => {
        const active = path === href || path.startsWith(href + "/");
        return (
          <Link prefetch={false} key={key} href={href} aria-current={active ? "page" : undefined} aria-label={label} onClick={() => refreshIfCurrent(href)}>
            <Icon />
            <span>{label}</span>
            {key === "mesajlar" ? <UnreadBadge initial={badges?.[key] ?? 0} /> : <NavBadge count={badges?.[key]} />}
          </Link>
        );
      })}
    </nav>
  );
}
