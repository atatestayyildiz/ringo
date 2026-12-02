import "server-only";
import { notFound } from "next/navigation";
import { getSessionContext } from "@/lib/session";

/**
 * Stok modülü yalnız yönetici (docs/spec-stok.md karar 1). İzin anahtarı ya da bayrak yok.
 * Yönetici değilse sayfa yokmuş gibi 404. Asıl koruma DB'de (RLS + RPC), bu yalnız arayüz kapısı.
 */
export async function requireStokManager() {
  const ctx = await getSessionContext();
  if (ctx.member.role !== "manager") notFound();
  return ctx;
}
