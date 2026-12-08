import { execSync } from "node:child_process";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Ringo'da yenilikler penceresi (aria-modal) tüm girişlerde çıkar ve diğer akış testlerini engeller.
// Bu yüzden koşu başında tüm üyelerin güncel notu "okudum" kaydı eklenir (seed'e dokunulmaz).
// Pencerenin kendisi e2e/yenilikler.spec.ts'te sınanır (orada kişinin kaydı silinip sonda geri eklenir).
export const NOTE_ID = "2026-12-08";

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

// Seed'deki demo yetkileri (supabase/seed.sql). Yarıda kalan bir test yetkiyi açık, açık unutulan bir
// tarayıcı sekmesi de paneli kilitli bırakabilir (kilit üye bazındadır); ikisi de sonraki koşuyu düşürür.
const DEMO_PERMISSIONS: Record<string, Record<string, boolean>> = {
  "bbbbbbbb-0000-4000-8000-000000000001": {},
  "bbbbbbbb-0000-4000-8000-000000000002": { import_customers: true, view_reports: true, view_team: true },
  "bbbbbbbb-0000-4000-8000-000000000003": {},
  "bbbbbbbb-0000-4000-8000-000000000004": {},
};

async function resetDemoMembers(admin: SupabaseClient) {
  for (const [id, permissions] of Object.entries(DEMO_PERMISSIONS)) {
    const { error } = await admin.from("members").update({ permissions, locked_at: null, pin_failed: 0 }).eq("id", id);
    if (error) throw new Error("demo üyeler sıfırlanamadı");
  }
}

export default async function globalSetup() {
  const admin = adminClient();
  await resetDemoMembers(admin);
  await markAllRead(admin);
}
