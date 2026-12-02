"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { IconChat } from "@/components/icons";
import { filterQuickReplies, insertQuickReply, slashQuery, type QuickReply } from "./model";

const MAX_LEN = 2000;
const MAX_HEIGHT = 140;

/** Yazma kutusu: otomatik büyür, Enter gönderir, Shift+Enter yeni satır, "/" ile hazır cevap seçici. */
export function Composer({
  quickReplies,
  initialDraft,
  onDraft,
  onSend,
}: {
  quickReplies: QuickReply[];
  initialDraft: string;
  onDraft: (text: string) => void;
  onSend: (text: string) => void;
}) {
  const [text, setText] = useState(initialDraft);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [viaSlash, setViaSlash] = useState(false);
  const [active, setActive] = useState(0);
  const area = useRef<HTMLTextAreaElement>(null);
  const wrap = useRef<HTMLDivElement>(null);

  const slash = slashQuery(text);
  const showPicker = pickerOpen || (slash !== null && quickReplies.length > 0);
  const slashMode = viaSlash || (slash !== null && !pickerOpen);
  const options = filterQuickReplies(quickReplies, slashMode && slash !== null ? slash : "");
  const idx = Math.min(active, Math.max(0, options.length - 1));

  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, MAX_HEIGHT)}px`;
  }, [text]);

  useEffect(() => {
    if (!pickerOpen) return;
    const onDown = (e: PointerEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setPickerOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [pickerOpen]);

  const change = (v: string) => {
    setText(v);
    onDraft(v);
    setActive(0);
    if (slashQuery(v) !== null) setViaSlash(true);
    else setViaSlash(false);
  };

  const pick = (r: QuickReply) => {
    const next = insertQuickReply(text, r.body, slashMode);
    setPickerOpen(false);
    setViaSlash(false);
    change(next);
    requestAnimationFrame(() => {
      const el = area.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(next.length, next.length);
    });
  };

  const submit = () => {
    const v = text.trim();
    if (!v) return;
    onSend(v);
    setText("");
    onDraft("");
    setPickerOpen(false);
    setViaSlash(false);
    requestAnimationFrame(() => area.current?.focus());
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (showPicker && options.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActive((idx + 1) % options.length);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setActive((idx - 1 + options.length) % options.length);
        return;
      }
      if (e.key === "Tab" || (e.key === "Enter" && !e.shiftKey && slash !== null)) {
        e.preventDefault();
        pick(options[idx]);
        return;
      }
    }
    if (e.key === "Escape" && showPicker) {
      e.preventDefault();
      setPickerOpen(false);
      return;
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };

  return (
    <div className="msg-composer" ref={wrap}>
      {showPicker ? (
        <div className="msg-picker" role="listbox" aria-label="Hazır cevaplar">
          {options.length === 0 ? (
            <p className="msg-picker-empty">{quickReplies.length === 0 ? "Hazır cevap tanımlı değil." : "Eşleşen hazır cevap yok."}</p>
          ) : (
            options.map((r, i) => (
              <button
                key={r.id}
                type="button"
                role="option"
                aria-selected={i === idx}
                data-active={i === idx ? "true" : undefined}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(r)}
              >
                <b>{r.title}</b>
                <span>{r.body}</span>
              </button>
            ))
          )}
        </div>
      ) : null}
      <button
        type="button"
        className="round msg-qr-btn"
        aria-label="Hazır cevaplar"
        title="Hazır cevaplar (/)"
        aria-expanded={showPicker}
        onClick={() => {
          setViaSlash(false);
          setPickerOpen((v) => !v);
        }}
      >
        <IconChat />
      </button>
      <textarea
        ref={area}
        className="msg-input"
        rows={1}
        value={text}
        maxLength={MAX_LEN}
        placeholder="Mesaj yazın"
        aria-label="Mesaj"
        enterKeyHint="send"
        onChange={(e) => change(e.target.value)}
        onKeyDown={onKeyDown}
        onFocus={() => {
          // mobilde klavye açılınca yazma kutusu görünür kalsın
          setTimeout(() => area.current?.scrollIntoView({ block: "nearest" }), 250);
        }}
      />
      <button type="button" className="btn btn-brand msg-send" disabled={!text.trim()} onClick={submit}>
        Gönder
      </button>
    </div>
  );
}
