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

test("la portada enlaza sus dos idiomas con hreflang, con la dirección pública", async ({
  page,
}) => {
  const response = await page.goto("/ca");
  // Los pone la página, no la cabecera Link de next-intl.
  expect(response?.headers()["link"] ?? "").not.toContain("hreflang");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    "http://localhost:3100/ca",
  );
  await expect(page.locator('link[rel="alternate"][hreflang="es"]')).toHaveAttribute(
    "href",
    "http://localhost:3100/es",
  );
  await expect(page.locator('link[rel="alternate"][hreflang="x-default"]')).toHaveAttribute(
    "href",
    "http://localhost:3100/es",
  );
});
