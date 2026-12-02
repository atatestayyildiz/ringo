import Link from "next/link";
import { customerHref } from "@/components/mesajlar/customer";
import { statusLabel } from "@/components/stok/cihaz/shared";
import { openRefHref } from "@/components/stok/islemler/shared";
import { MusteriGecmis } from "@/components/stok/sorgu/MusteriGecmis";
import { cleanQuery, isEmptyResult, isSearchable, type SearchResult } from "@/components/stok/sorgu/shared";
import "@/components/stok/liste/liste.css";
import "@/components/stok/islemler/islemler.css";
import "@/components/stok/cihaz/cihaz.css";
import "@/components/stok/sorgu/sorgu.css";
import { Card, EmptyState } from "@/components/ui";
import { loadErrorText } from "@/lib/errors";
import { formatDay, formatTL } from "@/lib/stok/format";
import { requireStokManager } from "@/lib/stok/guard";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Stok sorgusu" };

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

const KIND_LABEL = { firm: "Firma", person: "Kişi" } as const;

export default async function Page({ searchParams }: { searchParams: Promise<SP> }) {
  await requireStokManager();
  const sp = await searchParams;
  const q = cleanQuery(one(sp.q));

  const head = (
    <>
      <div className="page-head">
        <h1>Stok sorgusu</h1>
        <p>
          IMEI, marka model, cari, perakende alıcı ya da müşteri adı ve telefonuyla arayın.{" "}
          <Link prefetch={false} href="/stok">
            Stoka dön
          </Link>
        </p>
      </div>
      <form className="sk-search" role="search" action="/stok/sorgu" method="get">
        <input
          className="input"
          type="search"
          name="q"
          defaultValue={q}
          minLength={2}
          required
          placeholder="IMEI, ad veya telefon ara"
          aria-label="IMEI, ad veya telefon ara"
          enterKeyHint="search"
        />
        <button type="submit" className="btn btn-soft">
          Ara
        </button>
      </form>
    </>
  );

  if (!isSearchable(q)) {
    return (
      <>
        {head}
        <Card>
          <EmptyState title={q ? "Çok kısa" : "Aramaya başlayın"}>
            {q ? "Aramak için en az 2 karakter yazın." : "IMEI parçası, marka model, ad ya da telefon yazın."}
          </EmptyState>
        </Card>
      </>
    );
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("stock_search", { p_q: q, p_limit: 20 });
  if (error || !data) {
    if (error) console.error("[stok/sorgu] okunamadı:", error.code ?? error.message);
    return (
      <>
        {head}
        <Card>
          <p>{error?.code === "22023" && error.message ? error.message : loadErrorText(error)}</p>
        </Card>
      </>
    );
  }
  const r = data as unknown as SearchResult;

  if (isEmptyResult(r)) {
    return (
      <>
        {head}
        <Card>
          <EmptyState title="Sonuç yok">{`"${q}" ile eşleşen cihaz, cari ya da müşteri bulunamadı.`}</EmptyState>
        </Card>
      </>
    );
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

      {r.units.length > 0 || qtyProducts.length > 0 ? (
        <Card className="sq-group">
          <h2 className="sq-h">Cihazlar</h2>
          <ul className="sk-list" aria-label="Cihazlar">
            {r.units.map((u) => (
              <li key={u.unit_id}>
                <Link prefetch={false} href={`/stok/cihaz/${u.unit_id}`} className="sq-row">
                  <span className="sk-main">
                    <b>
                      {u.brand} {u.model}
                    </b>
                  </span>
                  <span className="sk-cell sk-mono">
                    {u.serial}
                    {u.serial2 ? ` / ${u.serial2}` : ""}
                  </span>
                  <span className="sk-cell">{u.category}</span>
                  <span className="sk-cell">
                    <span className={`ch-status ch-${u.status}`}>{statusLabel(u.status)}</span>
                  </span>
                </Link>
              </li>
            ))}
            {qtyProducts.map((p) => (
              <li key={p.product_id}>
                <div className="sq-row sq-static">
                  <span className="sk-main">
                    <b>
                      {p.brand} {p.model}
                    </b>
                  </span>
                  <span className="sk-cell">{p.qty_on_hand} adet stokta</span>
                  <span className="sk-cell">{p.category}</span>
                  <span className="sk-cell">Ort. maliyet {formatTL(p.avg_cost)}</span>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {r.customers.length > 0 || looseBuys.length > 0 || customerSales.length > 0 ? (
        <Card className="sq-group">
          <h2 className="sq-h">Müşteriler</h2>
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
        </Card>
      ) : null}

      {r.parties.length > 0 ? (
        <Card className="sq-group">
          <h2 className="sq-h">Cariler</h2>
          <ul className="sk-list" aria-label="Cariler">
            {r.parties.map((p) => (
              <li key={p.party_id}>
                <Link prefetch={false} href={`/stok/cariler?q=${encodeURIComponent(p.name)}`} className="sq-row">
                  <span className="sk-main">
                    <b>{p.name}</b>
                  </span>
                  <span className="sk-cell">{KIND_LABEL[p.kind]}</span>
                  <span className="sk-cell">{p.phone ?? ""}</span>
                  <span className="sk-cell">{p.is_active ? "" : "Pasif"}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {retail.length > 0 ? (
        <Card className="sq-group">
          <h2 className="sq-h">Perakende alıcılar</h2>
          <ul className="sk-list" aria-label="Perakende alıcılar">
            {retail.map((x) => (
              <li key={x.sale_id}>
                <Link prefetch={false} href={openRefHref("sale", x.sale_id)} className={`sq-row${x.status === "cancelled" ? " sq-cancelled" : ""}`}>
                  <span className="sk-main">
                    <b>{x.name ?? "Perakende alıcı"}</b>
                  </span>
                  <span className="sk-cell">{x.phone ?? ""}</span>
                  <span className="sk-cell">{formatDay(x.sold_on)}</span>
                  <span className="sk-cell">
                    {formatTL(x.total)}
                    {x.status === "cancelled" ? <span className="ik-badge">İptal edildi</span> : null}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </>
  );
}
