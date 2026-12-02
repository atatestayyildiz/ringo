import Link from "next/link";
import { StokAyarlar } from "@/components/stok/ayarlar/StokAyarlar";
import type { CategoryRow, FieldRow } from "@/components/stok/ayarlar/shared";
import { Card, EmptyState } from "@/components/ui";
import { loadErrorText } from "@/lib/errors";
import { requireStokManager } from "@/lib/stok/guard";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Stok ayarları" };

export default async function Page() {
  await requireStokManager();
  const supabase = await createClient();
  const [catRes, fieldRes] = await Promise.all([
    supabase.from("stock_categories").select("id, name, tracking, sort, is_active").order("sort").order("name"),
    supabase
      .from("stock_category_fields")
      .select("id, category_id, label, type, level, options, required, sort, is_active")
      .order("sort")
      .order("label"),
  ]);

  const err = catRes.error ?? fieldRes.error;
  if (err) {
    console.error("[stok/ayarlar] okunamadı:", err.code ?? err.message);
    return (
      <>
        <div className="page-head">
          <h1>Stok ayarları</h1>
        </div>
        <Card>
          <EmptyState title="Ayarlar yüklenemedi">{loadErrorText(err)}</EmptyState>
        </Card>
      </>
    );
  }

  return (
    <>
      <div className="page-head">
        <h1>Stok ayarları</h1>
        <p>
          Kategorileri ve her kategorinin ek alanlarını düzenleyin.{" "}
          <Link prefetch={false} href="/stok">
            Stoka dön
          </Link>
        </p>
      </div>
      <StokAyarlar categories={(catRes.data ?? []) as CategoryRow[]} fields={(fieldRes.data ?? []) as FieldRow[]} />
    </>
  );
}
