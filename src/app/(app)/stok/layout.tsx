import { StokNav } from "@/components/stok/StokNav";
import { requireStokManager } from "@/lib/stok/guard";

export default async function StokLayout({ children }: { children: React.ReactNode }) {
  // Sayfalar kendi kapısını da çağırır; menü de yönetici dışına hiç çizilmez.
  await requireStokManager();
  return (
    <>
      <StokNav />
      {children}
    </>
  );
}
