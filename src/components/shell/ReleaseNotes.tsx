"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { markReleaseNoteReadAction } from "@/app/(app)/release-actions";
import { Button } from "@/components/ui";
import s from "./ReleaseNotes.module.css";

type Item = { title: string; text: string };

const FOCUSABLE = "button:not([disabled])";
const skipId = (noteId: string) => `ringo-yenilik-sonra:${noteId}`;

/**
 * Uygulama açılışında bir kez çıkan "yenilikler" penceresi (sunucu yalnız okunmamışsa render eder).
 * Sonra: bu oturum için kapatır (sessionStorage). Okudum: DB'ye kişi bazında yazar.
 */
export function ReleaseNotes({ noteId, title, items }: { noteId: string; title: string; items: Item[] }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let skipped = false;
    try {
      skipped = sessionStorage.getItem(skipId(noteId)) === "1";
    } catch {}
    // sessionStorage yalnız istemcide okunabilir; ilk açılışta efektte karar verilir.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!skipped) setOpen(true);
  }, [noteId]);

  const later = () => {
    try {
      sessionStorage.setItem(skipId(noteId), "1");
    } catch {}
    setOpen(false);
  };

  const laterRef = useRef(later);
  useEffect(() => {
    laterRef.current = later;
  });

  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const node = ref.current;
    node?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        laterRef.current();
        return;
      }
      if (e.key !== "Tab" || !node) return;
      const els = Array.from(node.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (!els.length) return;
      const a = els[0];
      const z = els[els.length - 1];
      if (e.shiftKey && document.activeElement === a) {
        e.preventDefault();
        z.focus();
      } else if (!e.shiftKey && document.activeElement === z) {
        e.preventDefault();
        a.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      prev?.focus?.();
    };
  }, [open]);

  const read = () =>
    start(async () => {
      setError(null);
      const res = await markReleaseNoteReadAction(noteId);
      if (res.ok) setOpen(false);
      else setError(res.error);
    });

  if (!open) return null;
  // body'ye taşınır: ana içerik kendi katman bağlamında olduğu için sabit kenar menü karartmanın üstünde kalıyordu.
  return createPortal(
    <div className={s.wrap}>
      <div ref={ref} className={s.dialog} role="dialog" aria-modal="true" aria-labelledby="yenilikler-baslik" tabIndex={-1}>
        <div className={s.head}>
          <small>Yeni sürüm</small>
          <h2 id="yenilikler-baslik">{title}</h2>
        </div>
        <ol className={s.list}>
          {items.map((it, i) => (
            <li className={s.item} key={it.title}>
              <span className={s.num} aria-hidden="true">
                {i + 1}
              </span>
              <div>
                <h3>{it.title}</h3>
                <p>{it.text}</p>
              </div>
            </li>
          ))}
        </ol>
        {error ? (
          <p className={s.err} role="alert">
            {error}
          </p>
        ) : null}
        <div className={s.foot}>
          <Button variant="soft" onClick={later} disabled={pending}>
            Sonra
          </Button>
          <Button variant="ink" onClick={read} disabled={pending} data-autofocus>
            {pending ? "Kaydediliyor" : "Okudum"}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
