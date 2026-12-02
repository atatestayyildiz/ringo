"use client";

import { useSyncExternalStore } from "react";
import { createClient } from "@/lib/supabase/client";
import { untyped, type Sb } from "./data";

/**
 * Menüdeki okunmamış rozeti. Sunucu değeriyle başlar; sonra tek bir Realtime kanalı (tüm rozetler paylaşır)
 * konuşma değişikliklerini dinler ve toplamı yeniden okur. Böylece layout yeniden çizilmese de rozet güncel kalır.
 */
const DEBOUNCE_MS = 1000;

let value: number | null = null;
const listeners = new Set<() => void>();
let channelCleanup: (() => void) | null = null;

function emit() {
  listeners.forEach((l) => l());
}

async function refresh(sb: Sb) {
  const { data, error } = await sb.from("messenger_threads").select("unread_count").gt("unread_count", 0).limit(1000);
  if (error) return;
  value = ((data ?? []) as { unread_count: number }[]).reduce((n, r) => n + r.unread_count, 0);
  emit();
}

function open() {
  const sb = untyped(createClient());
  let timer: number | undefined;
  const schedule = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => void refresh(sb), DEBOUNCE_MS);
  };
  const ch = sb
    .channel("messenger-unread")
    .on("postgres_changes", { event: "*", schema: "public", table: "messenger_threads" }, schedule)
    .subscribe();
  return () => {
    window.clearTimeout(timer);
    void sb.removeChannel(ch);
  };
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  if (listeners.size === 1) channelCleanup = open();
  return () => {
    listeners.delete(cb);
    if (listeners.size === 0) {
      channelCleanup?.();
      channelCleanup = null;
    }
  };
}

export function UnreadBadge({ initial }: { initial: number }) {
  const live = useSyncExternalStore(
    subscribe,
    () => value,
    () => null,
  );
  const count = live ?? initial;
  if (count <= 0) return null;
  return (
    <span className="nav-badge" aria-label={`${count} okunmamış`}>
      {count > 99 ? "99+" : count}
    </span>
  );
}
