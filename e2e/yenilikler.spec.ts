import { expect, test, type Page } from "@playwright/test";
import { adminClient, markAllRead, NOTE_ID } from "./global-setup";
import { loginOk, USERS } from "./helpers";

// "Ringo'da yenilikler": okunmamışsa her açılışta çıkar, Sonra oturumluk kapatır, Okudum kalıcıdır.
test.describe.configure({ mode: "serial" });

const admin = adminClient();

async function resetRead(email: string) {
  const { data: u } = await admin.from("members").select("id, user_id");
  const { data: users } = await admin.auth.admin.listUsers({ perPage: 200 });
  const uid = users?.users.find((x) => x.email === email)?.id;
  const member = (u ?? []).find((m) => m.user_id === uid);
  if (!member) throw new Error("üye bulunamadı");
  await admin.from("release_note_reads").delete().eq("member_id", member.id).eq("note_id", NOTE_ID);
}

const dialog = (page: Page) => page.getByRole("dialog", { name: "Ringo'da yenilikler" });

test.beforeEach(async () => {
  await resetRead(USERS.elif);
});
test.afterAll(async () => {
  await markAllRead(admin);
});

test("çalışan girince pencere çıkar; Sonra kapatır, yeni oturumda yine çıkar", async ({ page }) => {
  await loginOk(page, "elif");
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page).getByText("Cihaz talepleri", { exact: true })).toBeVisible();
  await dialog(page).getByRole("button", { name: "Sonra" }).click();
  await expect(dialog(page)).toHaveCount(0);

  // Aynı oturumda sayfa gezince tekrar çıkmaz
  await page.goto("/musteriler");
  await expect(page.getByRole("heading", { name: "Müşteriler", level: 1 })).toBeVisible();
  await expect(dialog(page)).toHaveCount(0);

  // Yeni oturum: sessionStorage temizlenir
  await page.evaluate(() => sessionStorage.clear());
  await page.reload();
  await expect(dialog(page)).toBeVisible();
});

test("Esc = Sonra", async ({ page }) => {
  await loginOk(page, "elif");
  await expect(dialog(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
});

test("Okudum kalıcıdır: yeniden yüklemede ve yeni oturumda çıkmaz", async ({ page }) => {
  await loginOk(page, "elif");
  await dialog(page).getByRole("button", { name: "Okudum" }).click();
  await expect(dialog(page)).toHaveCount(0);
  await page.evaluate(() => sessionStorage.clear());
  await page.reload();
  await expect(page.getByRole("navigation", { name: "Ana menü" })).toBeVisible();
  await expect(dialog(page)).toHaveCount(0);
});
