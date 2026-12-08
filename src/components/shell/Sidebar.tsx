"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLayoutEffect, useState } from "react";
import { UnreadBadge } from "@/components/mesajlar/UnreadBadge";
import "@/components/mesajlar/nav-badge.css";
import { MadeBy } from "./MadeBy";
import { NAV_ITEMS, NavBadge, useNavRefresh, type NavKey } from "./MainNav";
import { UserMenu } from "./UserMenu";
import { DEFAULT_LOGO } from "@/lib/brand-logo";
import s from "./Sidebar.module.css";

const GROUPS: { title: string; keys: NavKey[] }[] = [
  { title: "Günlük iş", keys: ["bugun", "musteriler", "havuz", "huni", "mesajlar", "cihazlar"] },
  { title: "Yönetim", keys: ["yonetim", "raporlar", "ayarlar"] },
];

function IconCollapse() {
  return (
    <svg viewBox="0 0 24 24" className="i" aria-hidden="true" focusable="false">
      <path d="M14 7l-5 5 5 5M18 4v16" />
    </svg>
  );
}

/**
 * Masaüstü (1181px ve üstü) sabit kenar menü. Mobilde CSS ile gizli; orada üst şerit + MobileMenu çalışır.
 * Daraltma durumu <html data-side="c"> ile CSS'ten okunur (ilk boyamadan önce Sidebar'daki layout effect ayarlar);
 * React state yalnız düğmenin aria durumu içindir, böylece sunucu/istemci çıktısı farklılaşmaz.
 */
export function Sidebar({
  visible,
  badges,
  brandName,
  logoUrl,
  mark,
  name,
  roleLabel,
  signOutAction,
}: {
  visible: NavKey[];
  badges?: Partial<Record<NavKey, number>>;
  brandName: string;
  logoUrl: string | null;
  mark: string;
  name: string;
  roleLabel: string;
  signOutAction: () => void | Promise<void>;
}) {
  const path = usePathname();
  const refreshIfCurrent = useNavRefresh();
  const [collapsed, setCollapsed] = useState(false);

  // Kayıtlı tercih yalnız istemcide okunur (sunucu çıktısı hep açık); boyamadan önce uygulanır.
  useLayoutEffect(() => {
    let saved = false;
    try {
      saved = localStorage.getItem("side") === "c";
    } catch {
      // okunamazsa açık başlar
    }
    if (saved) document.documentElement.dataset.side = "c";
    // eslint-disable-next-line react-hooks/set-state-in-effect -- tarayıcı deposundan tek seferlik okuma
    setCollapsed(saved);
  }, []);

  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    if (next) document.documentElement.dataset.side = "c";
    else delete document.documentElement.dataset.side;
    try {
      localStorage.setItem("side", next ? "c" : "o");
    } catch {
      // depolama kapalı olabilir
    }
  };

  return (
    <aside className={s.side} aria-label="Kenar menü">
      {/* Ürün kimliği üstte: Ringo. Mağaza (kiracı) markası hemen altında kendi kartında. */}
      <Link prefetch={false} href="/bugun" className={s.brand} title="Ringo" aria-label="Ringo, Bugün sayfası">
        <span className={s.mark} aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/ringo-logo.png" alt="" />
        </span>
        <span className={`${s.brandName} sb-text`}>Ringo</span>
      </Link>

      <div className={s.store} title={brandName}>
        <span className={s.storeMark} aria-hidden="true">
          {/* Mağaza logosu yoksa varsayılan Ringo logosu gelir; üstteki Ringo ile çakışmasın diye baş harf */}
          {logoUrl && logoUrl !== DEFAULT_LOGO ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoUrl} alt="" />
          ) : (
            mark
          )}
        </span>
        <span className={`${s.storeName} sb-text`}>{brandName}</span>
      </div>

      <nav className={s.nav} aria-label="Ana menü">
        {GROUPS.map((g) => {
          const items = NAV_ITEMS.filter((i) => g.keys.includes(i.key) && visible.includes(i.key));
          if (!items.length) return null;
          return (
            <div className={s.group} key={g.title} role="group" aria-label={g.title}>
              <div className={`${s.groupTitle} sb-text`} aria-hidden="true">
                {g.title}
              </div>
              {items.map(({ key, href, label, Icon }) => {
                const active = path === href || path.startsWith(href + "/");
                return (
                  <Link
                    prefetch={false}
                    key={key}
                    href={href}
                    className={s.link}
                    title={label}
                    aria-label={label}
                    aria-current={active ? "page" : undefined}
                    onClick={() => refreshIfCurrent(href)}
                  >
                    <Icon />
                    <span className={`${s.linkText} sb-text`}>{label}</span>
                    {key === "mesajlar" ? <UnreadBadge initial={badges?.[key] ?? 0} /> : <NavBadge count={badges?.[key]} label={key === "cihazlar" ? "geciken" : undefined} />}
                  </Link>
                );
              })}
            </div>
          );
        })}
      </nav>

      <div className={s.bottom}>
        <button
          type="button"
          className={s.collapse}
          onClick={toggle}
          aria-pressed={collapsed}
          aria-label={collapsed ? "Kenar menüyü genişlet" : "Kenar menüyü daralt"}
          title={collapsed ? "Genişlet" : "Daralt"}
        >
          <span className={s.collapseIcon}>
            <IconCollapse />
          </span>
          <span className="sb-text">Daralt</span>
        </button>
        <UserMenu name={name} roleLabel={roleLabel} signOutAction={signOutAction} placement="side" />
        <MadeBy compact />
      </div>
    </aside>
  );
}
