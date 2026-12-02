import { StokNav } from "./StokNav";

/** Stok sayfalarının tek satır başlığı: başlık + kısa açıklama, alt menü, sağda birincil düğmeler. */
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
      <StokNav />
      {actions ? <div className="stk-head-end">{actions}</div> : null}
    </header>
  );
}
