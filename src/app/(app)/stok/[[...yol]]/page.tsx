import { redirect } from "next/navigation";

/** Stok modülü kaldırıldı (spec-cihaz-talebi karar 1); eski adresler Cihaz taleplerine gider. */
export default function EskiStok() {
  redirect("/cihazlar");
}
