import type { Page } from "@playwright/test";
import { acceptLegal, expect, newPerson, signIn, test } from "./support";

// Las fichas que siembra la API de E2E: apps/api/test/e2e/sheet-sample.ts.

/** Abre una obra desde las sugerencias de la cabecera y devuelve su dirección. */
async function openWork(page: Page, query: string, title: string): Promise<string> {
  await page.goto("/es");
  await page.getByRole("banner").getByRole("combobox").fill(query);
  await page
    .getByRole("option", { name: new RegExp(`^${title.replace(/[.()]/g, "\\$&")}`) })
    .click();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  return new URL(page.url()).pathname;
}

const SUITE = "Suite para violonchelo n.º 1, BWV 1007";
const LIED = "La canción de la tierra";

/** Ni la página ni sus bloques se salen por los lados. */
async function expectNoOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test("un visitante lee la ficha entera, con sus marcas y sus fuentes", async ({ page }) => {
  const path = await openWork(page, "BWV 1007", SUITE);
  const main = page.getByRole("main");

  // Datos básicos: lo verificado y lo leído por la IA, con su texto.
  const facts = main.getByRole("region", { name: "Datos básicos" });
  await expect(facts.getByText("1717–1723")).toBeVisible();
  await expect(facts.getByText("sol mayor")).toBeVisible();
  await expect(facts.getByRole("link", { name: /Wikidata/ }).first()).toHaveAttribute(
    "href",
    "https://www.wikidata.org/wiki/Q1",
  );
  await expect(facts.getByText("Verificado en Wikidata").first()).toBeVisible();
  await expect(facts.getByText("Leído por la IA en Wikipedia")).toBeVisible();
  await expect(facts.getByText("Prélude")).toBeVisible();

  // Las secciones, en su orden, y sin «Legado» ni «Forma y análisis».
  const headings = await main.getByRole("heading", { level: 2 }).allTextContents();
  expect(headings).toEqual(["Datos básicos", "La obra", "Compositor", "Cómo es", "Fuentes"]);
  const about = main.getByRole("region", { name: "La obra" });
  await expect(about.getByRole("heading", { name: "Origen y composición" })).toBeVisible();
  await expect(about.getByRole("heading", { name: "Estreno y recepción" })).toBeVisible();
  await expect(about.getByRole("heading", { name: "Legado" })).toHaveCount(0);
  await expect(about.getByText("Redactado con IA a partir de las fuentes")).toBeVisible();

  // El compositor, con su retrato y su crédito.
  const composer = main.getByRole("region", { name: "Compositor" });
  await expect(composer.getByText("Retrato: Elias Gottlob Haussmann")).toBeVisible();
  await expect(composer.getByText("1685–1750")).toBeVisible();

  // Profundizar, plegado para un visitante.
  const deeper = about.getByText("Un crítico la vio como un ejercicio.");
  await expect(deeper).toBeHidden();
  await about.getByText("Profundizar").click();
  await expect(deeper).toBeVisible();

  // El panel de la fuente: se abre con el teclado y Escape devuelve el foco a la afirmación.
  const claim = about.getByRole("button", { name: /Bach la escribió en Köthen\./ });
  await claim.focus();
  await page.keyboard.press("Enter");
  const panel = page.getByRole("dialog", { name: "Fuente" });
  await expect(panel).toBeVisible();
  await expect(panel.getByRole("link", { name: /Suites para violonchelo solo/ })).toHaveAttribute(
    "href",
    "https://es.wikipedia.org/wiki/Suites_para_violonchelo_solo_(Bach)",
  );
  await expect(panel.getByText("Sección: Historia")).toBeVisible();
  await expect(panel.getByText("Licencia: CC BY-SA 4.0")).toBeVisible();
  await expectNoOverflow(page);
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(claim).toBeFocused();

  // Un libro: su autor, su año y que es de dominio público. Se cierra con su botón.
  await about.getByRole("button", { name: /Un crítico la vio/ }).click();
  await expect(panel.getByText("Autor de muestra, 1907")).toBeVisible();
  await expect(panel.getByText("Licencia: Dominio público")).toBeVisible();
  await panel.getByRole("button", { name: "Cerrar" }).click();
  await expect(panel).toBeHidden();

  // «Fuentes»: cada documento, una vez.
  const sources = main.getByRole("region", { name: "Fuentes" });
  await expect(sources.getByRole("listitem")).toHaveCount(2);
  await expect(sources.getByText(/libros son de dominio público/)).toBeVisible();

  // Se indexa, en los dos idiomas.
  await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    new RegExp(`${path}$`),
  );
  await expect(page.locator('link[rel="alternate"][hreflang="ca"]')).toHaveCount(1);
  await expect(page.locator('meta[name="description"]')).toHaveAttribute(
    "content",
    /Bach la escribió en Köthen\./,
  );
  await expectNoOverflow(page);

  // En catalán, todo en catalán.
  await page.goto(path.replace("/es/", "/ca/"));
  await expect(page).toHaveURL(/\/ca\/obra\//);
  await expect(page.getByRole("main").getByText("Bach la va escriure a Köthen.")).toBeVisible();
  await expect(page.getByText(/encara no està traduïda/)).toHaveCount(0);
  await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
});

test("sin traducción, en catalán se ve en castellano y no se indexa", async ({ page }) => {
  const path = await openWork(page, "tierra", LIED);
  await expect(page.getByText(/no tiene artículo propio/)).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
  // El castellano se indexa, pero no enlaza la versión catalana.
  await expect(page.locator('link[rel="alternate"][hreflang="ca"]')).toHaveCount(0);

  const response = await page.goto(path.replace("/es/", "/ca/"));
  expect(response?.headers()["link"] ?? "").not.toContain("hreflang");
  await expect(page.getByText(/encara no està traduïda al català/)).toBeVisible();
  await expect(page.getByRole("main").getByText("Mahler la compuso tras 1907.")).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
});

test("un oyente experto ve Profundizar desplegado", async ({ page }) => {
  const path = await openWork(page, "BWV 1007", SUITE);
  await signIn(page, newPerson(), path);
  await page.getByRole("radio", { name: /^Experto/ }).check();
  await acceptLegal(page);
  await expect(page).toHaveURL(new RegExp(`${path}$`));
  await expect(page.getByText("Un crítico la vio como un ejercicio.")).toBeVisible();
});
