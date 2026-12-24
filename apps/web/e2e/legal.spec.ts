import { expect, test } from "./support";

for (const [path, title, date] of [
  ["/es/privacidad", "Política de privacidad", "24 de diciembre de 2026"],
  ["/ca/privacitat", "Política de privacitat", "24 de desembre del 2026"],
  ["/es/condiciones", "Condiciones de uso", "24 de diciembre de 2026"],
  ["/ca/condicions", "Condicions d'ús", "24 de desembre del 2026"],
] as const) {
  test(`${path} se ve sin sesión, con su versión, su fecha y el responsable`, async ({ page }) => {
    await page.goto(path);
    const main = page.getByRole("main");
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(main.getByText(/Versi(ón|ó) 1\.0/)).toContainText(date);
    await expect(main).toContainText("Responsable de prueba");
    await expect(main.getByRole("link", { name: "contacto@example.test" }).first()).toHaveAttribute(
      "href",
      "mailto:contacto@example.test",
    );
    // Ninguna etiqueta ni variable de los textos se queda sin sustituir.
    await expect(main).not.toContainText(/[<{]\/?\w+[>}]|Legal\./);
    await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
  });
}

test("el pie enlaza los dos textos", async ({ page }) => {
  await page.goto("/es");
  const footer = page.getByRole("contentinfo");
  await expect(footer.getByRole("link", { name: "Condiciones" })).toBeVisible();
  await footer.getByRole("link", { name: "Privacidad" }).click();
  await expect(page).toHaveURL(/\/es\/privacidad$/);
});

for (const path of ["/es", "/es/entrar", "/es/perfil", "/es/privacidad", "/ca/condicions"]) {
  test(`${path} no se desborda a lo ancho`, async ({ page }) => {
    await page.goto(path);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);
  });
}
