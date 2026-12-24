import { expect, test } from "./support";

/** Los archivos del kit aprobado. El de dos filas (favicon.svg) no se usa dentro de las páginas. */
for (const scheme of ["light", "dark"] as const) {
  test(`cada página lleva el logo aprobado en su versión ${scheme}`, async ({ page }, info) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("/es");
    const header = info.project.name === "desktop" ? "horizontal" : "symbol";
    const visible = page.locator("img:visible");
    await expect(visible).toHaveCount(2);
    await expect(visible.nth(0)).toHaveAttribute("src", `/icons/logo-${header}-${scheme}.svg`);
    await expect(visible.nth(1)).toHaveAttribute("src", `/icons/logo-stacked-${scheme}.svg`);
    // Se ha cargado y mide lo previsto: ni por debajo del mínimo del kit ni encima del resto.
    const box = async (index: number) => (await visible.nth(index).boundingBox())!;
    expect(Math.round((await box(0)).width)).toBe(header === "symbol" ? 56 : 192);
    expect((await box(1)).width).toBeGreaterThanOrEqual(80);
    for (const image of await visible.all()) {
      expect(await image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    }
    const languages = (await page.getByRole("group", { name: "Idioma" }).boundingBox())!;
    expect(languages.width).toBeGreaterThanOrEqual(80);
  });
}
