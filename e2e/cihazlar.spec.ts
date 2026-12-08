import { execSync } from "node:child_process";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";
import { freshPage, loginOk, uniquePhone, uniqueTag } from "./helpers";

// Cihaz talepleri (/cihazlar): talep aç (IMEI'siz) -> "IMEI bekleniyor" -> Geldi penceresinde IMEI -> Gelen hapı;
// iptal gerekçeyle; çalışan "geri al" görmez, yönetici görür; geciken hapı sayılı. Veri kurgusal (Luhn'lu kurgusal IMEI).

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

function daysAgo(n: number): string {
  const d = new Date(Date.now() - n * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

test.describe.configure({ mode: "serial" });

const tag = uniqueTag("Cz");
const dealerName = `Deneme Bayi ${tag}`;
const c1 = { name: `Deneme Musteri ${tag}a`, phone: uniquePhone() };
const c2 = { name: `Deneme Musteri ${tag}b`, phone: uniquePhone() };
const model1 = `Model ${tag}a`;
const model2 = `Model ${tag}b`;
const imei1 = luhnImei();

let admin: SupabaseClient;
let tenantId = "";

test.beforeAll(async () => {
  const j = statusJson();
  admin = createClient(j.API_URL as string, (j.SERVICE_ROLE_KEY ?? j.SECRET_KEY) as string, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: t, error: te } = await admin.from("tenants").select("id").limit(1).single();
  if (te || !t) throw new Error("kiracı okunamadı");
  tenantId = t.id;
  for (const c of [c1, c2]) {
    const { error } = await admin.from("customers").insert({ tenant_id: tenantId, full_name: c.name, phone: c.phone, call_status: "done" });
    if (error) throw new Error(`müşteri eklenemedi: ${error.message}`);
  }
});

test.afterAll(async () => {
  // Temizlik en iyi çabayla: talepler, bayi, müşteriler.
  try {
    await admin.from("device_requests").delete().like("customer_name", `%${tag}%`);
    await admin.from("device_dealers").delete().like("name", `%${tag}%`);
    await admin.from("customers").delete().like("full_name", `%${tag}%`);
  } catch {
    /* yoksay */
  }
});

async function openNew(page: Page) {
  await page.getByRole("button", { name: "Yeni talep" }).first().click();
  const dlg = page.getByRole("dialog", { name: "Yeni talep" });
  await expect(dlg).toBeVisible();
  return dlg;
}

async function pickCustomer(dlg: ReturnType<Page["getByRole"]>, query: string, name: string) {
  await dlg.getByLabel("Müşteri ara").fill(query);
  await dlg.getByRole("button", { name: new RegExp(name) }).click();
}

test("yönetici: IMEI'siz talep, IMEI bekleniyor, Geldi penceresinde IMEI, Gelen hapı", async ({ page }) => {
  await loginOk(page, "yonetici");
  await page.goto("/cihazlar");
  await expect(page.getByRole("heading", { name: "Cihaz talepleri" })).toBeVisible();

  const dlg = await openNew(page);
  await pickCustomer(dlg, tag, c1.name);
  await dlg.getByRole("button", { name: "Turkcell" }).click();
  await dlg.getByLabel("Marka").fill("Deneme");
  await dlg.getByLabel("Model").fill(model1);
  await dlg.getByRole("button", { name: "Yeni bayi ekle" }).click();
  await dlg.getByLabel("Bayi adı").fill(dealerName);
  await dlg.getByRole("button", { name: "Bayiyi ekle" }).click();
  await expect(dlg.getByLabel("Bayi", { exact: true })).toContainText(dealerName);
  await dlg.getByRole("button", { name: "Talebi kaydet" }).click();
  await expect(dlg).toBeHidden();

  await page.goto(`/cihazlar?q=${encodeURIComponent(tag)}`);
  const row = page.getByRole("button", { name: new RegExp(`${c1.name}.*${model1}`) });
  await expect(row).toBeVisible();
  await expect(page.getByText("IMEI bekleniyor").first()).toBeVisible();

  await page.getByRole("button", { name: `${c1.name} cihazı geldi` }).click();
  const arr = page.getByRole("dialog", { name: "Cihaz geldi" });
  await arr.getByLabel("Cihazın IMEI numarası").fill(imei1);
  await arr.getByRole("button", { name: "Geldi olarak kaydet" }).click();
  await expect(arr).toBeHidden();

  await page.getByRole("link", { name: /^Gelen/ }).click();
  await expect(page).toHaveURL(/d=gelen/);
  const arrivedRow = page.getByRole("button", { name: new RegExp(`${c1.name}.*${model1}`) });
  await expect(arrivedRow).toBeVisible();
  await expect(page.getByText(imei1).first()).toBeVisible();

  // Yönetici "Bekliyor'a geri al" görür
  await arrivedRow.click();
  await expect(page.getByRole("button", { name: "Bekliyor'a geri al" })).toBeVisible();
});

test("çalışan: geciken hapı sayılı, iptal gerekçeyle, geri al görünmez", async ({ browser }) => {
  const { context, page } = await freshPage(browser);
  try {
    await loginOk(page, "elif");
    await page.goto("/cihazlar");

    const dlg = await openNew(page);
    // Çalışan müşteriyi tam telefon numarasıyla bulur
    await pickCustomer(dlg, c2.phone, c2.name);
    await dlg.getByRole("button", { name: "Vodafone" }).click();
    await dlg.getByLabel("Marka").fill("Deneme");
    await dlg.getByLabel("Model").fill(model2);
    await dlg.getByLabel("Bayi", { exact: true }).click();
    await page.getByRole("option", { name: dealerName }).click();
    await dlg.getByLabel("Talep tarihi").fill(daysAgo(12));
    await dlg.getByRole("button", { name: "Talebi kaydet" }).click();
    await expect(dlg).toBeHidden();

    await page.goto("/cihazlar?d=geciken");
    const pill = page.getByRole("link", { name: /^Geciken/ });
    await expect(pill).toHaveAttribute("aria-current", "page");
    const count = Number((await pill.innerText()).replace(/\D/g, ""));
    expect(count).toBeGreaterThanOrEqual(1);
    const row = page.getByRole("button", { name: new RegExp(`${c2.name}.*${model2}`) });
    await expect(row).toBeVisible();
    await expect(page.getByText(/\d+ gündür bekliyor/).first()).toBeVisible();

    // İptal: gerekçe zorunlu
    await row.click();
    await page.getByRole("button", { name: "İptal et" }).click();
    const cdlg = page.getByRole("dialog", { name: "Talebi iptal et" });
    await cdlg.getByRole("button", { name: "Talebi iptal et" }).click();
    await expect(cdlg.getByRole("alert")).toBeVisible();
    await cdlg.getByLabel("İptal gerekçesi").fill("Müşteri vazgeçti");
    await cdlg.getByRole("button", { name: "Talebi iptal et" }).click();
    await expect(cdlg).toBeHidden();

    await page.goto("/cihazlar?d=iptal");
    await expect(page.getByRole("button", { name: new RegExp(`${c2.name}.*${model2}`) })).toBeVisible();

    // Geri al düğmesi çalışana görünmez
    await page.goto(`/cihazlar?d=gelen&q=${encodeURIComponent(tag)}`);
    const arrivedRow = page.getByRole("button", { name: new RegExp(`${c1.name}.*${model1}`) });
    await expect(arrivedRow).toBeVisible();
    await arrivedRow.click();
    await expect(page.getByRole("complementary", { name: "Talep ayrıntısı" }).getByText(model1)).toBeVisible();
    await expect(page.getByRole("button", { name: "Bekliyor'a geri al" })).toHaveCount(0);
  } finally {
    await context.close();
  }
});
