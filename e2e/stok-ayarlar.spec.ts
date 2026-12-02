import { expect, test, type Page } from "@playwright/test";
import { loginOk, uniquePhone, uniqueTag } from "./helpers";

const nav = (page: Page, name: string) => page.getByRole("navigation", { name: "Ana menü" }).getByRole("link", { name });

test.describe("stok ayarları ve cariler", () => {
  test("yönetici kategori ve seçim alanı ekler, cari ekleyip listede görür", async ({ page }) => {
    await loginOk(page, "yonetici");
    await expect(nav(page, "Stok")).toBeVisible();

    const cat = uniqueTag("Kat");
    const field = uniqueTag("Alan");
    const party = uniqueTag("Cari");

    // Kategori
    await page.goto("/stok/ayarlar");
    await expect(page.getByRole("heading", { name: "Stok ayarları", level: 1 })).toBeVisible();
    await page.getByRole("button", { name: "Kategori ekle" }).first().click();
    const catDialog = page.getByRole("complementary", { name: "Ayar formu" });
    await catDialog.getByLabel("Ad").fill(cat);
    await catDialog.getByRole("combobox", { name: "Takip türü" }).click();
    await page.getByRole("listbox").getByRole("option", { name: "Seri no" }).click();
    await catDialog.getByRole("button", { name: "Kaydet" }).click();
    await expect(catDialog.getByRole("button", { name: "Kaydet" })).toHaveCount(0);
    const catList = page.getByRole("list", { name: "Kategoriler" });
    await expect(catList.getByRole("listitem").filter({ hasText: cat })).toContainText("Seri no");

    // Yeni kategori seçili gelir; seçim türünde alan ekle
    await expect(page.getByRole("heading", { name: `${cat} ek alanları` })).toBeVisible();
    await page.getByRole("button", { name: "Alan ekle" }).click();
    const fieldDialog = page.getByRole("complementary", { name: "Ayar formu" });
    await fieldDialog.getByLabel("Ad").fill(field);
    await fieldDialog.getByRole("combobox", { name: "Tür", exact: true }).click();
    await page.getByRole("listbox").getByRole("option", { name: "Seçim" }).click();
    await fieldDialog.getByLabel("Seçenekler").fill("Kırmızı\nMavi");
    await fieldDialog.getByRole("button", { name: "Kaydet" }).click();
    await expect(fieldDialog.getByRole("button", { name: "Kaydet" })).toHaveCount(0);
    const fieldList = page.getByRole("table", { name: `${cat} alanları` });
    await expect(fieldList.getByRole("row").filter({ hasText: field })).toContainText("Kırmızı, Mavi");

    // Düzenlemede tür ve seviye kilitli
    await page.getByRole("button", { name: `${field} düzenle` }).click();
    const editDialog = page.getByRole("complementary", { name: "Ayar formu" });
    await expect(editDialog.getByRole("combobox", { name: "Tür", exact: true })).toBeDisabled();
    await editDialog.getByRole("button", { name: "Vazgeç" }).click();

    // Cari
    await page.goto("/stok/cariler");
    await expect(page.getByRole("heading", { name: "Cariler", level: 1 })).toBeVisible();
    await page.getByRole("button", { name: "Cari ekle" }).click();
    const partyForm = page.getByRole("complementary", { name: "Cari ayrıntısı" });
    await partyForm.getByLabel("Ad", { exact: true }).fill(party);
    await partyForm.getByLabel("Telefon").fill(uniquePhone());
    await partyForm.getByRole("button", { name: "Kaydet" }).click();
    await expect(catDialog.getByRole("button", { name: "Kaydet" })).toHaveCount(0);
    await expect(page.getByRole("table", { name: "Cariler" }).getByRole("row").filter({ hasText: party })).toBeVisible();

    // Arama ve ayrıntı
    await page.getByRole("searchbox", { name: "Cari ara" }).fill(party);
    await page.getByRole("button", { name: "Ara", exact: true }).click();
    await expect(page).toHaveURL(/q=/);
    await page.getByRole("button", { name: `${party} ayrıntı` }).click();
    const pane = page.getByRole("complementary", { name: "Cari ayrıntısı" });
    await expect(pane.getByRole("heading", { name: party })).toBeVisible();
    await expect(pane.getByText("Bu cariden alış yok.")).toBeVisible();
    await expect(pane.getByText("Bu cariye satış yok.")).toBeVisible();
  });

  test("çalışan menüde Stok'u görmez, stok ayarları ve cariler 404 verir", async ({ page }) => {
    await loginOk(page, "elif");
    await expect(nav(page, "Stok")).toHaveCount(0);
    for (const path of ["/stok/ayarlar", "/stok/cariler"]) {
      const res = await page.goto(path);
      expect(res?.status()).toBe(404);
    }
  });
});
