import { execSync } from "node:child_process";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Ringo'da yenilikler penceresi (aria-modal) tüm girişlerde çıkar ve diğer akış testlerini engeller.
// Bu yüzden koşu başında tüm üyelerin güncel notu "okudum" kaydı eklenir (seed'e dokunulmaz).
// Pencerenin kendisi e2e/yenilikler.spec.ts'te sınanır (orada kişinin kaydı silinip sonda geri eklenir).
export const NOTE_ID = "2026-12-03";

export function adminClient(): SupabaseClient {
  const out = execSync("npx supabase status -o json", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  const j = JSON.parse(out.slice(out.indexOf("{")));
  return createClient(j.API_URL as string, (j.SERVICE_ROLE_KEY ?? j.SECRET_KEY) as string, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function markAllRead(admin: SupabaseClient) {
  const { data, error } = await admin.from("members").select("id, tenant_id");
  if (error) throw new Error("üyeler okunamadı");
  const rows = (data ?? []).map((m) => ({ tenant_id: m.tenant_id, member_id: m.id, note_id: NOTE_ID }));
  if (!rows.length) return;
  const { error: e2 } = await admin.from("release_note_reads").upsert(rows, { onConflict: "tenant_id,member_id,note_id", ignoreDuplicates: true });
  if (e2) throw new Error("okundu kayıtları yazılamadı");
}

export default async function globalSetup() {
  await markAllRead(adminClient());
}
