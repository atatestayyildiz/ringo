"use client";

import { useState, useTransition } from "react";
import { setMyMessengerPush } from "@/app/(app)/mesajlar/actions";
import { Card, Switch, useToast } from "@/components/ui";
import s from "./profil.module.css";

/** Profil > kişisel Messenger bildirimi aç/kapa. Yalnız Messenger bayrağı açıkken gösterilir. */
export function MessengerPushCard({ initial }: { initial: boolean }) {
  const toast = useToast();
  const [on, setOn] = useState(initial);
  const [pending, start] = useTransition();

  const change = (value: boolean) => {
    const prev = on;
    setOn(value);
    start(async () => {
      let res;
      try {
        res = await setMyMessengerPush(value);
      } catch {
        res = { ok: false as const, error: "Kaydedilemedi. Bağlantınızı kontrol edip tekrar deneyin." };
      }
      if (!res.ok) {
        setOn(prev);
        toast(res.error, "error");
        return;
      }
      toast(value ? "Messenger bildirimleri açıldı." : "Messenger bildirimleri kapatıldı.");
    });
  };

  return (
    <Card>
      <h2>Messenger bildirimleri</h2>
      <p className={s.sub}>Facebook sayfasına yeni mesaj geldiğinde bildirim al. Bildirimi açık olan cihazlara gelir.</p>
      <div className={s.prefs} style={{ marginTop: 16 }}>
        <div className={s.pref}>
          <Switch label="Yeni Messenger mesajı" checked={on} disabled={pending} onChange={(e) => change(e.target.checked)} />
        </div>
      </div>
    </Card>
  );
}
