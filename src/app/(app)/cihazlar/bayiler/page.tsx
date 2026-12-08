import { BayiListe } from "@/components/cihaz/bayiler/BayiListe";
import type { DealerRow } from "@/components/cihaz/bayiler/shared";
import { Card, EmptyState } from "@/components/ui";
import { loadErrorText } from "@/lib/errors";
import { getSessionContext } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Bayiler" };

export default async function Page() {
  await getSessionContext();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("device_dealers")
    .select("id, name, phone, note, is_active")
    .order("is_active", { ascending: false })
    .order("name");

  if (error) {
    console.error("[cihazlar/bayiler] okunamadı:", error.code ?? error.message);
    return (
      <Card>
        <EmptyState title="Bayiler yüklenemedi">{loadErrorText(error)}</EmptyState>
      </Card>
    );
  }
  return <BayiListe dealers={(data ?? []) as DealerRow[]} />;
}
