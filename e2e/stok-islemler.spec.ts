import { execSync } from "node:child_process";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import { loginOk, PASSWORD, TEST_PIN, uniqueTag, USERS } from "./helpers";

// İşlemler, cihaz geçmişi ve sorgu sayfaları. Veri RPC ile hazırlanır (kurgusal ad, Luhn'lu kurgusal IMEI).
// Sonda kalan alışlar iptal edilir.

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
  await c.rpc("unlock_with_pin", { p_pin: TEST_PIN });
  return c;
}

test.describe.configure({ mode: "serial" });

const tag = uniqueTag("Is");
const imeiA = luhnImei();
const imeiB = luhnImei();
const brand = `Deneme ${tag}`;
const partyName = `Deneme Tedarik ${tag}`;
const retailName = `Deneme Perakende ${tag}`;
const purchaseIds: string[] = [];
let client: SupabaseClient;
let unitA = "";
let unitB = "";
let saleId = "";

test.beforeAll(async () => {
  client = await managerClient();
  const cat = await client
    .from("stock_categories")
    .select("id")
    .eq("tracking", "imei")
    .eq("is_active", true)
    .order("sort")
    .limit(1);
  if (!cat.data?.length) throw new Error("IMEI takipli aktif kategori gerekli");

  const party = await client.rpc("stock_save_party", { p: { kind: "firm", name: partyName } });
  if (party.error) throw new Error(`cari: ${party.error.message}`);
  const prod = await client.rpc("stock_save_product", {
    p: { category_id: cat.data[0].id, brand, model: "Seri I", attrs: {} },
  });
  if (prod.error) throw new Error(`kart: ${prod.error.message}`);
  const productId = (prod.data as { id: string }).id;

  const buy = await client.rpc("stock_create_purchase", {
    p_header: { source: "supplier", party_id: (party.data as { id: string }).id, payment_method: "cash" },
    p_lines: [
      { product_id: productId, unit_cost: 4000, serial: imeiA },
      { product_id: productId, unit_cost: 4500, serial: imeiB },
    ],
  });
  if (buy.error) throw new Error(`alış: ${buy.error.message}`);
  purchaseIds.push((buy.data as { id: string }).id);

  const sale = await client.rpc("stock_create_sale", {
    p_header: { buyer_kind: "retail", retail_name: retailName, payment_method: "cash" },
    p_lines: [{ serial: imeiA, unit_price: 6000 }],
  });
  if (sale.error) throw new Error(`satış: ${sale.error.message}`);
  saleId = (sale.data as { id: string }).id;

  const units = await client.from("stock_units").select("id, serial").in("serial", [imeiA, imeiB]);
  unitA = units.data?.find((u) => u.serial === imeiA)?.id as string;
  unitB = units.data?.find((u) => u.serial === imeiB)?.id as string;
});

test.afterAll(async () => {
  if (!client) return;
  if (saleId) await client.rpc("stock_cancel_sale", { p_id: saleId, p_reason: "e2e temizliği" });
  for (const id of purchaseIds) await client.rpc("stock_cancel_purchase", { p_id: id, p_reason: "e2e temizliği" });
});

test("işlemler: alış ve satış listelenir, tür süzgeci çalışır", async ({ page }) => {
  await loginOk(page, "yonetici");
  await page.goto("/stok/islemler");
  await expect(page.getByRole("heading", { name: "İşlemler" })).toBeVisible();
  const list = page.getByRole("table", { name: "İşlemler" });
  await expect(list.getByRole("button", { name: new RegExp(`Satış, ${retailName}`) })).toBeVisible();
  await expect(list.getByRole("button", { name: new RegExp(`Alış, ${partyName}`) })).toBeVisible();

  await page.goto("/stok/islemler?tur=satis");
  await expect(page.getByRole("table", { name: "İşlemler" }).getByRole("button", { name: new RegExp(partyName) })).toHaveCount(0);
  await page.goto("/stok/islemler?tur=alis&donem=bugun");
  await expect(page.getByRole("table", { name: "İşlemler" }).getByRole("button", { name: new RegExp(partyName) })).toBeVisible();
});

test("işlemler: satış ayrıntısı kâr gösterir, iptal gerekçe ister ve cihazı stoğa döndürür", async ({ page }) => {
  await loginOk(page, "yonetici");
  await page.goto("/stok/islemler");
  await page
    .getByRole("table", { name: "İşlemler" })
    .getByRole("button", { name: new RegExp(`Satış, ${retailName}`) })
    .click();
  const sheet = page.getByRole("complementary", { name: "İşlem ayrıntısı" });
  await expect(sheet.getByRole("heading", { name: "Satış ayrıntısı" })).toBeVisible();
  await expect(sheet.getByText(`${brand} Seri I`)).toBeVisible();
  await expect(sheet.getByText("+2.000 TL").first()).toBeVisible();
  await expect(sheet.getByText("Kaydeden:")).toBeVisible();

  await sheet.getByRole("button", { name: "İptal et" }).click();
  const confirm = page.getByRole("dialog", { name: "Satış iptal edilsin mi?" });
  await confirm.getByRole("button", { name: "İptal et" }).click();
  await expect(confirm.getByText("İptal gerekçesini yazın.")).toBeVisible();
  await confirm.getByLabel("İptal gerekçesi").fill("Müşteri vazgeçti");
  await confirm.getByRole("button", { name: "İptal et" }).click();
  await expect(sheet.getByText("Gerekçe: Müşteri vazgeçti")).toBeVisible();
  await sheet.getByRole("button", { name: "Kapat" }).click();
  await expect(page.getByRole("heading", { name: "Dönem özeti" })).toBeVisible();

  const row = page
    .getByRole("table", { name: "İşlemler" })
    .getByRole("row")
    .filter({ has: page.getByRole("button", { name: new RegExp(`Satış, ${retailName}`) }) });
  await expect(row.getByText("İptal", { exact: true })).toBeVisible();

  const back = await client.from("stock_units").select("status").eq("id", unitA).single();
  expect(back.data?.status).toBe("in_stock");
});

test("işlemler: sonradan işlem görmüş alışın iptali DB mesajıyla reddedilir", async ({ page }) => {
  // B cihazı satılır; alış iptali artık reddedilmeli
  const s = await client.rpc("stock_create_sale", {
    p_header: { buyer_kind: "retail", retail_name: `${retailName} B`, payment_method: "card" },
    p_lines: [{ serial: imeiB, unit_price: 5000 }],
  });
  expect(s.error).toBeNull();
  const sid = (s.data as { id: string }).id;
  try {
    await loginOk(page, "yonetici");
    await page.goto(`/stok/islemler?ac=alis:${purchaseIds[0]}`);
    const sheet = page.getByRole("complementary", { name: "İşlem ayrıntısı" });
    await expect(sheet.getByText(partyName)).toBeVisible();
    await sheet.getByRole("button", { name: "İptal et" }).click();
    const confirm = page.getByRole("dialog", { name: "Alış iptal edilsin mi?" });
    await confirm.getByLabel("İptal gerekçesi").fill("Deneme");
    await confirm.getByRole("button", { name: "İptal et" }).click();
    await expect(confirm.getByRole("alert")).toBeVisible();
    await expect(confirm.getByRole("alert")).not.toContainText("tamamlanamadı");
  } finally {
    await client.rpc("stock_cancel_sale", { p_id: sid, p_reason: "e2e temizliği" });
  }
});

test("işlemler: masaüstünde sayfa kaymaz, seçimde sağ bölme dolar; mobilde alt sayfa açılır", async ({ page }) => {
  await loginOk(page, "yonetici");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/stok/islemler");
  await expect(page.getByRole("heading", { name: "Dönem özeti" })).toBeVisible();
  await expect(page.getByText("Toplam satış")).toBeVisible();
  const row = page.getByRole("table", { name: "İşlemler" }).getByRole("button", { name: new RegExp(`Alış, ${partyName}`) });
  await row.click();
  await expect(page.getByRole("complementary", { name: "İşlem ayrıntısı" }).getByText(`${brand} Seri I`).first()).toBeVisible();
  const over = await page.evaluate(() => ({
    v: document.documentElement.scrollHeight - innerHeight,
    h: document.documentElement.scrollWidth - innerWidth,
  }));
  expect(over.v).toBeLessThanOrEqual(1);
  expect(over.h).toBeLessThanOrEqual(0);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/stok/islemler");
  await page.getByRole("table", { name: "İşlemler" }).getByRole("button", { name: new RegExp(`Alış, ${partyName}`) }).click();
  await expect(page.getByRole("dialog", { name: "Alış ayrıntısı" }).getByText(`${brand} Seri I`).first()).toBeVisible();
  const h = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(h).toBeLessThanOrEqual(0);
});

test("cihaz geçmişi: alış, satış ve iptal görünür; stoktaysa Sat düğmesi var", async ({ page }) => {
  await loginOk(page, "yonetici");
  await page.goto(`/stok/cihaz/${unitA}`);
  await expect(page.getByRole("heading", { name: `${brand} Seri I` })).toBeVisible();
  await expect(page.getByText(imeiA).first()).toBeVisible();
  await expect(page.getByText("Stokta", { exact: true })).toBeVisible();
  const tl = page.getByRole("list", { name: "Cihaz hareketleri" });
  await expect(tl.getByText("Alındı", { exact: true })).toBeVisible();
  await expect(tl.getByText("Satıldı", { exact: true })).toBeVisible();
  await expect(tl.getByText("Satış iptal edildi", { exact: true })).toBeVisible();
  await expect(tl.getByText("Gerekçe: Müşteri vazgeçti")).toBeVisible();
  await expect(tl.getByText(partyName)).toBeVisible();
  const sat = page.getByRole("link", { name: "Sat", exact: true });
  await expect(sat).toHaveAttribute("href", `/stok/satis?cihaz=${unitA}`);

  // Rastgele kimlik: 404
  const res = await page.goto("/stok/cihaz/00000000-0000-4000-8000-000000000000");
  expect(res?.status()).toBe(404);
  expect(unitB).not.toBe("");
});

test("sorgu: IMEI parçası ve cari adıyla bulunur; perakende satış iptalden sonra da aranır", async ({ page }) => {
  await loginOk(page, "yonetici");
  await page.goto(`/stok/sorgu?q=${imeiA.slice(3, 11)}`);
  const devices = page.getByRole("list", { name: "Cihazlar" });
  await expect(devices.getByRole("link", { name: new RegExp(imeiA) })).toBeVisible();
  await devices.getByRole("link", { name: new RegExp(imeiA) }).click();
  await expect(page).toHaveURL(new RegExp(`/stok/cihaz/${unitA}`));

  await page.goto(`/stok/sorgu?q=${encodeURIComponent(retailName)}`);
  const retail = page.getByRole("list", { name: "Perakende alıcılar" });
  await expect(retail.getByRole("link", { name: new RegExp(retailName) }).first()).toBeVisible();

  await page.goto(`/stok/sorgu?q=${encodeURIComponent(partyName)}`);
  await expect(page.getByRole("list", { name: "Cariler" }).getByText(partyName)).toBeVisible();

  await page.goto("/stok/sorgu?q=zzzyokboyleaday");
  await expect(page.getByText("Sonuç yok")).toBeVisible();
  await page.goto("/stok/sorgu?q=a");
  await expect(page.getByText("en az 2 karakter")).toBeVisible();
});

test("çalışan: üç sayfa da 404", async ({ page }) => {
  await loginOk(page, "elif");
  for (const url of ["/stok/islemler", `/stok/cihaz/${unitA}`, "/stok/sorgu?q=deneme"]) {
    const res = await page.goto(url);
    expect(res?.status(), url).toBe(404);
  }
});
