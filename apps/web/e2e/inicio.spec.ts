import { expect, test } from "@playwright/test";

for (const [idioma, nombre] of [
  ["es", "Notas al Programa"],
  ["ca", "Notes al Programa"],
] as const) {
  test(`la portada en /${idioma} está en su idioma`, async ({ page }) => {
    await page.goto(`/${idioma}`);
    await expect(page.locator("html")).toHaveAttribute("lang", idioma);
    await expect(page).toHaveTitle(nombre);
    await expect(page.getByRole("heading", { level: 1, name: nombre })).toBeVisible();
  });
}

test("la portada no se desborda a lo ancho", async ({ page }) => {
  await page.goto("/es");
  const sobra = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(sobra).toBe(0);
});

test.describe("navegador en catalán", () => {
  test.use({ locale: "ca-ES" });

  test("entra en la versión catalana", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/ca$/);
  });
});
