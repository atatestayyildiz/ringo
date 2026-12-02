import Link from "next/link";
import { AlisForm } from "@/components/stok/alis/AlisForm";
import type { AlisCategory, AlisCustomer, AlisParty, AlisProduct, FieldDef } from "@/components/stok/alis/shared";
import { todayIstanbul } from "@/components/stok/alis/shared";
import { Card, EmptyState } from "@/components/ui";
import { loadErrorText } from "@/lib/errors";
import { requireStokManager } from "@/lib/stok/guard";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Alış yap" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function Page({ searchParams }: { searchParams: Promise<SP> }) {
  await requireStokManager();
  const sp = await searchParams;
  const musteriId = UUID.test(one(sp.musteri)) ? one(sp.musteri) : "";
  const kaynakParam = one(sp.kaynak);

  const supabase = await createClient();
  const [catRes, prodRes, fieldRes, partyRes, custRes] = await Promise.all([
    supabase.from("stock_categories").select("id, name, tracking").eq("is_active", true).order("sort").order("name"),
    supabase
      .from("stock_products")
      .select("id, category_id, brand, model")
      .eq("is_active", true)
      .order("brand_norm")
      .order("model_norm")
      .limit(1000),
    supabase
      .from("stock_category_fields")
      .select("id, category_id, key, label, type, options, required, level, sort, is_active")
      .eq("is_active", true)
      .order("sort"),
    supabase
      .from("stock_parties")
      .select("id, name, phone, kind")
      .eq("is_active", true)
      .order("name_norm")
      .limit(500),
    musteriId
      ? supabase.from("customers").select("id, full_name, phone").eq("id", musteriId).maybeSingle()
      : Promise.resolve(null),
  ]);

  const head = (
    <div className="page-head">
      <h1>Alış yap</h1>
      <p>
        Cihazın nereden geldiğini seçin; kayıt tek seferde yapılır.{" "}
        <Link prefetch={false} href="/stok">
          Stoka dön
        </Link>
      </p>
    </div>
  );

  const failed = catRes.error || prodRes.error || fieldRes.error || partyRes.error;
  if (failed) {
    return (
      <>
        {head}
        <Card>
          <EmptyState title="Form yüklenemedi">{loadErrorText(failed)}</EmptyState>
        </Card>
      </>
    );
  }

  const categories = (catRes.data ?? []) as AlisCategory[];
  if (categories.length === 0) {
    return (
      <>
        {head}
        <Card>
          <EmptyState
            title="Henüz kategori yok"
            action={
              <Link prefetch={false} href="/stok/ayarlar" className="btn btn-brand">
                Stok ayarlarına git
              </Link>
            }
          >
            Önce Stok ayarlarından kategori ekleyin.
          </EmptyState>
        </Card>
      </>
    );
  }

  const customer = (custRes && !custRes.error ? custRes.data : null) as AlisCustomer | null;
  const initialSource = kaynakParam === "hat" || customer ? "line" : kaynakParam === "tedarikci" ? "supplier" : null;

  return (
    <>
      {head}
      <AlisForm
        categories={categories}
        products={(prodRes.data ?? []) as AlisProduct[]}
        fields={(fieldRes.data ?? []) as unknown as FieldDef[]}
        parties={(partyRes.data ?? []) as AlisParty[]}
        today={todayIstanbul()}
        initialSource={initialSource}
        initialCustomer={customer}
      />
    </>
  );
}
