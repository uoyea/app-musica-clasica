import { expect, test } from "@playwright/test";

for (const [locale, name] of [
  ["es", "Notas al Programa"],
  ["ca", "Notes al Programa"],
] as const) {
  test(`la portada en /${locale} está en su idioma`, async ({ page }) => {
    await page.goto(`/${locale}`);
    await expect(page.locator("html")).toHaveAttribute("lang", locale);
    await expect(page).toHaveTitle(name);
    await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  });
}

test("la portada no se desborda a lo ancho", async ({ page }) => {
  await page.goto("/es");
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
});

test.describe("navegador en catalán", () => {
  test.use({ locale: "ca-ES" });

  test("entra en la versión catalana", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/ca$/);
  });
});
