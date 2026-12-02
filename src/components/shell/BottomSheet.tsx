"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import "./bottom-sheet.css";

/**
 * Mobil alt sayfa. Gövdeye taşınır (dönüşümlü üst öğelerde fixed bozulmasın), Esc ve arka plana dokunma kapatır,
 * açıkken sayfa kaymaz, odak panele alınır ve kapanınca tetikleyiciye döner.
 */
export function BottomSheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panelRef.current?.focus();
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener("keydown", onKeyDown);
      opener?.focus?.();
    };
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;
  return createPortal(
    <div className="bsheet-wrap" onClick={onClose}>
      <div
        ref={panelRef}
        className="bsheet"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        onClick={(ev) => ev.stopPropagation()}
      >
        <div className="bsheet-grip" aria-hidden="true" />
        <div className="bsheet-head">
          <h2>{title}</h2>
          <button type="button" className="bsheet-close" aria-label="Kapat" onClick={onClose}>
            ×
          </button>
        </div>
        <div className="bsheet-body">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
