"use client";

import { useState } from "react";
import { Segmented } from "@/components/ui";
import type { PushStatus } from "@/lib/push/status";
import type { TenantSettings } from "@/lib/session";
import { BrandPanel } from "./BrandPanel";
import { MetaPanel } from "./MetaPanel";
import { NotificationsPanel } from "./NotificationsPanel";
import { QuickRepliesPanel, type QuickReplyRow } from "./QuickRepliesPanel";
import { RulesForm } from "./RulesForm";
import type { MemberRow } from "./shared";
import { TeamPanel } from "./TeamPanel";
import s from "./ayarlar.module.css";

type Tab = "kurallar" | "ekip" | "bildirimler" | "marka" | "meta" | "cevaplar";

export function SettingsTabs({
  settings,
  summary,
  members,
  emailWarning,
  selfPush,
  quickReplies,
}: {
  settings: TenantSettings;
  summary: string;
  members: MemberRow[];
  emailWarning: string | null;
  selfPush: PushStatus | null;
  /** Messenger bayrağı açıksa hazır cevaplar; kapalıysa null (bölüm gizli). */
  quickReplies: QuickReplyRow[] | null;
}) {
  const [tab, setTab] = useState<Tab>("kurallar");
  return (
    <>
      <div className={s.tabs}>
        <Segmented<Tab>
          label="Ayar bölümleri"
          value={tab}
          onChange={setTab}
          options={[
            { value: "kurallar", label: "Kurallar" },
            { value: "ekip", label: "Ekip" },
            { value: "bildirimler", label: "Bildirimler" },
            { value: "marka", label: "Marka" },
            { value: "meta", label: "Meta" },
            ...(quickReplies ? [{ value: "cevaplar" as const, label: "Hazır cevaplar" }] : []),
          ]}
        />
      </div>
      {tab === "kurallar" ? <RulesForm settings={settings} summary={summary} /> : null}
      {tab === "ekip" ? <TeamPanel members={members} emailWarning={emailWarning} /> : null}
      {tab === "bildirimler" ? <NotificationsPanel settings={settings} selfPush={selfPush} /> : null}
      {tab === "marka" ? <BrandPanel settings={settings} /> : null}
      {tab === "meta" ? <MetaPanel /> : null}
      {tab === "cevaplar" && quickReplies ? <QuickRepliesPanel initial={quickReplies} /> : null}
    </>
  );
}
