"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { IconX } from "@/components/icons";
import { Avatar } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { Composer } from "./Composer";
import { CustomerActions } from "./CustomerActions";
import type { CustomerRef } from "./data";
import {
  buildChatItems,
  fullStamp,
  isTmp,
  metaLabel,
  replyWindow,
  threadName,
  type Msg,
  type QuickReply,
  type Thread,
} from "./model";

const NEAR_BOTTOM_PX = 80;
const LOAD_OLDER_PX = 60;

function Bubble({
  msg,
  pos,
  onOpenImage,
  onImgLoad,
}: {
  msg: Msg;
  pos: "single" | "first" | "middle" | "last";
  onOpenImage: (url: string) => void;
  onImgLoad: () => void;
}) {
  const hasText = !!msg.body?.trim();
  const images = msg.attachments.filter((a) => a.kind === "image" && a.url);
  const others = msg.attachments.filter((a) => !(a.kind === "image" && a.url));
  return (
    <div className="msg-bubble-col" data-dir={msg.direction}>
      {images.map((a) => (
        <button
          key={a.id}
          type="button"
          className="msg-photo"
          data-pos={pos}
          aria-label="Fotoğrafı büyüt"
          onClick={() => onOpenImage(a.url as string)}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={a.url as string} alt="Gelen fotoğraf" onLoad={onImgLoad} />
        </button>
      ))}
      {others.map((a) => (
        <div key={a.id} className="msg-bubble msg-unsupported" data-dir={msg.direction} data-pos={pos}>
          {a.kind === "image" ? "Fotoğraf kullanılamıyor" : "Desteklenmeyen ek"}
        </div>
      ))}
      {hasText ? (
        <div
          className="msg-bubble"
          data-dir={msg.direction}
          data-pos={pos}
          data-status={msg.direction === "out" ? msg.status : undefined}
          title={formatDateTime(msg.created_at)}
        >
          {msg.body}
        </div>
      ) : null}
    </div>
  );
}

export function ChatPane({
  thread,
  messages,
  hasMore,
  loading,
  loadingOlder,
  error,
  now,
  memberNames,
  quickReplies,
  customer,
  initialDraft,
  onDraft,
  onLoadOlder,
  onSend,
  onRetry,
  onBack,
  onAddCustomer,
  onLink,
  onUnlink,
}: {
  thread: Thread;
  messages: Msg[];
  hasMore: boolean;
  loading: boolean;
  loadingOlder: boolean;
  error: string | null;
  now: number;
  memberNames: Record<string, string>;
  quickReplies: QuickReply[];
  customer: CustomerRef | null;
  initialDraft: string;
  onDraft: (text: string) => void;
  onLoadOlder: () => void;
  onSend: (text: string) => void;
  onRetry: (m: Msg) => void;
  onBack: () => void;
  onAddCustomer?: () => void;
  onLink?: () => void;
  onUnlink?: () => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const prev = useRef<{ first: string | null; last: string | null; height: number; threadId: string }>({
    first: null,
    last: null,
    height: 0,
    threadId: "",
  });
  const [viewer, setViewer] = useState<string | null>(null);

  const items = useMemo(() => buildChatItems(messages, now), [messages, now]);
  const win = replyWindow(thread.last_inbound_at, now);
  const name = threadName(thread);

  const toBottom = useCallback(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, []);

  // Konuşma değişince en alta; ekleme sonrası alttaysa (ya da kendi mesajımızsa) alta; eski mesaj yüklenince konumu koru.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const p = prev.current;
    const first = messages[0]?.id ?? null;
    const last = messages[messages.length - 1]?.id ?? null;
    if (p.threadId !== thread.id) {
      toBottom();
      stick.current = true;
    } else if (p.first && first !== p.first && last === p.last) {
      el.scrollTop += el.scrollHeight - p.height;
    } else if (last !== p.last) {
      const lastMsg = messages[messages.length - 1];
      if (stick.current || (lastMsg && isTmp(lastMsg.id))) toBottom();
    } else if (stick.current) {
      toBottom();
    }
    prev.current = { first, last, height: el.scrollHeight, threadId: thread.id };
  }, [messages, thread.id, toBottom]);

  // Fotoğraf yüklenince yüksekliği güncelle (alttaysak alta yapışık kal).
  const onImgLoad = () => {
    if (stick.current) toBottom();
  };

  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX;
    if (el.scrollTop < LOAD_OLDER_PX && hasMore && !loadingOlder && !loading) onLoadOlder();
  };

  useEffect(() => {
    if (!viewer) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setViewer(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [viewer]);

  return (
    <section className="msg-chat" aria-label={`${name} ile konuşma`}>
      <header className="msg-chat-head">
        <button type="button" className="round msg-back" aria-label="Konuşmalara dön" title="Geri" onClick={onBack}>
          <svg viewBox="0 0 24 24" className="i" aria-hidden="true" focusable="false">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>
        <Avatar name={name} size={40} />
        <div className="msg-chat-title">
          <b>{name}</b>
          {win.open ? <span className="msg-window">{win.label}</span> : <span className="msg-window msg-window-closed">Cevap süresi doldu</span>}
        </div>
        <CustomerActions
          customerId={thread.customer_id}
          customer={customer}
          onAddCustomer={onAddCustomer}
          onLink={onLink}
          onUnlink={onUnlink}
        />
      </header>

      <div className="msg-scroll" ref={scroller} onScroll={onScroll} role="log" aria-live="polite">
        {hasMore ? (
          <button type="button" className="btn btn-soft btn-sm msg-older" disabled={loadingOlder} onClick={onLoadOlder}>
            {loadingOlder ? "Yükleniyor" : "Önceki mesajlar"}
          </button>
        ) : null}
        {loading && messages.length === 0 ? <p className="msg-note">Yükleniyor</p> : null}
        {error ? <p className="msg-note msg-note-bad">{error}</p> : null}
        {!loading && !error && messages.length === 0 ? <p className="msg-note">Bu konuşmada mesaj yok.</p> : null}
        {items.map((it) => {
          if (it.type === "day") {
            return (
              <div key={it.key} className="msg-day">
                <span>{it.label}</span>
              </div>
            );
          }
          const m = it.msg;
          const sender = m.sender_member_id ? (memberNames[m.sender_member_id] ?? null) : null;
          const meta = it.showMeta ? metaLabel(m, sender) : "";
          return (
            <div key={it.key} className="msg-item" data-dir={m.direction} data-pos={it.pos} title={fullStamp(m.created_at)}>
              <Bubble msg={m} pos={it.pos} onOpenImage={setViewer} onImgLoad={onImgLoad} />
              {m.direction === "out" && m.status === "pending" ? (
                <span className="msg-meta" data-tone="wait">
                  Gönderiliyor
                </span>
              ) : m.direction === "out" && m.status === "failed" ? (
                <span className="msg-meta" data-tone="bad" title={m.error ?? undefined}>
                  Gönderilemedi
                  <button type="button" className="msg-retry" onClick={() => onRetry(m)}>
                    Tekrar dene
                  </button>
                </span>
              ) : meta ? (
                <span className="msg-meta">{meta}</span>
              ) : null}
            </div>
          );
        })}
      </div>

      {win.open ? (
        <Composer
          key={thread.id}
          quickReplies={quickReplies}
          initialDraft={initialDraft}
          onDraft={onDraft}
          onSend={onSend}
        />
      ) : (
        <div className="msg-closed" role="note">
          Müşterinin son mesajından 24 saat geçti. Meta bu durumda cevap yazmaya izin vermiyor. Müşteri yeniden yazarsa
          kutu açılır.
        </div>
      )}

      {viewer ? (
        <div
          className="msg-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label="Fotoğraf"
          onClick={() => setViewer(null)}
        >
          <button type="button" className="round" aria-label="Kapat" onClick={() => setViewer(null)}>
            <IconX />
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={viewer} alt="Büyük fotoğraf" onClick={(e) => e.stopPropagation()} />
        </div>
      ) : null}
    </section>
  );
}
