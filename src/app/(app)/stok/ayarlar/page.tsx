import { StokAyarlar } from "@/components/stok/ayarlar/StokAyarlar";
import type { CategoryRow, FieldRow } from "@/components/stok/ayarlar/shared";
import { StokHead } from "@/components/stok/StokHead";
import { Card, EmptyState } from "@/components/ui";
import { loadErrorText } from "@/lib/errors";
import { requireStokManager } from "@/lib/stok/guard";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Stok ayarları" };

export default async function Page() {
  await requireStokManager();
  const supabase = await createClient();
  const [catRes, fieldRes, prodRes] = await Promise.all([
    supabase.from("stock_categories").select("id, name, tracking, sort, is_active").order("sort").order("name"),
    supabase
      .from("stock_category_fields")
      .select("id, category_id, label, type, level, options, required, sort, is_active")
      .order("sort")
      .order("label"),
    supabase.from("stock_products").select("category_id").limit(5000),
  ]);

  const err = catRes.error ?? fieldRes.error ?? prodRes.error;
  if (err) {
    console.error("[stok/ayarlar] okunamadı:", err.code ?? err.message);
    return (
      <>
        <StokHead title="Stok ayarları" />
        <Card>
          <EmptyState title="Ayarlar yüklenemedi">{loadErrorText(err)}</EmptyState>
        </Card>
      </>
    );
  }

  const productCounts: Record<string, number> = {};
  for (const r of prodRes.data ?? []) productCounts[r.category_id] = (productCounts[r.category_id] ?? 0) + 1;

  return (
    <StokAyarlar
      categories={(catRes.data ?? []) as CategoryRow[]}
      fields={(fieldRes.data ?? []) as FieldRow[]}
      productCounts={productCounts}
    />
  );
}
