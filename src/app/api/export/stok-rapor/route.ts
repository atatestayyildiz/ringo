import { NextResponse, type NextRequest } from "next/server";
import { csvDate, toCsv, type CsvCell } from "@/lib/csv";
import { toUserMessage } from "@/lib/errors";
import { dayKey } from "@/lib/format";
import { resolvePeriod } from "@/components/stok/rapor/period";
import type { Report } from "@/components/stok/rapor/types";
import { sourceLabel } from "@/lib/stok/format";
import { authorizeExport, csvResponse } from "../_auth";

export const dynamic = "force-dynamic";

/** Stok raporu CSV: dönemdeki satış satırları. Yalnız yönetici (route + DB). */
export async function GET(req: NextRequest) {
  const auth = await authorizeExport((m) => m.role === "manager", "Stok raporu yalnız yöneticiye açık.");
  if (!auth.ok) return auth.response;
  const { supabase } = auth;

  const sp = req.nextUrl.searchParams;
  const period = resolvePeriod({ donem: "ozel", bas: sp.get("bas") ?? "", bit: sp.get("bit") ?? "" }, dayKey(new Date()));

  const { data, error } = await supabase.rpc("stock_report", { p_from: period.from, p_to: period.to });
  if (error) {
    const status = error.code === "42501" ? 403 : 500;
    return NextResponse.json({ error: toUserMessage(error) }, { status });
  }
  const report = data as unknown as Report;
  const lines = report.lines ?? [];

  const header: CsvCell[] = ["Tarih", "Kategori", "Marka", "Model", "IMEI / Seri", "Adet", "Alış (birim)", "Satış (birim)", "Kâr", "Kaynak", "Alıcı"];
  const body: CsvCell[][] = lines.map((l) => [
    csvDate(l.sold_on),
    l.category,
    l.brand,
    l.model,
    l.serial ?? "",
    l.qty,
    Number(l.unit_cost),
    Number(l.unit_price),
    Number(l.profit),
    sourceLabel(l.source),
    l.buyer ?? "",
  ]);

  const { error: logError } = await supabase.rpc("log_export", {
    p_kind: "stok-rapor",
    p_rows: lines.length,
    p_filters: { bas: period.from, bit: period.to },
  });
  if (logError) return NextResponse.json({ error: toUserMessage(logError) }, { status: 500 });

  return csvResponse(toCsv([header, ...body]), `stok-rapor-${period.from}-${period.to}.csv`);
}
