import Link from "next/link";
import { notFound } from "next/navigation";
import { customerHref } from "@/components/mesajlar/customer";
import {
  counterpartyKind,
  eventTitle,
  statusLabel,
  type UnitEvent,
  type UnitHistory,
} from "@/components/stok/cihaz/shared";
import { openRefHref, paymentLabel } from "@/components/stok/islemler/shared";
import { StokHead } from "@/components/stok/StokHead";
import "@/components/stok/islemler/islemler.css";
import "@/components/stok/cihaz/cihaz.css";
import { ButtonLink } from "@/components/ui";
import { loadErrorText } from "@/lib/errors";
import type { FieldDef } from "@/lib/stok/attrs";
import { formatDay, formatTL, formatTLSigned } from "@/lib/stok/format";
import { requireStokManager } from "@/lib/stok/guard";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Cihaz geçmişi" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function attrText(def: FieldDef | undefined, v: unknown): string {
  if (v === null || v === undefined || v === "") return "";
  if (def?.type === "date" && typeof v === "string") return formatDay(v) || v;
  return String(v);
}

function Counterparty({ ev }: { ev: UnitEvent }) {
  const name = ev.counterparty || "Belirtilmemiş";
  let href: string | null = null;
  if (ev.customer_id) href = customerHref(ev.customer_id);
  else if (ev.party_id && ev.counterparty) href = `/stok/cariler?acik=${ev.party_id}`;
  return href ? (
    <Link prefetch={false} href={href}>
      {name}
    </Link>
  ) : (
    <>{name}</>
  );
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requireStokManager();
  const { id } = await params;
  if (!UUID.test(id)) notFound();

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("stock_unit_history", { p_unit: id });
  if (error) {
    if (error.code === "22023") notFound();
    console.error("[stok/cihaz] okunamadı:", error.code ?? error.message);
    return (
      <>
        <StokHead title="Cihaz geçmişi" />
        <section className="stk-pane">
          <p className="stk-empty">{loadErrorText(error)}</p>
        </section>
      </>
    );
  }
  const history = data as unknown as UnitHistory | null;
  if (!history?.unit) notFound();
  const { unit, events } = history;

  const { data: fieldData } = await supabase
    .from("stock_category_fields")
    .select("id, key, label, type, options, required, level, sort, is_active")
    .eq("category_id", unit.category_id)
    .eq("level", "unit")
    .order("sort");
  const fields = (fieldData ?? []) as FieldDef[];
  const defByKey = new Map(fields.map((f) => [f.key, f]));
  const attrs = Object.entries(unit.attrs ?? {}).filter(([, v]) => v !== null && v !== "");
  // Tanımlı alanlar sırayla, tanımı kalmamış anahtarlar sona
  attrs.sort(([a], [b]) => (defByKey.get(a)?.sort ?? 9999) - (defByKey.get(b)?.sort ?? 9999));

  // Kaynak: son geçerli alış (yoksa son alış kaydı)
  const purchases = events.filter((e) => e.kind === "purchase");
  const sourceEv = [...purchases].reverse().find((e) => e.ref_status !== "cancelled") ?? purchases[purchases.length - 1];
  const activeSales = events.filter((e) => e.kind === "sale" && e.ref_status !== "cancelled" && e.profit !== null);
  const totalProfit = activeSales.reduce((sum, e) => sum + (e.profit ?? 0), 0);

  return (
    <>
      <StokHead
        title={`${unit.brand} ${unit.model}`}
        sub={`${unit.tracking === "imei" ? "IMEI" : "Seri no"} ${unit.serial ?? "-"}`}
        actions={
          unit.status === "in_stock" ? (
            <ButtonLink href={`/stok/satis?cihaz=${unit.unit_id}`} variant="ink">
              Sat
            </ButtonLink>
          ) : null
        }
      />

      <div className="ch-ws">
        <aside className="stk-pane" aria-label="Cihaz kartı">
          <div className="ch-head">
            <span className={`ch-status ch-${unit.status}`}>{statusLabel(unit.status)}</span>
            <span className="ch-muted">{unit.category}</span>
          </div>
          <dl className="ik-facts">
            <div>
              <dt>{unit.tracking === "imei" ? "IMEI" : "Seri no"}</dt>
              <dd className="ch-mono">{unit.serial}</dd>
            </div>
            {unit.serial2 ? (
              <div>
                <dt>İkinci IMEI</dt>
                <dd className="ch-mono">{unit.serial2}</dd>
              </div>
            ) : null}
            {attrs.map(([k, v]) => {
              const text = attrText(defByKey.get(k), v);
              return text ? (
                <div key={k}>
                  <dt>{defByKey.get(k)?.label ?? k}</dt>
                  <dd>{text}</dd>
                </div>
              ) : null;
            })}
            <div>
              <dt>Son alış maliyeti</dt>
              <dd>{formatTL(unit.cost)}</dd>
            </div>
            {unit.status === "sold" && activeSales.length > 0 ? (
              <div>
                <dt>Toplam kâr</dt>
                <dd>{formatTLSigned(totalProfit)}</dd>
              </div>
            ) : null}
            {sourceEv ? (
              <div className="ch-wide">
                <dt>Kaynak</dt>
                <dd>
                  {counterpartyKind(sourceEv) ? `${counterpartyKind(sourceEv)}, ` : ""}
                  <Counterparty ev={sourceEv} />
                </dd>
              </div>
            ) : null}
          </dl>
        </aside>

        <section className="stk-pane stk-fill" aria-label="Zaman çizelgesi">
          <h2 className="stk-pane-title">Zaman çizelgesi</h2>
          <div className="stk-scroll">
            {events.length === 0 ? (
              <p className="stk-empty">Bu cihaz için kayıtlı alış ya da satış yok.</p>
            ) : (
              <ol className="ch-timeline" aria-label="Cihaz hareketleri">
                {events.map((ev, i) => {
                  const cancelledRef = (ev.kind === "purchase" || ev.kind === "sale") && ev.ref_status === "cancelled";
                  const isCancelEvent = ev.kind === "purchase_cancel" || ev.kind === "sale_cancel";
                  const day = ev.date ? formatDay(ev.date) : formatDay(ev.at.slice(0, 10));
                  const href = openRefHref(ev.ref_type === "purchase" ? "purchase" : "sale", ev.ref_id);
                  return (
                    <li key={ev.seq} className={`ch-ev ch-ev-${ev.kind}${cancelledRef ? " ch-ev-old" : ""}`}>
                      <div className="ch-ev-top">
                        <b>{eventTitle(ev, events.slice(0, i))}</b>
                        <span className="ch-muted">{day}</span>
                      </div>
                      <div className="ch-ev-body">
                        {ev.counterparty || ev.source || ev.buyer_kind ? (
                          <span>
                            {ev.kind === "sale" || ev.kind === "sale_cancel" ? "Kime" : "Kimden"}: {counterpartyKind(ev)}
                            {counterpartyKind(ev) ? ", " : ""}
                            <Counterparty ev={ev} />
                          </span>
                        ) : null}
                        {ev.amount !== null ? (
                          <span className={cancelledRef ? "ik-strike" : undefined}>
                            {ev.kind === "sale" || ev.kind === "sale_cancel" ? "Satış fiyatı" : "Alış tutarı"}: {formatTL(ev.amount)}
                            {ev.payment_method ? `, ${paymentLabel(ev.payment_method)}` : ""}
                          </span>
                        ) : null}
                        {ev.kind === "sale" && ev.profit !== null ? (
                          <span className={cancelledRef ? "ik-strike" : undefined}>Kâr: {formatTLSigned(ev.profit)}</span>
                        ) : null}
                        {isCancelEvent && ev.cancel_reason ? <span>Gerekçe: {ev.cancel_reason}</span> : null}
                        {cancelledRef ? <span className="ik-badge">Sonradan iptal edildi</span> : null}
                        <span className="ch-muted">
                          {ev.by ? `${ev.by}, ` : ""}
                          <Link prefetch={false} href={href}>
                            İşlemi aç
                          </Link>
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
        </section>
      </div>
    </>
  );
}
