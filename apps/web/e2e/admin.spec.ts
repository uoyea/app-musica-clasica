import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { expect, newPerson, setOwnIp, signUp, test } from "./support";

/** El de `TEST_SUPERADMIN_EMAIL` en apps/api/test/support/test-env.ts. */
const SUPERADMIN_EMAIL = "superadmin@example.test";

const superadmin = () => newPerson({ email: SUPERADMIN_EMAIL, name: "Jefa del panel" });
const panelNav = (page: Page) => page.getByRole("navigation", { name: "Apartados del panel" });
/** La fila de la tabla en escritorio o la tarjeta en el móvil: la que se ve. */
const entryFor = (page: Page, text: string) =>
  page.locator("li:visible, tr:visible").filter({ hasText: text });

test.describe("panel del SuperAdmin", () => {
  test("un Oyente no ve el enlace ni el panel", async ({ page }) => {
    await signUp(page);
    await page.goto("/es/perfil");
    await expect(page.getByRole("heading", { name: "Preferencias" })).toBeVisible();
    await expect(page.getByText("Administración")).toHaveCount(0);

    for (const path of [
      "/es/administracion",
      "/es/administracion/usuarios",
      "/es/administracion/logs",
      "/es/administracion/lotes",
    ]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { name: "No encontramos esta página" })).toBeVisible();
      await expect(panelNav(page)).toHaveCount(0);
    }
  });

  test("un visitante ve «no encontrado» y la página no se indexa", async ({ page }) => {
    await page.goto("/es/administracion/usuarios");
    await expect(page.getByRole("heading", { name: "No encontramos esta página" })).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  });

  test("el SuperAdmin entra desde su perfil y recorre los apartados", async ({ page }) => {
    await signUp(page, superadmin());
    await page.goto("/es/perfil");
    await page.getByRole("link", { name: "Panel del SuperAdmin" }).click();

    await expect(page).toHaveURL(/\/es\/administracion$/);
    await expect(page.getByRole("heading", { level: 1, name: "Resumen" })).toBeVisible();
    await expect(page.getByText("Aún no hay fichas")).toHaveCount(2);
    await expect(
      page.getByRole("main").getByRole("listitem").filter({ hasText: "Usuarios" }),
    ).toContainText(/\d/);

    await panelNav(page).getByRole("link", { name: "Usuarios" }).click();
    await expect(page).toHaveURL(/\/es\/administracion\/usuarios$/);
    await expect(entryFor(page, SUPERADMIN_EMAIL).first()).toContainText("SuperAdmin");
    await expect(
      entryFor(page, SUPERADMIN_EMAIL).first().getByRole("button", { name: /Admin/ }),
    ).toHaveCount(0);

    await panelNav(page).getByRole("link", { name: "Logs técnicos" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Logs técnicos" })).toBeVisible();
    await expect(page.getByLabel("Fechas")).toHaveValue("24h");

    await page.goto("/ca/administracio/usuaris");
    await expect(page.getByRole("heading", { level: 1, name: "Usuaris" })).toBeVisible();
  });

  test("nombra Admin a otra persona, tras confirmar, y queda en el historial", async ({
    page,
    browser,
  }) => {
    const other = newPerson({ name: `Persona ${randomUUID().slice(0, 8)}` });
    const otherContext = await browser.newContext();
    await setOwnIp(otherContext);
    await signUp(await otherContext.newPage(), other);
    await otherContext.close();

    await signUp(page, superadmin());
    await page.goto("/es/administracion/usuarios");
    await page.getByRole("searchbox", { name: "Nombre o correo" }).fill(other.email);
    await expect(page).toHaveURL(/q=/);
    const entry = entryFor(page, other.email);
    await expect(entry).toHaveCount(1);

    // Cancelar no cambia nada.
    await entry.getByRole("button", { name: "Nombrar Admin" }).click();
    const dialog = page.getByRole("dialog", { name: "¿Nombrar Admin?" });
    await expect(dialog).toContainText(other.name);
    await expect(dialog).toContainText(other.email);
    await dialog.getByRole("button", { name: "Cancelar" }).click();
    await expect(dialog).toBeHidden();
    await expect(entry).toContainText("Oyente");

    await entry.getByRole("button", { name: "Nombrar Admin" }).click();
    await dialog.getByRole("button", { name: "Nombrar Admin" }).click();
    await expect(page.getByRole("status")).toHaveText(`Hecho: ${other.name} ahora es Admin.`);
    await expect(entry.getByRole("button", { name: "Quitar Admin" })).toBeVisible();
    await expect(entryFor(page, other.name).filter({ hasText: "Oyente" }).last()).toContainText(
      "Admin",
    );

    // La búsqueda sigue en la dirección al volver a la página.
    await page.goto("/es/administracion");
    await page.goBack();
    await expect(page.getByRole("searchbox", { name: "Nombre o correo" })).toHaveValue(other.email);
  });

  test("un error del navegador sale en los logs como texto, y Atrás cierra el detalle", async ({
    page,
  }) => {
    const marker = randomUUID().slice(0, 8);
    const html = `<img src=x onerror="document.title='hackeado'"> ${marker}`;
    await page.goto("/es");
    // Hasta que React activa la página, nadie escucha los errores: se repite hasta que llega.
    await expect(async () => {
      const [received] = await Promise.all([
        page.waitForResponse("**/api/logs/client", { timeout: 1000 }),
        page.evaluate((message) => {
          window.dispatchEvent(new ErrorEvent("error", { error: new Error(message), message }));
        }, html),
      ]);
      expect(received.status()).toBe(204);
    }).toPass({ timeout: 15_000 });

    await signUp(page, superadmin());
    await page.goto("/es/administracion/logs?source=WEB");
    const entry = entryFor(page, marker);
    // Los logs se guardan por lotes, cada pocos segundos.
    await expect(async () => {
      await page.reload();
      await expect(entry.first()).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 20_000 });
    await expect(entry.first()).toContainText(`Error: ${html}`);

    await entry.first().getByRole("button").first().click();
    const detail = page.getByRole("dialog", { name: "Detalle del log" });
    await expect(detail).toContainText(html);
    await expect(page).toHaveURL(/log=/);
    expect(await page.title()).not.toBe("hackeado");

    await page.goBack();
    await expect(detail).toBeHidden();
    await expect(page).toHaveURL(/source=WEB/);
    await expect(page).not.toHaveURL(/log=/);
  });
});

test.describe("token del generador (F-22)", () => {
  // Solo hay un token activo para toda la app: si los tres navegadores lo crearan y revocaran a la
  // vez, se pisarían. Se prueba en uno; los permisos y la caducidad, en los tests de la API.
  test("se ve una sola vez al crearlo, y se puede revocar", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "Solo hay un token para toda la app");
    await signUp(page, superadmin());
    await page.goto("/es/administracion");
    await panelNav(page).getByRole("link", { name: "Lotes" }).click();
    await expect(page).toHaveURL(/\/es\/administracion\/lotes$/);
    await expect(page.getByRole("heading", { level: 1, name: "Lotes" })).toBeVisible();
    const generator = page.getByRole("region", { name: "Generador" });

    await generator.getByRole("button", { name: /^Crear (token|otro)$/ }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("Se verá una sola vez");
    await dialog.getByRole("button", { name: /^Crear (token|otro)$/ }).click();
    const token = generator.getByLabel("Token nuevo");
    await expect(token).toHaveValue(/^gen_[\w-]{43}$/);
    const value = await token.inputValue();
    await expect(generator).toContainText("Token activo");

    await page.reload();
    await expect(generator).toContainText("Token activo");
    await expect(generator.getByLabel("Token nuevo")).toHaveCount(0);
    expect(await page.content()).not.toContain(value);

    await page.goto("/ca/administracio/lots");
    await expect(page.getByRole("heading", { level: 1, name: "Lots" })).toBeVisible();
    await page.goto("/es/administracion/lotes");
    await generator.getByRole("button", { name: "Revocar" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Revocar" }).click();
    await expect(generator.getByRole("status")).toHaveText("Token revocado.");
    await expect(generator).toContainText("No hay ningún token activo.");
  });
});
