import Link from "next/link";
import { customerHref } from "@/components/mesajlar/customer";
import { statusLabel } from "@/components/stok/cihaz/shared";
import { openRefHref } from "@/components/stok/islemler/shared";
import { MusteriGecmis } from "@/components/stok/sorgu/MusteriGecmis";
import { cleanQuery, isEmptyResult, isSearchable, type SearchResult } from "@/components/stok/sorgu/shared";
import { StokHead } from "@/components/stok/StokHead";
import "@/components/stok/islemler/islemler.css";
import "@/components/stok/cihaz/cihaz.css";
import "@/components/stok/sorgu/sorgu.css";
import { loadErrorText } from "@/lib/errors";
import { formatDay, formatTL } from "@/lib/stok/format";
import { requireStokManager } from "@/lib/stok/guard";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Stok sorgusu" };

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

const KIND_LABEL = { firm: "Firma", person: "Kişi" } as const;

function Col({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  return (
    <section className="stk-pane stk-fill" aria-label={title}>
      <div className="sq-col-head">
        <h2>{title}</h2>
        <span className="sq-count">{count}</span>
      </div>
      <div className="stk-scroll">{count === 0 ? <p className="sq-none">Sonuç yok</p> : children}</div>
    </section>
  );
}

export default async function Page({ searchParams }: { searchParams: Promise<SP> }) {
  await requireStokManager();
  const sp = await searchParams;
  const q = cleanQuery(one(sp.q));

  const head = (
    <>
      <StokHead title="Sorgu" sub="IMEI, ad ya da telefonla arayın" />
      <form className="sq-search" role="search" action="/stok/sorgu" method="get">
        <input
          className="input"
          type="search"
          name="q"
          defaultValue={q}
          minLength={2}
          required
          autoFocus
          placeholder="IMEI, ad veya telefon ara"
          aria-label="IMEI, ad veya telefon ara"
          enterKeyHint="search"
        />
        <button type="submit" className="btn btn-ink">
          Ara
        </button>
      </form>
    </>
  );
  const note = (text: React.ReactNode) => (
    <>
      {head}
      <section className="stk-pane">
        <p className="stk-empty">{text}</p>
      </section>
    </>
  );

  if (!isSearchable(q)) {
    return note(q ? "Aramak için en az 2 karakter yazın." : "IMEI parçası, marka model, ad ya da telefon yazın.");
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("stock_search", { p_q: q, p_limit: 20 });
  if (error || !data) {
    if (error) console.error("[stok/sorgu] okunamadı:", error.code ?? error.message);
    return note(error?.code === "22023" && error.message ? error.message : loadErrorText(error));
  }
  const r = data as unknown as SearchResult;

  if (isEmptyResult(r)) {
    return note(`Sonuç yok. "${q}" ile eşleşen cihaz, cari ya da müşteri bulunamadı.`);
  }

  const listedCustomers = new Set(r.customers.map((c) => c.id));
  // Müşteri adı/telefonu kopyasıyla bulunan ama listedeki müşterilere bağlı olmayan kayıtlar (ör. silinmiş müşteri)
  const looseBuys = r.purchases.filter((x) => !x.customer_id || !listedCustomers.has(x.customer_id));
  const customerSales = r.sales.filter((x) => x.buyer_kind === "customer" && (!x.customer_id || !listedCustomers.has(x.customer_id)));
  const retail = r.sales.filter((x) => x.buyer_kind === "retail");
  const qtyProducts = r.products.filter((p) => p.tracking === "qty");

  return (
    <>
      {head}

      <div className="sq-cols">
        <Col title="Cihazlar" count={r.units.length + qtyProducts.length}>
          <ul className="sq-list" aria-label="Cihazlar">
            {r.units.map((u) => (
              <li key={u.unit_id}>
                <Link prefetch={false} href={`/stok/cihaz/${u.unit_id}`} className="sq-item">
                  <b>
                    {u.brand} {u.model}
                  </b>
                  <small className="ch-mono">
                    {u.serial}
                    {u.serial2 ? ` / ${u.serial2}` : ""}
                  </small>
                  <small>{u.category}</small>
                  <span className={`ch-status ch-${u.status}`}>{statusLabel(u.status)}</span>
                </Link>
              </li>
            ))}
            {qtyProducts.map((p) => (
              <li key={p.product_id}>
                <div className="sq-item">
                  <b>
                    {p.brand} {p.model}
                  </b>
                  <small>
                    {p.qty_on_hand} adet stokta, {p.category}
                  </small>
                  <small>Ort. maliyet {formatTL(p.avg_cost)}</small>
                </div>
              </li>
            ))}
          </ul>
        </Col>

        <Col title="Müşteriler" count={r.customers.length + looseBuys.length + customerSales.length}>
          <ul className="sq-cards" aria-label="Müşteriler">
            {r.customers.map((c) => (
              <li key={c.id} className="sq-card">
                <div className="sq-card-top">
                  <div>
                    <b>{c.full_name}</b>
                    {c.phone ? <small>{c.phone}</small> : null}
                  </div>
                  <Link prefetch={false} className="btn btn-soft btn-sm" href={customerHref(c.id)}>
                    Müşteri kartı
                  </Link>
                </div>
                <MusteriGecmis customerId={c.id} name={c.full_name} />
              </li>
            ))}
            {looseBuys.map((x) => (
              <li key={`pu-${x.purchase_id}`} className="sq-card">
                <div className="sq-card-top">
                  <div>
                    <b>{x.customer_name ?? "Müşteri"}</b>
                    <small>
                      Hat alışı, {formatDay(x.purchased_on)}, {formatTL(x.total)}
                      {x.customer_phone ? `, ${x.customer_phone}` : ""}
                      {!x.customer_id ? ", müşteri kaydı silinmiş" : ""}
                    </small>
                  </div>
                  {x.status === "cancelled" ? <span className="ik-badge">İptal edildi</span> : null}
                  <Link prefetch={false} className="btn btn-soft btn-sm" href={openRefHref("purchase", x.purchase_id)}>
                    Alışı aç
                  </Link>
                </div>
              </li>
            ))}
            {customerSales.map((x) => (
              <li key={`sa-${x.sale_id}`} className="sq-card">
                <div className="sq-card-top">
                  <div>
                    <b>{x.name ?? "Müşteri"}</b>
                    <small>
                      Satış, {formatDay(x.sold_on)}, {formatTL(x.total)}
                      {x.phone ? `, ${x.phone}` : ""}
                      {!x.customer_id ? ", müşteri kaydı silinmiş" : ""}
                    </small>
                  </div>
                  {x.status === "cancelled" ? <span className="ik-badge">İptal edildi</span> : null}
                  <Link prefetch={false} className="btn btn-soft btn-sm" href={openRefHref("sale", x.sale_id)}>
                    Satışı aç
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        </Col>

        <Col title="Cariler" count={r.parties.length}>
          <ul className="sq-list" aria-label="Cariler">
            {r.parties.map((p) => (
              <li key={p.party_id}>
                <Link prefetch={false} href={`/stok/cariler?acik=${p.party_id}`} className="sq-item">
                  <b>{p.name}</b>
                  <small>
                    {KIND_LABEL[p.kind]}
                    {p.phone ? `, ${p.phone}` : ""}
                    {p.is_active ? "" : ", Pasif"}
                  </small>
                </Link>
              </li>
            ))}
          </ul>
        </Col>

        <Col title="Perakende alıcılar" count={retail.length}>
          <ul className="sq-list" aria-label="Perakende alıcılar">
            {retail.map((x) => (
              <li key={x.sale_id}>
                <Link prefetch={false} href={openRefHref("sale", x.sale_id)} className={`sq-item${x.status === "cancelled" ? " sq-cancelled" : ""}`}>
                  <b>{x.name ?? "Perakende alıcı"}</b>
                  <small>
                    {x.phone ? `${x.phone}, ` : ""}
                    {formatDay(x.sold_on)}, {formatTL(x.total)}
                  </small>
                  {x.status === "cancelled" ? <span className="ik-badge">İptal edildi</span> : null}
                </Link>
              </li>
            ))}
          </ul>
        </Col>
      </div>
    </>
  );
}
