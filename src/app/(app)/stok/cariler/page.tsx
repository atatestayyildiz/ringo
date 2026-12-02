import Link from "next/link";
import { CariListe } from "@/components/stok/cariler/CariListe";
import type { PartyRow } from "@/components/stok/cariler/shared";
import { Card, EmptyState } from "@/components/ui";
import { loadErrorText } from "@/lib/errors";
import { requireStokManager } from "@/lib/stok/guard";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Cariler" };

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/** PostgREST or() filtresini bozan karakterleri ve ilike joker karakterlerini temizler. */
function cleanTerm(s: string): string {
  return s.replace(/[,()\\"%*_:]/g, " ").replace(/\s+/g, " ").trim();
}

const LIMIT = 200;

export default async function Page({ searchParams }: { searchParams: Promise<SP> }) {
  await requireStokManager();
  const sp = await searchParams;
  const q = cleanTerm(one(sp.q));
  const supabase = await createClient();

  let query = supabase
    .from("stock_parties")
    .select("id, kind, name, phone, note, is_active")
    .order("is_active", { ascending: false })
    .order("name_norm")
    .limit(LIMIT + 1);
  if (q) {
    const digits = q.replace(/\D/g, "");
    const parts = [`name.ilike.%${q}%`];
    if (digits.length >= 3) parts.push(`phone.ilike.%${digits}%`);
    query = query.or(parts.join(","));
  }
  const { data, error } = await query;

  if (error) {
    console.error("[stok/cariler] okunamadı:", error.code ?? error.message);
    return (
      <>
        <div className="page-head">
          <h1>Cariler</h1>
        </div>
        <Card>
          <EmptyState title="Cariler yüklenemedi">{loadErrorText(error)}</EmptyState>
        </Card>
      </>
    );
  }

  const rows = (data ?? []) as PartyRow[];
  const more = rows.length > LIMIT;

  return (
    <>
      <div className="page-head">
        <h1>Cariler</h1>
        <p>
          Tedarikçi ve toptan alıcılar tek listede. Bir cari hem satabilir hem alabilir.{" "}
          <Link prefetch={false} href="/stok">
            Stoka dön
          </Link>
        </p>
      </div>
      <CariListe parties={more ? rows.slice(0, LIMIT) : rows} q={q} more={more} />
    </>
  );
}
