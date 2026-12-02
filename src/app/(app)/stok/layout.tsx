import "@/components/stok/stok-layout.css";
import { StokNav } from "@/components/stok/StokNav";
import { requireStokManager } from "@/lib/stok/guard";

/**
 * Stok kabuğu: tam genişlik çalışma alanı (stok-layout.css). Alt menü (StokNav) burada sabit, her sayfada
 * aynı yerde; sayfa kendi başlık satırını <StokHead title sub actions /> ile çizer.
 */
export default async function StokLayout({ children }: { children: React.ReactNode }) {
  // Sayfalar kendi kapısını da çağırır; stok kabuğu yönetici dışına hiç çizilmez.
  await requireStokManager();
  return (
    <div className="stk-shell">
      <StokNav />
      {children}
    </div>
  );
}
