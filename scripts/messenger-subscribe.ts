// Sayfayı Messenger alanlarına (messages, message_echoes) abone eder; mevcut alanlar (leadgen vb.) korunur.
// Kullanım (Node 24, tür soyma yerleşik):
//   node --env-file=.env.deploy scripts/messenger-subscribe.ts            # yalnız mevcut durumu yazar (kuru çalışma)
//   node --env-file=.env.deploy scripts/messenger-subscribe.ts --apply    # aboneliği günceller
// Ortam: META_ACCESS_TOKEN (sistem kullanıcısı), META_PAGE_ID; isteğe bağlı META_APP_ID, META_GRAPH_VERSION.
// Anahtar değerleri yazdırılmaz.

export {};

const APPLY = process.argv.includes("--apply");
const WANT = ["messages", "message_echoes"];
const BASE = "https://graph.facebook.com";

const token = process.env.META_ACCESS_TOKEN?.trim();
const pageId = process.env.META_PAGE_ID?.trim();
const appId = process.env.META_APP_ID?.trim();
const version = process.env.META_GRAPH_VERSION?.trim() || "v23.0";
if (!token || !pageId) {
  console.error("META_ACCESS_TOKEN ve META_PAGE_ID tanımlı olmalı.");
  process.exit(2);
}

async function graph<T>(path: string, tok: string, method: "GET" | "POST" = "GET", params: Record<string, string> = {}): Promise<T> {
  const qs = method === "GET" && Object.keys(params).length ? `?${new URLSearchParams(params)}` : "";
  const res = await fetch(`${BASE}/${version}/${path}${qs}`, {
    method,
    headers: { authorization: `Bearer ${tok}`, ...(method === "POST" ? { "content-type": "application/x-www-form-urlencoded" } : {}) },
    body: method === "POST" ? new URLSearchParams(params).toString() : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await res.json().catch(() => null)) as { error?: { code?: number } } | null;
  if (!res.ok) {
    console.error(`Graph hatası: HTTP ${res.status}${json?.error?.code ? `, kod ${json.error.code}` : ""} (${method} ${path.split("/").pop()})`);
    process.exit(1);
  }
  return json as T;
}

type App = { id?: string; name?: string; subscribed_fields?: string[] };

const page = await graph<{ access_token?: string }>(encodeURIComponent(pageId), token, "GET", { fields: "access_token" });
if (!page.access_token) {
  console.error("Sayfa erişim anahtarı alınamadı (yetki).");
  process.exit(1);
}
const pageTok = page.access_token;

const subs = await graph<{ data?: App[] }>(`${encodeURIComponent(pageId)}/subscribed_apps`, pageTok);
const apps = subs.data ?? [];
console.log("Abone uygulamalar:", apps.map((a) => `${a.name ?? "?"} (${a.id ?? "?"}): ${(a.subscribed_fields ?? []).join(",")}`).join(" | ") || "yok");

// POST, çağıran anahtarın uygulaması için alan listesini DEĞİŞTİRİR (birleştirmez); bu yüzden mevcut alanlar eklenir.
const ours = appId ? apps.filter((a) => a.id === appId) : apps.filter((a) => (a.subscribed_fields ?? []).includes("leadgen"));
if (ours.length !== 1) {
  console.error(appId ? "META_APP_ID abonelikler arasında yok." : "Uygulama tek anlamlı belirlenemedi; META_APP_ID tanımlayıp tekrar çalıştırın.");
  process.exit(1);
}
const existing = ours[0].subscribed_fields ?? [];
const next = [...new Set([...existing, ...WANT])];
console.log("Mevcut alanlar:", existing.join(",") || "yok");
console.log("Yeni alanlar:  ", next.join(","));

if (next.length === existing.length) {
  console.log("Zaten abone; değişiklik gerekmiyor.");
} else if (!APPLY) {
  console.log("Kuru çalışma: uygulamak için --apply ekleyin.");
} else {
  await graph(`${encodeURIComponent(pageId)}/subscribed_apps`, pageTok, "POST", { subscribed_fields: next.join(",") });
  console.log("Abonelik güncellendi.");
}
