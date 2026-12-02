import { execSync } from "node:child_process";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import { loginOk, PASSWORD, uniqueTag, USERS } from "./helpers";

// Stok ana sayfası: sayı kartları, stoktakiler, stok kartı ekleme, çalışanda 404.
// Veri kurgusal: Luhn'lu kurgusal IMEI, kurgusal marka ve cari. Silme olmadığı için alış, sonda iptal edilir.

function luhnImei(): string {
  const body = Array.from({ length: 14 }, () => Math.floor(Math.random() * 10));
  body[0] = 3; // sahte ama biçimce geçerli TAC
  let sum = 0;
  body.forEach((d, i) => {
    // 15. hane eklenecek; sondan sayınca gövdenin son hanesi çiftlenir
    const fromRight = body.length - i;
    let x = d;
    if (fromRight % 2 === 1) {
      x *= 2;
      if (x > 9) x -= 9;
    }
    sum += x;
  });
  return `${body.join("")}${(10 - (sum % 10)) % 10}`;
}

async function managerClient(): Promise<SupabaseClient> {
  const out = execSync("npx supabase status -o json", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  const j = JSON.parse(out.slice(out.indexOf("{")));
  const c = createClient(j.API_URL as string, (j.ANON_KEY ?? j.PUBLISHABLE_KEY) as string, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await c.auth.signInWithPassword({ email: USERS.yonetici, password: PASSWORD });
  if (error) throw new Error("yönetici girişi yapılamadı");
  return c;
}

test.describe.configure({ mode: "serial" });

const tag = uniqueTag("Dn");
const imei = luhnImei();
const brand = `Deneme ${tag}`;
const partyName = `Deneme Toptan ${tag}`;
let purchaseId = "";
let client: SupabaseClient;

test.beforeAll(async () => {
  client = await managerClient();
  const { data: cats, error: cErr } = await client.from("stock_categories").select("id, name, tracking").eq("tracking", "imei").eq("is_active", true).order("sort").limit(1);
  if (cErr || !cats?.length) throw new Error("IMEI takipli aktif kategori yok");
  const catId = cats[0].id as string;
  const prod = await client.rpc("stock_save_product", { p: { category_id: catId, brand, model: "Seri A", attrs: {} } });
  if (prod.error) throw new Error(`kart: ${prod.error.message}`);
  const party = await client.rpc("stock_save_party", { p: { kind: "firm", name: partyName } });
  if (party.error) throw new Error(`cari: ${party.error.message}`);
  const purchase = await client.rpc("stock_create_purchase", {
    p_header: { source: "supplier", party_id: (party.data as { id: string }).id, payment_method: "cash" },
    p_lines: [{ product_id: (prod.data as { id: string }).id, unit_cost: 4321, serial: imei }],
  });
  if (purchase.error) throw new Error(`alış: ${purchase.error.message}`);
  purchaseId = (purchase.data as { id: string }).id;
});

test.afterAll(async () => {
  if (client && purchaseId) await client.rpc("stock_cancel_purchase", { p_id: purchaseId, p_reason: "e2e temizliği" });
});

test("yönetici: sayı kartları, stoktaki cihaz, bağlantılar", async ({ page }) => {
  await loginOk(page, "yonetici");
  await page.goto("/stok");
  await expect(page.getByRole("heading", { name: "Stok", exact: true })).toBeVisible();

  for (const label of ["Stoktaki cihaz", "Stok değeri", "Bu ay kâr"]) {
    await expect(page.locator(".stk-kpi", { has: page.getByText(label, { exact: true }) })).toBeVisible();
  }
  const main = page.getByRole("main");
  await expect(main.getByRole("link", { name: "Alış yap" }).first()).toHaveAttribute("href", "/stok/alis");
  await expect(main.getByRole("link", { name: "Satış yap" })).toHaveAttribute("href", "/stok/satis");
  await expect(main.getByRole("link", { name: "Ayarlar" })).toHaveAttribute("href", "/stok/ayarlar");
  await expect(main.getByRole("link", { name: "Cariler" })).toHaveAttribute("href", "/stok/cariler");

  // Sorgu kutusu /stok/sorgu?q= adresine gider (sayfa sonraki şeritte; yalnız adres denetlenir)
  const form = page.getByRole("search");
  await expect(form).toHaveAttribute("action", "/stok/sorgu");

  // Stoktakiler: kurgusal cihaz, IMEI, maliyet, kaynak adı
  const row = page.getByRole("table", { name: "Stoktaki ürünler" }).getByRole("row", { name: new RegExp(imei) });
  await expect(row).toBeVisible();
  await expect(row).toContainText(`${brand} Seri A`);
  await expect(row).toContainText("4.321 TL");
  await expect(row).toContainText(partyName);
  await expect(row.getByRole("link", { name: `${brand} Seri A`, exact: true })).toHaveAttribute("href", /\/stok\/cihaz\/[0-9a-f-]{36}$/);
  await expect(row.getByRole("link", { name: `${brand} Seri A sat` })).toHaveAttribute("href", /\/stok\/satis\?cihaz=[0-9a-f-]{36}$/);

  // Yerel arama: IMEI ile anında süzer
  const local = page.getByRole("searchbox", { name: "IMEI, ad veya telefon ara" });
  await local.fill(imei);
  await expect(page.getByRole("table", { name: "Stoktaki ürünler" }).getByRole("row")).toHaveCount(2);
  await local.fill("");

  // Masaüstünde sayfa dikey kaymaz, liste kendi içinde kayar
  const fits = await page.evaluate(() => (document.scrollingElement?.scrollHeight ?? 0) <= window.innerHeight + 2);
  expect(fits).toBe(true);

  // Kategori hapı süzer
  const pills = page.getByRole("navigation", { name: "Kategori süzgeci" });
  await expect(pills.getByRole("link", { name: /^Tümü/ })).toHaveAttribute("aria-current", "true");
});

test("yönetici: stok kartı ekler ve listede görür", async ({ page }) => {
  await loginOk(page, "yonetici");
  await page.goto("/stok?sekme=kartlar");
  await page.getByRole("button", { name: "Stok kartı ekle" }).click();
  const dialog = page.getByRole("dialog", { name: "Stok kartı ekle" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Marka").fill(`Deneme Marka ${tag}`);
  await dialog.getByLabel("Model").fill("X1");
  await dialog.getByRole("button", { name: "Kaydet" }).click();
  await expect(dialog).toBeHidden();
  const list = page.getByRole("table", { name: "Stok kartları" });
  // Liste kalabalık ve sayfalı: önce arama ile daralt
  await page.getByRole("searchbox", { name: "IMEI, ad veya telefon ara" }).fill(`Deneme Marka ${tag}`);
  await expect(list.getByRole("row", { name: new RegExp(`Deneme Marka ${tag} X1`) }).first()).toBeVisible();

  // Aynı kart ikinci kez eklenemez: Türkçe mesaj, ham hata yok
  await page.getByRole("button", { name: "Stok kartı ekle" }).click();
  const again = page.getByRole("dialog", { name: "Stok kartı ekle" });
  await again.getByLabel("Marka").fill(`Deneme Marka ${tag}`);
  await again.getByLabel("Model").fill("X1");
  await again.getByRole("button", { name: "Kaydet" }).click();
  await expect(again.getByRole("alert")).toContainText("zaten var");
  await again.getByRole("button", { name: "Vazgeç" }).click();

  // Düzenle: pasife al
  await list.getByRole("row", { name: new RegExp(`Deneme Marka ${tag} X1`) }).click();
  const edit = page.getByRole("dialog", { name: "Stok kartını düzenle" });
  await edit.getByRole("switch", { name: "Aktif" }).uncheck({ force: true });
  await edit.getByRole("button", { name: "Kaydet" }).click();
  await expect(edit).toBeHidden();
  await expect(list.getByRole("row", { name: new RegExp(`Deneme Marka ${tag} X1`) })).toContainText("Pasif");
});

test("yönetici: stok kartı arama süzgeci Türkçe büyük-küçük duyarsız çalışır", async ({ page }) => {
  await loginOk(page, "yonetici");
  await page.goto("/stok?sekme=kartlar");
  const list = page.getByRole("table", { name: "Stok kartları" });
  const search = page.getByRole("searchbox", { name: "IMEI, ad veya telefon ara" });
  await search.fill(brand.toLocaleUpperCase("tr"));
  await expect(list.locator("tbody tr")).toHaveCount(1);
  await expect(list).toContainText(brand);
  await expect(list).toContainText("Seri A");
  await search.fill(`yok-${tag}-yok`);
  await expect(page.getByText("Süzgece uyan stok kartı yok.")).toBeVisible();
});

test("yönetici: kullanılmamış kartı siler", async ({ page }) => {
  const delBrand = `Silinecek ${tag}`;
  const cats = await client.from("stock_categories").select("id").eq("is_active", true).order("sort").limit(1);
  const made = await client.rpc("stock_save_product", { p: { category_id: cats.data?.[0]?.id, brand: delBrand, model: "S1", attrs: {} } });
  expect(made.error).toBeNull();
  await loginOk(page, "yonetici");
  await page.goto("/stok?sekme=kartlar");
  await page.getByRole("searchbox", { name: "IMEI, ad veya telefon ara" }).fill(delBrand);
  const list = page.getByRole("table", { name: "Stok kartları" });
  await list.getByRole("button", { name: `${delBrand} S1 kartını sil` }).click();
  const dialog = page.getByRole("dialog", { name: "Stok kartını sil" });
  await expect(dialog).toContainText(`${delBrand} S1 kartı silinsin mi? Bu işlem geri alınamaz.`);
  await dialog.getByRole("button", { name: "Sil", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Süzgece uyan stok kartı yok.")).toBeVisible();
});

test("yönetici: alışta kullanılmış kart silinemez, Türkçe mesaj görünür", async ({ page }) => {
  await loginOk(page, "yonetici");
  await page.goto("/stok?sekme=kartlar");
  await page.getByRole("searchbox", { name: "IMEI, ad veya telefon ara" }).fill(brand);
  const list = page.getByRole("table", { name: "Stok kartları" });
  await list.getByRole("button", { name: `${brand} Seri A kartını sil` }).click();
  const dialog = page.getByRole("dialog", { name: "Stok kartını sil" });
  await dialog.getByRole("button", { name: "Sil", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("silinemez");
  await dialog.getByRole("button", { name: "Vazgeç" }).click();
  await expect(list).toContainText(brand);
});

test("çalışan: /stok 404", async ({ page }) => {
  await loginOk(page, "elif");
  const res = await page.goto("/stok");
  expect(res?.status()).toBe(404);
});
