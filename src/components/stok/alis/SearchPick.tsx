"use client";

import type { ReactNode } from "react";
import { useId } from "react";

export type PickItem = { id: string; title: string; sub?: string };

/**
 * Aranabilir seçici: seçili değilse arama kutusu + sonuç listesi, seçiliyse özet satırı ve "Değiştir".
 * Sonuçlar üst bileşenden gelir (istemci süzgeci ya da sunucu araması).
 */
export function SearchPick({
  label,
  selected,
  onClear,
  query,
  onQuery,
  items,
  onPick,
  placeholder,
  emptyText,
  loading,
  footer,
  error,
  autoFocus,
  alwaysList,
}: {
  label: string;
  selected: { title: string; sub?: string } | null;
  onClear: () => void;
  query: string;
  onQuery: (q: string) => void;
  items: PickItem[];
  onPick: (id: string) => void;
  placeholder?: string;
  emptyText?: string;
  loading?: boolean;
  footer?: ReactNode;
  error?: string;
  autoFocus?: boolean;
  /** Arama kutusu boşken de sonuçları göster (kısa listeler). */
  alwaysList?: boolean;
}) {
  const id = useId();
  if (selected) {
    return (
      <div className="al-picked" data-testid="al-picked">
        <div>
          <span className="lbl">{label}</span>
          <b>{selected.title}</b>
          {selected.sub ? <small>{selected.sub}</small> : null}
        </div>
        <button type="button" className="btn btn-soft btn-sm" onClick={onClear}>
          Değiştir
        </button>
      </div>
    );
  }
  const showList = alwaysList || query.trim().length >= 1;
  return (
    <div className="field al-pick">
      <label className="lbl" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className="input"
        type="search"
        autoComplete="off"
        autoFocus={autoFocus}
        value={query}
        placeholder={placeholder}
        aria-invalid={error ? true : undefined}
        onChange={(e) => onQuery(e.target.value)}
      />
      {error ? <span className="err">{error}</span> : null}
      {showList ? (
        <ul className="al-results" role="listbox" aria-label="Eşleşen kayıtlar">
          {items.map((it) => (
            <li key={it.id}>
              <button type="button" role="option" aria-selected="false" onClick={() => onPick(it.id)}>
                <b>{it.title}</b>
                {it.sub ? <small>{it.sub}</small> : null}
              </button>
            </li>
          ))}
          {items.length === 0 ? <li className="al-none">{loading ? "Aranıyor..." : (emptyText ?? "Sonuç yok.")}</li> : null}
          {footer ? <li className="al-foot">{footer}</li> : null}
        </ul>
      ) : footer ? (
        <div className="al-foot">{footer}</div>
      ) : null}
    </div>
  );
}
