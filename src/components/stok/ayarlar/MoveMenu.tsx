"use client";

/**
 * Mobil sıra menüsü ("⋯" > Yukarı taşı / Aşağı taşı). Masaüstünde CSS ile gizli (orada ok düğmeleri görünür).
 * Yerel <details> kullanır: ek durum yok, klavye ve ekran okuyucu uyumlu.
 */
export function MoveMenu({
  name,
  canUp,
  canDown,
  onUp,
  onDown,
}: {
  name: string;
  canUp: boolean;
  canDown: boolean;
  onUp: () => void;
  onDown: () => void;
}) {
  const close = (el: HTMLElement) => el.closest("details")?.removeAttribute("open");
  return (
    <details className="ay-more">
      <summary aria-label={`${name} sıra menüsü`}>
        <span aria-hidden="true">⋯</span>
      </summary>
      <div className="ay-more-list">
        <button
          type="button"
          disabled={!canUp}
          onClick={(ev) => {
            close(ev.currentTarget);
            onUp();
          }}
        >
          Yukarı taşı
        </button>
        <button
          type="button"
          disabled={!canDown}
          onClick={(ev) => {
            close(ev.currentTarget);
            onDown();
          }}
        >
          Aşağı taşı
        </button>
      </div>
    </details>
  );
}
