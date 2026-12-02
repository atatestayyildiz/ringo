import { execSync } from "node:child_process";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";
import { loginOk, PASSWORD, uniquePhone, uniqueTag, USERS } from "./helpers";

// Alış formu (/stok/alis): müşteri hattından, tedarikçiden (IMEI'li + adetli), aynı IMEI ile ikinci alış hatası,
// ?kaynak=hat&musteri=<id> ile hazır açılış. Veri kurgusal (Luhn'lu kurgusal IMEI). Silme yok: alışlar sonda iptal edilir.

function luhnImei(): string {
  const body = Array.from({ length: 14 }, () => Math.floor(Math.random() * 10));
  body[0] = 3;
  let sum = 0;
  body.forEach((d, i) => {
    let x = d;
    if ((body.length - i) % 2 === 1) {
      x *= 2;
      if (x > 9) x -= 9;
    }
    sum += x;
  });
  return `${body.join("")}${(10 - (sum % 10)) % 10}`;
}

function statusJson() {
  const out = execSync("npx supabase status -o json", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  return JSON.parse(out.slice(out.indexOf("{")));
}
const opts = { auth: { persistSession: false, autoRefreshToken: false } };

test.describe.configure({ mode: "serial" });

const tag = uniqueTag("Al");
const brand = `Deneme ${tag}`;
const imeiHat = luhnImei();
const imeiTed = luhnImei();
const customerName = `Deneme Musteri ${tag}`;
const supplierName = `Deneme Toptan ${tag}`;
const noteTag = `e2e ${tag}`;

let admin: SupabaseClient;
let manager: SupabaseClient;
let customerId = "";

test.beforeAll(async () => {
  const j = statusJson();
  admin = createClient(j.API_URL as string, (j.SERVICE_ROLE_KEY ?? j.SECRET_KEY) as string, opts);
  manager = createClient(j.API_URL as string, (j.ANON_KEY ?? j.PUBLISHABLE_KEY) as string, opts);
  const { error: le } = await manager.auth.signInWithPassword({ email: USERS.yonetici, password: PASSWORD });
  if (le) throw new Error("yönetici girişi yapılamadı");

  const { data: t, error: te } = await admin.from("tenants").select("id").limit(1).single();
  if (te || !t) throw new Error("kiracı okunamadı");
  const { data: c, error: ce } = await admin
    .from("customers")
    .insert({ tenant_id: t.id, full_name: customerName, phone: uniquePhone(), call_status: "done" })
    .select("id")
    .single();
  if (ce || !c) throw new Error(`müşteri eklenemedi: ${ce?.message}`);
  customerId = c.id;

  const { data: cats, error: cErr } = await manager.from("stock_categories").select("id, tracking").eq("is_active", true).order("sort");
  if (cErr || !cats) throw new Error("kategoriler okunamadı");
  const imeiCat = cats.find((x) => x.tracking === "imei");
  const qtyCat = cats.find((x) => x.tracking === "qty");
  if (!imeiCat || !qtyCat) throw new Error("IMEI ve adetli aktif kategori gerekli");
  const p1 = await manager.rpc("stock_save_product", { p: { category_id: imeiCat.id, brand, model: "Seri A", attrs: {} } });
  if (p1.error) throw new Error(`kart: ${p1.error.message}`);
  const p2 = await manager.rpc("stock_save_product", { p: { category_id: qtyCat.id, brand, model: "Kilif B", attrs: {} } });
  if (p2.error) throw new Error(`kart: ${p2.error.message}`);
});

test.afterAll(async () => {
  if (manager) {
    const { data } = await manager
      .from("stock_purchases")
      .select("id")
      .eq("status", "active")
      .like("note", `%${noteTag}%`)
      .order("created_at", { ascending: false });
    for (const p of data ?? []) await manager.rpc("stock_cancel_purchase", { p_id: p.id, p_reason: "e2e temizliği" });
  }
  if (admin && customerId) await admin.from("customers").delete().eq("id", customerId);
});

const line = (page: Page, i: number) => page.getByTestId("al-line").nth(i);

async function pickCard(page: Page, i: number, model: string) {
  await line(page, i).getByLabel("Stok kartı").fill(`${brand} ${model}`);
  await page.getByRole("option", { name: new RegExp(`${brand} ${model}`) }).click();
}

test("yönetici müşteri hattından alış yapar, /stok'ta görür", async ({ page }) => {
  await loginOk(page, "yonetici");
  await page.goto("/stok/alis");
  await expect(page.getByRole("heading", { name: "Alış yap", level: 1 })).toBeVisible();

  await page.getByRole("button", { name: /Müşteri hattından/ }).click();
  await page.getByLabel("Ringo müşterisi").fill(customerName);
  await page.getByRole("option", { name: new RegExp(customerName) }).click();
  await expect(page.getByTestId("al-picked").first()).toContainText(customerName);

  await pickCard(page, 0, "Seri A");
  await line(page, 0).getByLabel("IMEI", { exact: true }).fill(imeiHat);
  await expect(line(page, 0).getByRole("status")).toHaveCount(0);
  await line(page, 0).getByLabel("Verilen nakit (TL)").fill("5.000");
  await page.getByRole("button", { name: "Vodafone" }).click();
  await page.getByLabel("Taksit toplamı (TL, isteğe bağlı)").fill("12000");
  await page.getByLabel("Taksit ayı (isteğe bağlı)").fill("12");
  await page.getByLabel("Not (isteğe bağlı)").fill(noteTag);
  await expect(page.getByTestId("al-total")).toHaveText(/5\.000/);

  await page.getByRole("button", { name: "Alışı kaydet" }).click();
  await expect(page).toHaveURL(/\/stok$/);
  await expect(page.getByText(imeiHat).first()).toBeVisible();
});

test("yönetici tedarikçiden IMEI'li ve adetli karışık alış yapar", async ({ page }) => {
  await loginOk(page, "yonetici");
  await page.goto("/stok/alis?kaynak=tedarikci");

  await page.getByLabel("Cari", { exact: true }).fill(supplierName);
  await page.getByRole("button", { name: "Yeni cari ekle" }).click();
  await page.getByLabel("Cari adı").fill(supplierName);
  await page.getByRole("button", { name: "Cariyi ekle" }).click();
  await expect(page.getByTestId("al-picked").first()).toContainText(supplierName);

  await pickCard(page, 0, "Seri A");
  await line(page, 0).getByLabel("IMEI", { exact: true }).fill(imeiTed);
  await line(page, 0).getByLabel("Birim fiyat (TL)").fill("4000");

  await page.getByRole("button", { name: "Satır ekle" }).click();
  await pickCard(page, 1, "Kilif B");
  await line(page, 1).getByLabel("Adet").fill("3");
  await line(page, 1).getByLabel("Birim fiyat (TL)").fill("0");
  await expect(line(page, 1).getByText(/0 TL/)).toBeVisible();
  await line(page, 1).getByLabel("Birim fiyat (TL)").fill("100");
  await expect(page.getByTestId("al-total")).toHaveText(/4\.300/);

  await page.getByRole("button", { name: "Kart", exact: true }).click();
  await page.getByLabel("Not (isteğe bağlı)").fill(noteTag);
  await page.getByRole("button", { name: "Alışı kaydet" }).click();
  await expect(page).toHaveURL(/\/stok$/);
});

test("aynı IMEI ile ikinci alış Türkçe hata verir", async ({ page }) => {
  await loginOk(page, "yonetici");
  await page.goto("/stok/alis?kaynak=tedarikci");
  await page.getByLabel("Cari", { exact: true }).fill(supplierName);
  await page.getByRole("option", { name: new RegExp(supplierName) }).click();
  await pickCard(page, 0, "Seri A");
  await line(page, 0).getByLabel("IMEI", { exact: true }).fill(imeiTed);
  await line(page, 0).getByLabel("Birim fiyat (TL)").fill("4000");
  await page.getByLabel("Not (isteğe bağlı)").fill(noteTag);
  await page.getByRole("button", { name: "Alışı kaydet" }).click();

  await expect(line(page, 0).getByRole("alert")).toContainText("zaten stokta");
  await expect(page).toHaveURL(/\/stok\/alis/);
});

test("?kaynak=hat&musteri=<id> müşteri seçili açar", async ({ page }) => {
  await loginOk(page, "yonetici");
  await page.goto(`/stok/alis?kaynak=hat&musteri=${customerId}`);
  await expect(page.getByTestId("al-picked").first()).toContainText(customerName);
  await expect(page.getByTestId("al-line")).toHaveCount(1);
  await expect(page.getByLabel("Verilen nakit (TL)")).toBeVisible();
});

test("çalışan /stok/alis sayfasında 404 görür", async ({ page }) => {
  await loginOk(page, "elif");
  const res = await page.goto("/stok/alis");
  expect(res?.status()).toBe(404);
});
