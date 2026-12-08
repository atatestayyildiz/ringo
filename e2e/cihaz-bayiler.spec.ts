import { expect, test } from "@playwright/test";
import { loginOk, uniqueTag } from "./helpers";

test.describe("cihaz bayileri", () => {
  test("çalışan bayi ekler, aynı adı reddeder, düzenler ve pasife alır", async ({ page }) => {
    await loginOk(page, "elif");
    const name = `Deneme İletişim ${uniqueTag("B")}`;
    const renamed = `${name} Yeni`;

    await page.goto("/cihazlar/bayiler");
    await expect(page.getByRole("heading", { name: "Bayiler", level: 1 })).toBeVisible();
    await expect(page.getByRole("link", { name: /Cihaz talepleri/ })).toBeVisible();

    // Ekle
    await page.getByRole("button", { name: "Bayi ekle" }).first().click();
    const form = page.getByRole("form", { name: "Bayi ekle" });
    await form.getByLabel("Ad").fill(name);
    await form.getByLabel("Telefon").fill("0532 000 00 01");
    await form.getByLabel("Not").fill("Kurgusal bayi");
    await form.getByRole("button", { name: "Kaydet" }).click();
    const table = page.getByRole("table", { name: "Bayiler" });
    await expect(table.getByRole("row").filter({ hasText: name })).toContainText("0532 000 00 01");

    // Aynı ad tekrar
    await page.getByRole("button", { name: "Bayi ekle" }).first().click();
    const again = page.getByRole("form", { name: "Bayi ekle" });
    await again.getByLabel("Ad").fill(name);
    await again.getByRole("button", { name: "Kaydet" }).click();
    await expect(again.getByRole("alert")).toHaveText("Bu adla bir bayi zaten var.");
    await again.getByRole("button", { name: "Vazgeç" }).click();

    // Düzenle
    await table.getByRole("button", { name: `${name} ayrıntı` }).click();
    await page.getByRole("button", { name: "Düzenle" }).click();
    const edit = page.getByRole("form", { name: "Bayiyi düzenle" });
    await edit.getByLabel("Ad").fill(renamed);
    await edit.getByRole("button", { name: "Kaydet" }).click();
    await expect(table.getByRole("row").filter({ hasText: renamed })).toBeVisible();

    // Pasife al
    await table.getByRole("button", { name: `${renamed} ayrıntı` }).click();
    await page.getByRole("button", { name: "Pasife al" }).click();
    await expect(table.getByRole("row").filter({ hasText: renamed })).toContainText("Pasif");
    await expect(page.getByRole("button", { name: "Aktifleştir" })).toBeVisible();
  });
});
