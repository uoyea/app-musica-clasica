import type { Page } from "@playwright/test";
import { expect, test } from "./support";

// El catálogo de muestra que carga la API de E2E: apps/api/test/e2e/catalog-sample.ts.

const searchBox = (page: Page) => page.getByRole("banner").getByRole("combobox");

/** La dirección de la Quinta de Mahler, sacada de las sugerencias. */
async function mahlerFifthPath(page: Page): Promise<string> {
  await page.goto("/es");
  await searchBox(page).fill("quinta de mahler");
  const option = page.getByRole("option", { name: /Sinfonía n\.º 5 en do sostenido menor/ });
  await option.click();
  await expect(page).toHaveURL(/\/es\/obra\/mahler-sinfonia-5-en-do-sostenido-menor-[a-z0-9]{5}$/);
  return new URL(page.url()).pathname;
}

test("busca desde la cabecera, abre la obra y de ahí el compositor", async ({ page }) => {
  await page.goto("/es");
  await searchBox(page).fill("quinta de mahler");
  const listbox = page.getByRole("listbox");
  await expect(listbox.getByRole("option", { name: /Gustav Mahler/ }).first()).toBeVisible();
  const work = listbox.getByRole("option", { name: /Sinfonía n\.º 5 en do sostenido menor/ });
  await expect(work).toContainText("Ficha nueva");
  await work.click();

  await expect(
    page.getByRole("heading", { level: 1, name: "Sinfonía n.º 5 en do sostenido menor" }),
  ).toBeVisible();
  await expect(page.getByText("Título original: Symphony no. 5 in C sharp minor")).toBeVisible();
  await expect(page.getByText("Ficha nueva")).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);

  await page.getByRole("main").getByRole("link", { name: "Gustav Mahler" }).click();
  await expect(page).toHaveURL(/\/es\/compositor\/gustav-mahler-[a-z0-9]{5}$/);
  await expect(page.getByRole("heading", { level: 1, name: "Gustav Mahler" })).toBeVisible();
  await expect(page.getByText("1860–1911")).toBeVisible();
  // Sin retrato: sus iniciales.
  await expect(page.getByRole("main").getByText("GM", { exact: true })).toBeVisible();
});

test("con Intro va a la página de resultados, con las listas separadas", async ({ page }) => {
  await page.goto("/es");
  await searchBox(page).fill("sinfonia 5");
  await searchBox(page).press("Enter");
  await expect(page).toHaveURL(/\/es\/buscar\?q=sinfonia\+5$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Resultados de «sinfonia 5»" }),
  ).toBeVisible();
  const works = page.getByRole("region", { name: "Obras" });
  await expect(
    works.getByRole("link", { name: /Sinfonía n\.º 5 en do menor, op\. 67/ }),
  ).toBeVisible();
  await expect(works.getByRole("link", { name: /do sostenido menor/ })).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
});

test("con las flechas se elige una sugerencia", async ({ page }) => {
  await page.goto("/es");
  await searchBox(page).fill("Bach");
  await expect(
    page.getByRole("option", { name: "Johann Sebastian Bach", exact: true }),
  ).toBeVisible();
  await searchBox(page).press("ArrowDown");
  await expect(
    page.getByRole("option", { name: "Johann Sebastian Bach", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  await searchBox(page).press("Enter");
  await expect(page).toHaveURL(/\/es\/compositor\/johann-sebastian-bach-[a-z0-9]{5}$/);
});

test("sin resultados, lo dice", async ({ page }) => {
  await page.goto("/es/buscar?q=zzxxyy");
  await expect(
    page.getByText("No hay ninguna obra ni ningún compositor que coincida con «zzxxyy»."),
  ).toBeVisible();
});

test("el compositor enseña su retrato con el crédito y sus obras de 20 en 20", async ({ page }) => {
  await page.goto("/es");
  await searchBox(page).fill("Bach");
  await page.getByRole("option", { name: "Johann Sebastian Bach", exact: true }).click();

  const portrait = page.getByRole("main").locator('img[src="/api/portraits/Q1339.png"]');
  await expect(portrait).toBeVisible();
  expect(await portrait.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await expect(page.getByText("Retrato: Elias Gottlob Haussmann")).toBeVisible();
  await expect(page.getByText("Dominio público")).toBeVisible();

  // Se abre el género con más obras.
  await expect(page.getByRole("button", { name: /Teclado/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const works = page.getByRole("main").getByRole("listitem");
  await expect(works).toHaveCount(20);
  await page.getByRole("button", { name: "Ver más" }).click();
  await expect(works).toHaveCount(25);
  await expect(page.getByRole("button", { name: "Ver más" })).toBeHidden();

  await page.getByRole("button", { name: /Cámara/ }).click();
  await expect(works).toHaveCount(1);
  await expect(works.first()).toContainText("Suite para violonchelo n.º 1, BWV 1007");
});

test("una dirección antigua o del otro idioma lleva a la buena", async ({ page }) => {
  const path = await mahlerFifthPath(page);
  const code = path.slice(-5);

  await page.goto(`/es/obra/otro-titulo-${code}`);
  await expect(page).toHaveURL(path);

  await page.goto(`/ca/obra/mahler-sinfonia-5-en-do-sostenido-menor-${code}`);
  await expect(page).toHaveURL(`/ca/obra/mahler-simfonia-5-en-do-sostingut-menor-${code}`);
  await expect(
    page.getByRole("heading", { level: 1, name: "Simfonia núm. 5 en do sostingut menor" }),
  ).toBeVisible();
});

test("al cambiar de idioma en una obra, sigue en la misma obra", async ({ page }) => {
  const path = await mahlerFifthPath(page);
  await page.getByRole("link", { name: "Català" }).click();
  await expect(page).toHaveURL(
    `/ca/obra/mahler-simfonia-5-en-do-sostingut-menor-${path.slice(-5)}`,
  );
});

test("un código que no existe da la página de no encontrado", async ({ page }) => {
  const response = await page.goto("/es/obra/sinfonia-zzzzz");
  expect(response?.status()).toBe(404);
  await expect(
    page.getByRole("heading", { level: 1, name: "No encontramos esta página" }),
  ).toBeVisible();
  // Con la cabecera de la app.
  await expect(searchBox(page)).toBeVisible();
});
