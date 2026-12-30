import type { Page } from "@playwright/test";
import { expect, newPerson, setOwnIp, signUp, test } from "./support";

// Obras del catálogo de muestra (apps/api/test/e2e/catalog-sample.ts) que no usa ningún otro test.
// Cada dispositivo pide la suya, porque los tres corren a la vez contra la misma base de datos.
const WORK_BY_PROJECT: Record<string, number> = { android: 21, iphone: 22, desktop: 23 };

/** El de `TEST_SUPERADMIN_EMAIL` en apps/api/test/support/test-env.ts. */
const SUPERADMIN_EMAIL = "superadmin@example.test";

/**
 * Abre una obra desde la página de Bach y devuelve su dirección. No se busca por el título: en la
 * muestra, «preludio» y «fuga» son filtros de forma y estas obras no tienen facetas.
 */
async function openWork(page: Page, number: number): Promise<string> {
  const title = `Preludio y fuga n.º ${number}`;
  await page.goto("/es");
  await page.getByRole("banner").getByRole("combobox").fill("Bach");
  await page.getByRole("option", { name: "Johann Sebastian Bach", exact: true }).click();
  const main = page.getByRole("main");
  await expect(main.getByRole("listitem")).toHaveCount(20);
  // El nombre del enlace lleva también la etiqueta «Ficha nueva».
  const link = main.getByRole("link", { name: new RegExp(`^${title.replace(".", "\\.")}\\b`) });
  if ((await link.count()) === 0) await page.getByRole("button", { name: "Ver más" }).click();
  await link.click();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  return new URL(page.url()).pathname;
}

test("un visitante ve la invitación a crear su cuenta, en los dos idiomas", async ({ page }) => {
  const path = await openWork(page, 20);
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { name: "Esta obra aún no tiene ficha" })).toBeVisible();
  await expect(main.getByText(/Con una cuenta puedes pedirla/)).toBeVisible();
  await expect(main.getByRole("link", { name: "Entrar con Google" })).toBeVisible();
  await expect(main.getByRole("button", { name: "Pedir la ficha" })).toHaveCount(0);

  await page.goto(path.replace("/es/", "/ca/"));
  await expect(
    page.getByRole("main").getByRole("heading", { name: "Aquesta obra encara no té fitxa" }),
  ).toBeVisible();
});

test("pide la ficha, el SuperAdmin la descarta y le llega el aviso", async ({
  page,
  browser,
}, testInfo) => {
  const number = WORK_BY_PROJECT[testInfo.project.name] ?? 23;
  const title = `Preludio y fuga n.º ${number}`;
  await signUp(page, newPerson());
  const path = await openWork(page, number);
  const main = page.getByRole("main");

  await main.getByRole("button", { name: "Pedir la ficha" }).click();
  await expect(main.getByRole("status")).toContainText("La has pedido");
  await page.reload();
  await expect(main.getByText(/La has pedido/)).toBeVisible();
  await expect(main.getByRole("button", { name: /Pedir/ })).toHaveCount(0);

  // El SuperAdmin ve cuántas personas la quieren y la descarta.
  const adminContext = await browser.newContext({ ...testInfo.project.use });
  await setOwnIp(adminContext);
  const admin = await adminContext.newPage();
  await signUp(admin, newPerson({ email: SUPERADMIN_EMAIL, name: "Jefa del panel" }));
  await admin.goto("/es/administracion/peticiones");
  const line = admin.getByRole("listitem").filter({ hasText: title });
  await expect(line).toContainText("1 persona");
  await expect(line).not.toContainText(/@example\.test/);
  await line.getByRole("button", { name: "Descartar" }).click();
  await admin.getByRole("dialog").getByRole("button", { name: "Descartar" }).click();
  await expect(admin.getByRole("status")).toContainText(`Petición descartada: «${title}»`);
  await expect(admin.getByRole("listitem").filter({ hasText: title })).toHaveCount(0);
  await adminContext.close();

  // Quien la pidió ve el aviso bajo la cabecera, con el enlace, y puede volver a pedirla.
  await page.goto("/es");
  const notices = page.getByRole("region", { name: "Avisos" });
  await expect(notices).toContainText(`No se ha podido preparar la ficha de ${title}`);
  await notices.getByRole("link", { name: title }).click();
  await expect(page).toHaveURL(new RegExp(`${path}$`));
  await expect(page.getByRole("region", { name: "Avisos" })).toHaveCount(0);
  await expect(main.getByRole("button", { name: "Pedir la ficha" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  await expect(page.getByRole("region", { name: "Avisos" })).toHaveCount(0);
});
