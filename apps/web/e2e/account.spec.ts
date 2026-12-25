import { readFile } from "node:fs/promises";
import {
  acceptLegal,
  accountLink,
  chooseInGoogle,
  expect,
  newPerson,
  signIn,
  signInLink,
  signUp,
  test,
  setOwnIp,
} from "./support";

test.describe("acceso", () => {
  test("la página de acceso cuenta lo que se gana con una cuenta", async ({ page }) => {
    await page.goto("/es/entrar");
    const main = page.getByRole("main");
    await expect(main.getByRole("listitem")).toHaveCount(5);
    await expect(main.getByRole("link", { name: "Entrar con Google" })).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  });

  test("quien entra por primera vez pasa por la bienvenida y vuelve a su página", async ({
    page,
  }) => {
    await signIn(page, newPerson(), "/es/condiciones?a=1");
    await expect(page).toHaveURL(/\/es\/bienvenida/);
    await expect(page.getByRole("heading", { level: 1, name: "Hola, Ana Pérez" })).toBeVisible();
    await expect(page.getByRole("radio", { name: "Castellano" })).toBeChecked();
    await expect(page.getByRole("radio", { name: /^Empiezo/ })).toBeChecked();
    await expect(page.getByRole("checkbox")).not.toBeChecked();
    await expect(page.getByRole("button", { name: "Continuar" })).toBeDisabled();

    await acceptLegal(page);
    await expect(page).toHaveURL(/\/es\/condiciones\?a=1$/);
    await expect(accountLink(page)).toBeVisible();
  });

  test("quien ya aceptó los textos vuelve directamente a su página", async ({ page }) => {
    const person = await signUp(page);
    await page.goto("/es/perfil");
    await page.getByRole("button", { name: "Cerrar sesión" }).click();
    await expect(signInLink(page)).toBeVisible();

    await signIn(page, person, "/es/privacidad");
    await expect(page).toHaveURL(/\/es\/privacidad$/);
    await expect(accountLink(page)).toBeVisible();
  });

  test("si cancela en Google ve un aviso y puede volver a intentarlo", async ({ page }) => {
    await page.goto("/es/privacidad");
    await signInLink(page).click();
    await page.getByRole("button", { name: "Cancelar" }).click();

    await expect(page).toHaveURL(/\/es\/entrar/);
    await expect(page.getByRole("main").getByRole("alert")).toContainText(
      "No has terminado de entrar",
    );

    await page.getByRole("main").getByRole("link", { name: "Entrar con Google" }).click();
    await chooseInGoogle(page, newPerson());
    await expect(page).toHaveURL(/\/es\/bienvenida/);
  });

  test("con un correo sin verificar no entra y ve un aviso", async ({ page }) => {
    await signIn(page, newPerson({ verified: false }));
    await expect(page.getByRole("main").getByRole("alert")).toContainText(
      "Falta verificar tu correo",
    );
    await expect(signInLink(page)).toBeVisible();
  });

  test("una página de retorno de otro dominio se cambia por la portada", async ({ page }) => {
    await page.goto("/es/entrar?returnTo=https://example.com/malo");
    await page.getByRole("main").getByRole("link", { name: "Entrar con Google" }).click();
    await chooseInGoogle(page, newPerson());
    await acceptLegal(page);
    await expect(page).toHaveURL("http://localhost:3100/es");
  });
});

test.describe("bienvenida", () => {
  test("quien la deja a medias la ve otra vez al volver", async ({ page }) => {
    await signIn(page, newPerson());
    await expect(page).toHaveURL(/\/es\/bienvenida/);
    await page.goto("/es");
    await expect(page).toHaveURL(/\/es\/bienvenida/);
  });

  test("puede leer los textos y borrar la cuenta sin aceptarlos", async ({ page }) => {
    await signIn(page, newPerson());
    await expect(page).toHaveURL(/\/es\/bienvenida/);
    await page.goto("/es/privacidad");
    await expect(accountLink(page)).toBeVisible();
    await expect(page).toHaveURL(/\/es\/privacidad$/);

    await accountLink(page).click();
    await expect(page.getByRole("link", { name: "Terminar el registro" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Borrar mi cuenta" })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Nivel/ })).toHaveCount(0);
  });

  test("si elige catalán, la app sigue en catalán", async ({ page }) => {
    await signIn(page, newPerson(), "/es/privacidad");
    await page.getByRole("radio", { name: "Català" }).check();
    await page.getByRole("radio", { name: /^Experto/ }).check();
    await acceptLegal(page);
    await expect(page).toHaveURL(/\/ca\/privacitat$/);

    await page.goto("/");
    await expect(page).toHaveURL(/\/ca$/);
    await page.goto("/ca/perfil");
    await expect(page.getByRole("button", { name: /^Nivell/ })).toContainText("Expert");
  });
});

test.describe("foto", () => {
  // Con el service worker activo, Playwright no puede simular la respuesta de Google en WebKit.
  test.use({ serviceWorkers: "block" });
  const picture = "https://lh3.googleusercontent.com/a/foto-de-prueba";
  const pixel = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
    "base64",
  );

  test("se ve en la cabecera y en el perfil, sin decir a Google desde dónde", async ({
    page,
    context,
  }) => {
    const referrers: (string | undefined)[] = [];
    await context.route(picture, (route) => {
      referrers.push(route.request().headers().referer);
      return route.fulfill({ contentType: "image/png", body: pixel });
    });
    await signUp(page, newPerson({ picture }));
    await expect(accountLink(page).locator(`img[src="${picture}"]`)).toBeVisible();
    await page.goto("/es/perfil");
    await expect(page.getByRole("main").locator(`img[src="${picture}"]`)).toBeVisible();
    expect(new Set(referrers)).toEqual(new Set([undefined]));
  });

  test("si no carga se ven las iniciales", async ({ page, context }) => {
    await context.route(picture, (route) => route.abort());
    await signUp(page, newPerson({ picture }));
    await expect(accountLink(page)).toHaveText("AP");
  });
});

test.describe("sesión", () => {
  test("sigue abierta al recargar deprisa varias veces", async ({ page }) => {
    await signUp(page);
    for (let i = 0; i < 6; i++) await page.reload({ waitUntil: "commit" });
    await expect(accountLink(page)).toBeVisible();
    await page.reload();
    await expect(accountLink(page)).toBeVisible();
  });

  test("sigue abierta si la respuesta de una renovación no llega al navegador", async ({
    page,
    context,
  }) => {
    await signUp(page);
    const previous = (await context.cookies()).filter((cookie) => cookie.name === "refresh_token");
    expect(previous).toHaveLength(1);
    // La página renueva la sesión al cargar, y después se vuelve a poner el token anterior: es
    // lo que pasa cuando se cambia de página con la renovación a medias.
    await page.goto("/es/perfil");
    await expect(page.getByRole("heading", { name: "Preferencias" })).toBeVisible();
    await context.addCookies(previous);

    await page.goto("/es/perfil");
    await expect(page.getByRole("heading", { name: "Preferencias" })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("heading", { name: "Preferencias" })).toBeVisible();
  });

  test("dos pestañas que la renuevan a la vez siguen abiertas", async ({ page, context }) => {
    await signUp(page);
    const other = await context.newPage();
    for (let i = 0; i < 3; i++) {
      await Promise.all([page.goto("/es/perfil"), other.goto("/es/perfil")]);
      await expect(accountLink(page)).toBeVisible();
      await expect(accountLink(other)).toBeVisible();
    }
  });

  test("cerrarla en un dispositivo no la cierra en el otro", async ({ page, browser }) => {
    const person = await signUp(page);
    const otherContext = await browser.newContext({
      baseURL: "http://localhost:3100",
      locale: "es-ES",
    });
    await setOwnIp(otherContext);
    const other = await otherContext.newPage();
    await signIn(other, person);
    await expect(accountLink(other)).toBeVisible();

    await other.goto("/es/perfil");
    await other.getByRole("button", { name: "Cerrar sesión" }).click();
    await expect(signInLink(other)).toBeVisible();
    await other.reload();
    await expect(signInLink(other)).toBeVisible();

    await page.reload();
    await expect(accountLink(page)).toBeVisible();
    await otherContext.close();
  });
});

test.describe("perfil", () => {
  test("un visitante ve la invitación a crear una cuenta", async ({ page }) => {
    await page.goto("/es/perfil");
    await expect(page.getByRole("heading", { name: "Tu butaca, reservada" })).toBeVisible();
  });

  test("cambia el nivel y el idioma, y se conservan", async ({ page }) => {
    const person = await signUp(page);
    await page.goto("/es/perfil");
    await expect(page.getByText(person.email)).toBeVisible();
    await expect(page.getByText("Oyente", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: /^Nivel/ }).click();
    const levels = page.getByRole("dialog", { name: "Nivel" });
    await levels.getByRole("radio", { name: /^Aficionado/ }).check();
    await expect(levels.getByRole("radio", { name: /^Aficionado/ })).toBeChecked();
    await levels.getByRole("button", { name: "Cerrar" }).click();
    await expect(page.getByRole("button", { name: /^Nivel/ })).toContainText("Aficionado");

    await page.getByRole("button", { name: /^Idioma/ }).click();
    await page.getByRole("dialog").getByRole("radio", { name: "Català" }).check();
    await expect(page).toHaveURL(/\/ca\/perfil$/);
    await page.reload();
    await expect(page.getByRole("button", { name: /^Nivell/ })).toContainText("Aficionat");
    await expect(page.getByRole("button", { name: /^Idioma/ })).toContainText("Català");
  });

  test("el tema elegido se aplica y se conserva en el dispositivo", async ({ page }) => {
    await signUp(page);
    await page.goto("/es/perfil");
    const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(await background()).toBe("rgb(245, 239, 227)");
    await page.getByRole("button", { name: /^Tema/ }).click();
    await page
      .getByRole("dialog")
      .getByRole("radio", { name: /^Oscuro/ })
      .check();
    expect(await background()).toBe("rgb(28, 27, 34)");
    await page.reload();
    expect(await background()).toBe("rgb(28, 27, 34)");
  });

  test("descarga un archivo solo con sus datos", async ({ page }) => {
    const person = await signUp(page);
    await page.goto("/es/perfil");
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: /^Descargar mis datos/ }).click(),
    ]);
    expect(download.suggestedFilename()).toBe("mis-datos.json");
    const text = await readFile(await download.path(), "utf8");
    expect(text).toContain(person.email);
    expect(text).not.toMatch(/hash|token/i);
  });

  test("para borrar la cuenta hay que escribir su correo", async ({ page }) => {
    const person = await signUp(page);
    await page.goto("/es/perfil");
    await page.getByRole("button", { name: "Borrar mi cuenta" }).click();
    await expect(page.getByRole("button", { name: /Antes, descarga tus datos/ })).toBeVisible();

    const email = page.getByRole("textbox");
    const confirm = page.getByRole("button", { name: "Borrar mi cuenta para siempre" });
    await expect(confirm).toBeDisabled();
    await email.fill("otra@example.test");
    await confirm.click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText("No se ha borrado nada");

    await email.fill(person.email);
    await confirm.click();
    await expect(page).toHaveURL(/\/es$/);
    await expect(signInLink(page)).toBeVisible();

    // Si vuelve con el mismo Google, es una cuenta nueva.
    await signIn(page, person);
    await expect(page).toHaveURL(/\/es\/bienvenida/);
  });
});

test.describe("idioma", () => {
  test("un visitante lo cambia en la misma página y se recuerda", async ({ page }) => {
    await page.goto("/es/condiciones");
    await page.getByRole("link", { name: "Català" }).click();
    await expect(page).toHaveURL(/\/ca\/condicions$/);
    await expect(page.locator("html")).toHaveAttribute("lang", "ca");
    await page.goto("/");
    await expect(page).toHaveURL(/\/ca$/);
  });
});
