/**
 * Stok sayfalarının başlık satırı: başlık + kısa açıklama, sağda birincil düğmeler.
 * Alt menü (StokNav) burada değil, stok kabuğunda (layout.tsx) sabit: sayfalar arasında yeri değişmez.
 */
export function StokHead({
  title,
  sub,
  actions,
}: {
  title: string;
  sub?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <header className="stk-head">
      <div>
        <h1>{title}</h1>
        {sub ? <p className="stk-sub">{sub}</p> : null}
      </div>
      {actions ? <div className="stk-head-end">{actions}</div> : null}
    </header>
  );
}
