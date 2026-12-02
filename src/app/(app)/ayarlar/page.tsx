import { fetchQuickReplies } from "@/components/mesajlar/data";
import { SettingsTabs } from "@/components/ayarlar/SettingsTabs";
import type { MemberRow, PermKey } from "@/components/ayarlar/shared";
import { Card, EmptyState } from "@/components/ui";
import { loadErrorText } from "@/lib/errors";
import { parsePushStatus } from "@/lib/push/status";
import { requireAccess } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { listAuthEmails } from "./_server/admin";

export const metadata = { title: "Ayarlar" };

export default async function Page() {
  const ctx = await requireAccess(({ member }) => member.role === "manager");
  const supabase = await createClient();

  const [membersRes, summaryRes, pushRes] = await Promise.all([
    supabase
      .from("members")
      .select("id, user_id, full_name, role, is_active, permissions")
      .not("user_id", "is", null)
      .order("is_active", { ascending: false })
      .order("full_name"),
    supabase.rpc("rules_summary_text"),
    supabase.rpc("push_status"),
  ]);

  // Hazır cevaplar yalnız Messenger bayrağı açıkken (DB: has_feature) ve yöneticiye gösterilir.
  const { data: messengerOn } = await supabase.rpc("has_feature", { p_key: "messenger" });
  const quickReplies = messengerOn === true ? await fetchQuickReplies(supabase) : null;

  let emails = new Map<string, string>();
  let emailWarning: string | null = null;
  try {
    emails = await listAuthEmails();
  } catch {
    emailWarning = "E-postalar okunamadı. Sunucu yapılandırmasını (service role anahtarı) kontrol edin.";
  }

  if (membersRes.error) {
    console.error("[ayarlar] üyeler okunamadı:", membersRes.error.code ?? membersRes.error.message);
    return (
      <>
        <div className="page-head">
          <h1>Ayarlar</h1>
        </div>
        <Card>
          <EmptyState title="Ayarlar yüklenemedi">{loadErrorText(membersRes.error)}</EmptyState>
        </Card>
      </>
    );
  }

  const members: MemberRow[] = (membersRes.data ?? []).map((m) => ({
    id: m.id,
    user_id: m.user_id ?? "",
    full_name: m.full_name,
    email: (m.user_id ? emails.get(m.user_id) : "") ?? "",
    role: m.role === "manager" ? "manager" : "agent",
    is_active: m.is_active,
    permissions: (m.permissions ?? {}) as Partial<Record<PermKey, boolean>>,
    isSelf: m.id === ctx.member.id,
  }));

  return (
    <>
      <div className="page-head">
        <h1>Ayarlar</h1>
        <p>Arama kuralları, ekip ve marka.</p>
      </div>
      <SettingsTabs
        settings={ctx.settings}
        summary={summaryRes.data ?? ""}
        members={members}
        emailWarning={emailWarning}
        selfPush={parsePushStatus(pushRes.data)}
        quickReplies={quickReplies}
      />
    </>
  );
}
