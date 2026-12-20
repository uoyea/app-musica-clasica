import { expect, test } from "@playwright/test";

test("el manifest permite instalar la app y sus iconos existen", async ({ page, request }) => {
  await page.goto("/es");
  const ruta = await page.locator('link[rel="manifest"]').getAttribute("href");
  const manifest = await (await request.get(ruta!)).json();

  expect(manifest).toMatchObject({ display: "standalone", start_url: "/" });
  expect(manifest.icons.map((icono: { sizes: string }) => icono.sizes)).toEqual(
    expect.arrayContaining(["192x192", "512x512"]),
  );
  expect(manifest.icons.some((i: { purpose?: string }) => i.purpose === "maskable")).toBe(true);
  for (const icono of manifest.icons) {
    const respuesta = await request.get(icono.src);
    expect(respuesta.headers()["content-type"]).toBe("image/png");
  }
});

for (const [idioma, titulo] of [
  ["es", "Sin conexión"],
  ["ca", "Sense connexió"],
] as const) {
  test(`sin internet se muestra el aviso en /${idioma}`, async ({ page, context }) => {
    await page.goto(`/${idioma}`);
    // Espera a que el service worker esté activo y controle la página.
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);

    await context.setOffline(true);
    await page.goto(`/${idioma}/cualquier-pagina`);
    await expect(page.getByRole("heading", { name: titulo })).toBeVisible();
  });
}
