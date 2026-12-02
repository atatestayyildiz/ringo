import { execSync } from "node:child_process";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import { loginOk, PASSWORD, TEST_PIN, uniqueTag, USERS } from "./helpers";

// Satış formu: IMEI yazarak cihaz satışı (perakende), adetli ürün satışı (cari), stokta olmayan IMEI uyarısı,
// ?cihaz= ile açılış. Veri kurgusal (Luhn'lu kurgusal IMEI). Sonda satışlar ve alışlar iptal edilir.

function luhnImei(): string {
  const body = Array.from({ length: 14 }, () => Math.floor(Math.random() * 10));
  body[0] = 3;
  let sum = 0;
  body.forEach((d, i) => {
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
  // Başka testler paneli kilitlemiş olabilir; demo PIN'iyle açılır (kilitli değilse hata yok sayılır).
  await c.rpc("unlock_with_pin", { p_pin: TEST_PIN });
  return c;
}

test.describe.configure({ mode: "serial" });

const tag = uniqueTag("Sa");
const imeiSold = luhnImei();
const imeiOpen = luhnImei();
const imeiMissing = luhnImei();
const brand = `Deneme ${tag}`;
const qtyBrand = `Aksesuar ${tag}`;
const partyName = `Deneme Toptan ${tag}`;
const retailName = `Deneme Alici ${tag}`;
const purchaseIds: string[] = [];
let openUnitId = "";
let client: SupabaseClient;

async function product(catId: string, b: string, model: string): Promise<string> {
  const r = await client.rpc("stock_save_product", { p: { category_id: catId, brand: b, model, attrs: {} } });
  if (r.error) throw new Error(`kart: ${r.error.message}`);
  return (r.data as { id: string }).id;
}

test.beforeAll(async () => {
  client = await managerClient();
  const imeiCat = await client
    .from("stock_categories")
    .select("id")
    .eq("tracking", "imei")
    .eq("is_active", true)
    .order("sort")
    .limit(1);
  let qtyId = "";
  const qtyCat = await client
    .from("stock_categories")
    .select("id")
    .eq("tracking", "qty")
    .eq("is_active", true)
    .order("sort")
    .limit(1);
  if (qtyCat.data?.length) qtyId = qtyCat.data[0].id as string;
  else {
    const made = await client.rpc("stock_save_category", { p: { name: `Adetli ${tag}`, tracking: "qty" } });
    if (made.error) throw new Error(`kategori: ${made.error.message}`);
    qtyId = (made.data as { id: string }).id;
  }
  if (!imeiCat.data?.length) throw new Error("IMEI takipli aktif kategori gerekli");

  const party = await client.rpc("stock_save_party", { p: { kind: "firm", name: partyName } });
  if (party.error) throw new Error(`cari: ${party.error.message}`);
  const partyId = (party.data as { id: string }).id;

  const phone = await product(imeiCat.data[0].id as string, brand, "Seri S");
  const acc = await product(qtyId, qtyBrand, "Kilif");
  const buy = await client.rpc("stock_create_purchase", {
    p_header: { source: "supplier", party_id: partyId, payment_method: "cash" },
    p_lines: [
      { product_id: phone, unit_cost: 5000, serial: imeiSold },
      { product_id: phone, unit_cost: 6000, serial: imeiOpen },
      { product_id: acc, unit_cost: 100, qty: 5 },
    ],
  });
  if (buy.error) throw new Error(`alış: ${buy.error.message}`);
  purchaseIds.push((buy.data as { id: string }).id);

  const u = await client.from("stock_units").select("id").eq("serial", imeiOpen).single();
  openUnitId = u.data?.id as string;
});

test.afterAll(async () => {
  if (!client) return;
  const sales = await client
    .from("stock_sales")
    .select("id")
    .or(`retail_name.eq.${retailName},party_id.not.is.null`)
    .eq("status", "active");
  const mine = await client.from("stock_parties").select("id").eq("name", partyName);
  const partyId = mine.data?.[0]?.id as string | undefined;
  for (const s of sales.data ?? []) {
    const d = await client
      .from("stock_sales")
      .select("id, retail_name, party_id")
      .eq("id", s.id as string)
      .single();
    if (d.data?.retail_name === retailName || (partyId && d.data?.party_id === partyId)) {
      await client.rpc("stock_cancel_sale", { p_id: s.id as string, p_reason: "e2e temizliği" });
    }
  }
  for (const id of purchaseIds) await client.rpc("stock_cancel_purchase", { p_id: id, p_reason: "e2e temizliği" });
});

test("yönetici: IMEI yazarak cihaz satar (perakende), listeden düşer", async ({ page }) => {
  await loginOk(page, "yonetici");
  await page.goto("/stok/satis");
  await expect(page.getByRole("heading", { name: "Satış yap" })).toBeVisible();

  await page.getByLabel("IMEI ya da seri no").fill(imeiSold);
  const lines = page.getByRole("list", { name: "Satış satırları" });
  await expect(lines.getByText(`${brand} Seri S`)).toBeVisible();
  await expect(lines.getByText(imeiSold)).toBeVisible();
  await expect(lines).toContainText("Maliyet 5.000 TL");

  // Maliyetin altında fiyat: uyarı var, engel yok
  await lines.getByLabel("Birim fiyat (TL)").fill("4000");
  await expect(lines.getByText("Zararına satış")).toBeVisible();
  await lines.getByLabel("Birim fiyat (TL)").fill("7500");
  await expect(lines.getByText("Zararına satış")).toHaveCount(0);
  await expect(page.getByTestId("sale-total")).toHaveText("7.500 TL");
  await expect(page.getByTestId("sale-profit")).toHaveText("+2.500 TL");

  // Ödeme seçilmeden kaydedilmez
  await page.getByLabel("Ad soyad").fill(retailName);
  await page.getByRole("button", { name: "Satışı kaydet" }).click();
  await expect(page.locator(".form-error")).toContainText("Ödeme şeklini seçin");

  await page.getByRole("button", { name: "Nakit" }).click();
  await page.getByRole("button", { name: "Satışı kaydet" }).click();
  await expect(page).toHaveURL(/\/stok$/);

  // Satılan cihaz stok listesinde yok
  const list = page.getByRole("list", { name: "Stoktaki ürünler" });
  await expect(list.getByRole("link", { name: new RegExp(imeiOpen) })).toBeVisible();
  await expect(page.getByText(imeiSold)).toHaveCount(0);
});

test("yönetici: adetli ürünü cariye satar (stoktan seç)", async ({ page }) => {
  await loginOk(page, "yonetici");
  await page.goto("/stok/satis");
  await page.getByRole("button", { name: "Stoktan seç" }).click();
  const dialog = page.getByRole("dialog", { name: "Stoktan seç" });
  await dialog.getByLabel("Ara").fill(qtyBrand);
  await dialog.getByRole("button", { name: new RegExp(`${qtyBrand} Kilif`) }).click();
  await dialog.getByRole("button", { name: "Tamam" }).click();

  const lines = page.getByRole("list", { name: "Satış satırları" });
  await lines.getByLabel("Birim fiyat (TL)").fill("150");
  await lines.getByLabel("Adet").fill("9");
  await page.getByRole("button", { name: "Satışı kaydet" }).click();
  await expect(page.locator(".form-error")).toContainText("Stokta yalnız 5 adet");
  await lines.getByLabel("Adet").fill("2");
  await expect(page.getByTestId("sale-total")).toHaveText("300 TL");
  await expect(page.getByTestId("sale-profit")).toHaveText("+100 TL");

  await page.getByRole("button", { name: "Cari", exact: true }).click();
  await page.getByLabel("Cari ara").fill(partyName);
  await page
    .getByRole("list", { name: "Cariler" })
    .getByRole("button", { name: new RegExp(partyName) })
    .click();
  await page.getByRole("button", { name: "Kart" }).click();
  await page.getByRole("button", { name: "Satışı kaydet" }).click();
  await expect(page).toHaveURL(/\/stok$/);
});

test("yönetici: stokta olmayan IMEI Türkçe uyarı verir", async ({ page }) => {
  await loginOk(page, "yonetici");
  await page.goto("/stok/satis");
  await page.getByLabel("IMEI ya da seri no").fill(imeiMissing);
  await expect(page.getByRole("status").filter({ hasText: "Stokta böyle bir cihaz" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Satış satırları" })).toHaveCount(0);

  // Satılmış cihaz da eklenmez
  await page.getByLabel("IMEI ya da seri no").fill(imeiSold);
  await expect(page.getByRole("status").filter({ hasText: "Bu cihaz stokta değil" })).toBeVisible();
});

test("yönetici: ?cihaz=<id> cihazı satıra ekli açar", async ({ page }) => {
  await loginOk(page, "yonetici");
  await page.goto(`/stok/satis?cihaz=${openUnitId}`);
  const lines = page.getByRole("list", { name: "Satış satırları" });
  await expect(lines.getByText(imeiOpen)).toBeVisible();
  await expect(lines.getByText(`${brand} Seri S`)).toBeVisible();

  // Aynı cihaz ikinci satıra eklenmez
  await page.getByLabel("IMEI ya da seri no").fill(imeiOpen);
  await expect(page.getByRole("status").filter({ hasText: "zaten satırlarda" })).toBeVisible();
  await expect(lines.getByRole("listitem")).toHaveCount(1);
});

test("çalışan: /stok/satis 404", async ({ page }) => {
  await loginOk(page, "elif");
  const res = await page.goto("/stok/satis");
  expect(res?.status()).toBe(404);
});
