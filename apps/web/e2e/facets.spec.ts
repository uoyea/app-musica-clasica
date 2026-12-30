import { expect, test } from "./support";

// Facetas del catálogo (specs/facetas.md), con el catálogo de muestra de la API de E2E:
// apps/api/test/e2e/catalog-sample.ts. Las sinfonías tienen título original en inglés, así que
// tienen forma (sinfonía) y plantilla (orquesta); «La canción de la tierra», ninguna.

test("las palabras que son facetas se ven como filtros, y al quitar uno cuenta como texto", async ({
  page,
}) => {
  await page.goto("/es/buscar?q=sinfonias+de+mahler");
  const chip = page.getByRole("button", { name: "Quitar el filtro «Sinfonía»" });
  await expect(chip).toBeVisible();
  const works = page.getByRole("region", { name: "Obras" });
  await expect(
    works.getByRole("link", { name: /Sinfonía n\.º 5 en do sostenido menor/ }),
  ).toBeVisible();
  await expect(works.getByRole("link", { name: /La canción de la tierra/ })).toHaveCount(0);

  await chip.click();
  await expect(page).toHaveURL(/asText=form%3ASYMPHONY/);
  await expect(page.getByRole("button", { name: "Quitar el filtro «Sinfonía»" })).toHaveCount(0);
});

test("si un filtro deja sin resultados, dice cuál y deja quitarlo", async ({ page }) => {
  await page.goto("/es/buscar?q=lied+mahler");
  await expect(page.getByText("Ninguna obra cumple el filtro «Canción».")).toBeVisible();
  await page.getByRole("button", { name: "Quitar «Canción»" }).click();
  await expect(
    page
      .getByRole("region", { name: "Obras" })
      .getByRole("link", { name: /La canción de la tierra/ }),
  ).toBeVisible();
});

test("se eligen filtros a mano y quedan en la dirección", async ({ page }) => {
  await page.goto("/es/buscar?q=mahler");
  await page.getByText("Filtrar", { exact: true }).click();
  await page.getByLabel("Época").selectOption("LATE_ROMANTIC");
  await expect(page).toHaveURL(/epoch=LATE_ROMANTIC/);
  await expect(
    page.getByRole("button", { name: "Quitar el filtro «Romanticismo tardío»" }),
  ).toBeVisible();

  await page.getByLabel("Instrumentos y voces").selectOption("ORCHESTRA");
  await expect(page).toHaveURL(/scoring=ORCHESTRA/);
  const works = page.getByRole("region", { name: "Obras" });
  await expect(
    works.getByRole("link", { name: /Sinfonía n\.º 5 en do sostenido menor/ }),
  ).toBeVisible();
  await expect(works.getByRole("link", { name: /La canción de la tierra/ })).toHaveCount(0);
});

test("en catalán, los filtros llevan su nombre en catalán", async ({ page }) => {
  await page.goto("/ca/cercar?q=simfonies+de+mahler");
  await expect(page.getByRole("button", { name: "Treure el filtre «Simfonia»" })).toBeVisible();
});
