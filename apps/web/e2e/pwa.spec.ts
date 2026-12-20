import { expect, test } from "@playwright/test";

test("el manifest permite instalar la app y sus iconos existen", async ({ page, request }) => {
  await page.goto("/es");
  const href = await page.locator('link[rel="manifest"]').getAttribute("href");
  const manifest = await (await request.get(href!)).json();

  expect(manifest).toMatchObject({ display: "standalone", start_url: "/" });
  expect(manifest.icons.map((icon: { sizes: string }) => icon.sizes)).toEqual(
    expect.arrayContaining(["192x192", "512x512"]),
  );
  expect(manifest.icons.some((i: { purpose?: string }) => i.purpose === "maskable")).toBe(true);
  for (const icon of manifest.icons) {
    const response = await request.get(icon.src);
    expect(response.headers()["content-type"]).toBe("image/png");
  }
});

for (const [locale, title] of [
  ["es", "Sin conexión"],
  ["ca", "Sense connexió"],
] as const) {
  test(`sin internet se muestra el aviso en /${locale}`, async ({ page, context }) => {
    await page.goto(`/${locale}`);
    // Espera a que el service worker esté activo y controle la página.
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);

    await context.setOffline(true);
    await page.goto(`/${locale}/cualquier-pagina`);
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
  });
}
