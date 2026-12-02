import "@/components/stok/stok-layout.css";
import { requireStokManager } from "@/lib/stok/guard";

/**
 * Stok kabuğu: tam genişlik çalışma alanı (stok-layout.css). Alt menü (StokNav) her sayfanın tek satır
 * başlığında (.stk-head) sayfanın kendisi tarafından çizilir: <StokHead title=... sub=... actions=... />.
 */
export default async function StokLayout({ children }: { children: React.ReactNode }) {
  // Sayfalar kendi kapısını da çağırır; stok kabuğu yönetici dışına hiç çizilmez.
  await requireStokManager();
  return <div className="stk-shell">{children}</div>;
}
