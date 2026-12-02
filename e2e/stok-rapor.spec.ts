import { execSync } from "node:child_process";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import { loginOk, PASSWORD, TEST_PIN, uniqueTag, USERS } from "./helpers";

// Stok raporu: dönem, toplamlar (alış/satış/kâr), satış satırı, CSV dışa aktarma; çalışana kapalı.
// Veri kurgusal (Luhn'lu kurgusal IMEI). Sonda satış ve alış iptal edilir.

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

const TL = new Intl.NumberFormat("tr-TR", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const tl = (v: number | string) => `${TL.format(Number(v))} TL`;
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(new Date());

test.describe.configure({ mode: "serial" });

const tag = uniqueTag("Rp");
const imei = luhnImei();
const brand = `Deneme ${tag}`;
const partyName = `Deneme Toptan ${tag}`;
const retailName = `Deneme Alici ${tag}`;
let client: SupabaseClient;
let purchaseId = "";
let saleId = "";
let before = { sale_total: 0, purchase_total: 0, profit: 0 };

type Rep = { sale_total: number; purchase_total: number; profit: number };
async function report(): Promise<Rep> {
  const r = await client.rpc("stock_report", { p_from: today, p_to: today });
  if (r.error) throw new Error(`rapor: ${r.error.message}`);
  const d = r.data as Rep;
  return { sale_total: Number(d.sale_total), purchase_total: Number(d.purchase_total), profit: Number(d.profit) };
}

test.beforeAll(async () => {
  client = await managerClient();
  before = await report();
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
    p: { category_id: cat.data[0].id, brand, model: "Rapor R", attrs: {} },
  });
  if (prod.error) throw new Error(`kart: ${prod.error.message}`);
  const buy = await client.rpc("stock_create_purchase", {
    p_header: { source: "supplier", party_id: (party.data as { id: string }).id, payment_method: "cash" },
    p_lines: [{ product_id: (prod.data as { id: string }).id, unit_cost: 5000, serial: imei }],
  });
  if (buy.error) throw new Error(`alış: ${buy.error.message}`);
  purchaseId = (buy.data as { id: string }).id;
  const sell = await client.rpc("stock_create_sale", {
    p_header: { buyer_kind: "retail", retail_name: retailName, payment_method: "cash" },
    p_lines: [{ serial: imei, unit_price: 7500 }],
  });
  if (sell.error) throw new Error(`satış: ${sell.error.message}`);
  saleId = (sell.data as { id: string }).id;
});

test.afterAll(async () => {
  if (!client) return;
  if (saleId) await client.rpc("stock_cancel_sale", { p_id: saleId, p_reason: "e2e temizliği" });
  if (purchaseId) await client.rpc("stock_cancel_purchase", { p_id: purchaseId, p_reason: "e2e temizliği" });
});

test("yönetici: rapor toplamları ve satış satırı doğru", async ({ page }) => {
  await loginOk(page, "yonetici");
  const after = await report();
  expect(after.sale_total - before.sale_total).toBe(7500);
  expect(after.purchase_total - before.purchase_total).toBe(5000);
  expect(after.profit - before.profit).toBe(2500);

  await page.goto(`/stok/rapor?donem=ozel&bas=${today}&bit=${today}`);
  await expect(page.getByRole("heading", { name: "Stok raporu" })).toBeVisible();
  await expect(page.getByTestId("rapor-satis")).toContainText(tl(after.sale_total));
  await expect(page.getByTestId("rapor-alis")).toContainText(tl(after.purchase_total));
  await expect(page.getByTestId("rapor-kar")).toContainText(tl(after.profit));

  const row = page.getByTestId("rapor-satirlar").getByRole("row", { name: new RegExp(brand) });
  await expect(row).toContainText("5.000 TL");
  await expect(row).toContainText("7.500 TL");
  await expect(row).toContainText("+2.500 TL");
  await expect(row).toContainText(retailName);
  await expect(row.getByRole("link", { name: new RegExp(brand) })).toHaveAttribute("href", /\/stok\/cihaz\//);
});

test("yönetici: hazır dönem bağlantıları ve geçersiz aralık", async ({ page }) => {
  await loginOk(page, "yonetici");
  await page.goto("/stok/rapor");
  await expect(page.getByRole("link", { name: "Bu ay" })).toHaveAttribute("aria-current", "true");
  await page.getByRole("link", { name: "Geçen ay" }).click();
  await expect(page).toHaveURL(/donem=gecen-ay/);
  await expect(page.getByRole("link", { name: "Geçen ay" })).toHaveAttribute("aria-current", "true");
  await page.goto("/stok/rapor?donem=ozel&bas=2026-13-40&bit=x");
  await expect(page.getByRole("link", { name: "Bu ay" })).toHaveAttribute("aria-current", "true");
});

test("yönetici: dışa aktarma 200 döner ve satırı içerir", async ({ page }) => {
  await loginOk(page, "yonetici");
  const res = await page.request.get(`/api/export/stok-rapor?bas=${today}&bit=${today}`);
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toContain("text/csv");
  const text = await res.text();
  expect(text).toContain(brand);
  expect(text).toContain(imei);
});

test("çalışan: rapor sayfası 404, dışa aktarma reddedilir", async ({ page }) => {
  await loginOk(page, "elif");
  const r = await page.goto("/stok/rapor");
  expect(r?.status()).toBe(404);
  const res = await page.request.get(`/api/export/stok-rapor?bas=${today}&bit=${today}`);
  expect([401, 403]).toContain(res.status());
  expect(await res.text()).not.toContain(brand);
});
