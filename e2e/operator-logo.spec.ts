import { expect, test, type Page } from "@playwright/test";
import { deleteByTag, freshPage, importCsv, loginOk, uniquePhone, uniqueTag } from "./helpers";

// Operatör adının önündeki logo: img var ve yazı boyunu aşmıyor (≈1em).
async function expectSmallLogos(page: Page) {
  const logos = page.locator('img[src^="/operators/"]');
  await expect(logos.first()).toBeVisible();
  const r = await logos.first().evaluate((el) => {
    const b = el.getBoundingClientRect();
    return { h: b.height, w: b.width, fs: parseFloat(getComputedStyle(el).fontSize) };
  });
  expect(r.h).toBeGreaterThan(0);
  expect(r.h).toBeLessThanOrEqual(r.fs * 1.11);
  expect(r.w).toBeLessThanOrEqual(r.fs * 1.11);
}

test("Müşteriler listesinde operatör logosu var", async ({ page }) => {
  await loginOk(page, "yonetici");
  await page.goto("/musteriler");
  await expectSmallLogos(page);
});

// Demo verisine güvenilmez (aktarım testleri Elif'in listesini boşaltır): operatörlü kurgusal müşteri
// eklenir, dağıtılır ve Elif'e aktarılır.
test("Bugün ekranında operatör logosu var", async ({ browser }) => {
  const tag = uniqueTag();
  const name = `Operatör ${tag}`;
  const admin = await freshPage(browser);
  const agent = await freshPage(browser);
  try {
    const page = admin.page;
    await loginOk(page, "yonetici");
    const csv = `Ad Soyad;Telefon;Operatör\n${name};${uniquePhone()};Turkcell`;
    expect((await importCsv(page, Buffer.from(csv, "utf-8"))).inserted).toBe(1);
    await page.goto("/bugun");
    await page.getByRole("button", { name: "Dağıt" }).click();
    await expect(page.getByText(/müşteri dağıtıldı|Dağıtılacak yeni müşteri yok/)).toBeVisible();

    await page.goto(`/musteriler?q=${encodeURIComponent(tag)}`);
    await page.getByRole("button", { name: "Seç", exact: true }).click();
    await page.getByRole("checkbox", { name: `${name} seç` }).check();
    await page.getByRole("region", { name: "Seçim işlemleri" }).getByRole("button", { name: /^(Ata|Aktar)$/ }).click();
    const dialog = page.getByRole("dialog", { name: /Müşterileri (ata|aktar)/ });
    await dialog.getByRole("combobox").click();
    await page.getByRole("listbox").getByRole("option", { name: "Elif Demo" }).click();
    await dialog.getByRole("button", { name: /^(Ata|Aktar)$/ }).click();
    await expect(dialog).toBeHidden();

    await loginOk(agent.page, "elif");
    await expectSmallLogos(agent.page);
  } finally {
    await deleteByTag(admin.page, tag);
    await admin.context.close();
    await agent.context.close();
  }
});
