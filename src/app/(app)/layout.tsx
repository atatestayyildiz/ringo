import Link from "next/link";
import { AutoLock } from "@/components/lock/AutoLock";
import { DoorProvider } from "@/components/scene/DoorProvider";
import { CallbackReminder } from "@/components/shell/CallbackReminder";
import { MadeBy } from "@/components/shell/MadeBy";
import { MainNav, type NavKey } from "@/components/shell/MainNav";
import { MobileMenu } from "@/components/shell/MobileMenu";
import { ReleaseNotes } from "@/components/shell/ReleaseNotes";
import { Sidebar } from "@/components/shell/Sidebar";
import { UserMenu } from "@/components/shell/UserMenu";
import { messengerNav } from "@/components/mesajlar/data";
import { ToastProvider } from "@/components/ui";
import { navKeys } from "@/lib/access";
import { memberAccent } from "@/lib/accent";
import { DEFAULT_LOGO, isAllowedLogoUrl } from "@/lib/brand-logo";
import { CURRENT_NOTE_ID, NOTE_ITEMS, NOTE_TITLE } from "@/lib/yenilikler";
import { getSessionContext } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { signOutAction } from "./actions";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, member, settings } = await getSessionContext();
  const isManager = member.role === "manager";

  // Etkin vurgu: kişisel seçim ?? (yönetici: marka rengi, satışçı: nötr token). Avatar, kapı ve kilit sahnesi de bunu kullanır.
  const brandCss = await memberAccent({ member, settings });

  // Raporlar herkese (kapsam DB'de), Yönetim yönetici veya view_team, Ayarlar yönetici
  const visible: NavKey[] = navKeys(member);

  // Mesajlar yalnız bayrak açıksa menüde; rozet okunmamış toplamı
  const messenger = await messengerNav(await createClient());
  if (messenger.enabled) visible.push("mesajlar");
  // Cihazlar rozeti: geciken cihaz talebi sayısı (herkese)
  const { data: overdue } = await (await createClient()).rpc("device_overdue_count");
  const badges = { mesajlar: messenger.unread, cihazlar: overdue ?? 0 };

  // Yenilikler: kişi bu notu "Okudum" demediyse göster; feature'lı maddeler yalnız erişimi olana
  const sb = await createClient();
  const { data: readRow } = await sb
    .from("release_note_reads")
    .select("note_id")
    .eq("note_id", CURRENT_NOTE_ID)
    .eq("member_id", member.id)
    .maybeSingle();
  let noteItems: { title: string; text: string }[] = [];
  if (!readRow) {
    const features = [...new Set(NOTE_ITEMS.flatMap((i) => (i.feature ? [i.feature] : [])))];
    const allowed = new Map(
      await Promise.all(features.map(async (f) => [f, ((await sb.rpc("has_feature", { p_key: f })).data ?? false) === true] as const)),
    );
    noteItems = NOTE_ITEMS.filter((i) => !i.feature || allowed.get(i.feature)).map(({ title, text }) => ({ title, text }));
  }

  const brandName = settings.brand_name;
  const logoUrl = settings.logo_url && isAllowedLogoUrl(settings.logo_url, process.env.NEXT_PUBLIC_SUPABASE_URL) ? settings.logo_url : DEFAULT_LOGO;
  const mark = (brandName.trim()[0] ?? "M").toLocaleUpperCase("tr");

  return (
    <ToastProvider>
      <DoorProvider brandName={brandName} logoUrl={logoUrl}>
      {brandCss ? <style>{`:root{--brand:${brandCss}}`}</style> : null}
      <Sidebar
        visible={visible}
        badges={badges}
        brandName={brandName}
        logoUrl={logoUrl}
        mark={mark}
        name={member.full_name}
        roleLabel={isManager ? "Yönetici" : "Çalışan"}
        signOutAction={signOutAction}
      />
      <header className="top">
        <div className="top-in">
          <MobileMenu visible={visible} badges={badges} signOutAction={signOutAction} />
          {/* Ürün kimliği solda (kenar menüdeki gibi); mağaza simgesi sağda */}
          <Link prefetch={false} href="/bugun" className="logo" style={{ textDecoration: "none" }} aria-label="Ringo, Bugün sayfası">
            <span className="logo-mark" aria-hidden="true">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/ringo-logo.png" alt="" />
            </span>
            <span className="logo-name">Ringo</span>
          </Link>
          <MainNav visible={visible} badges={badges} />
          <div className="tools">
            <span className="store-tag" title={brandName} aria-label={brandName} role="img">
              {logoUrl !== DEFAULT_LOGO ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={logoUrl} alt="" />
              ) : (
                mark
              )}
            </span>
            <UserMenu name={member.full_name} roleLabel={isManager ? "Yönetici" : "Çalışan"} signOutAction={signOutAction} />
          </div>
        </div>
      </header>
      {noteItems.length ? <ReleaseNotes noteId={CURRENT_NOTE_ID} title={NOTE_TITLE} items={noteItems} /> : null}
      <CallbackReminder memberId={member.id} />
      <AutoLock sessionKey={user.last_sign_in_at ?? user.id} />
      <div className="with-side">
        <div className="app">
          <main>{children}</main>
          <div className="foot-madeby">
            <MadeBy />
          </div>
        </div>
      </div>
      </DoorProvider>
    </ToastProvider>
  );
}
