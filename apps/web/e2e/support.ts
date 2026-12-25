import { randomInt, randomUUID } from "node:crypto";
import { type BrowserContext, type Page, test as base, expect } from "@playwright/test";

export interface Person {
  sub: string;
  email: string;
  name: string;
  picture?: string;
  verified?: boolean;
}

/** Cada test entra con una persona nueva: comparten base de datos y van en paralelo. */
export function newPerson(changes: Partial<Person> = {}): Person {
  const id = randomUUID();
  return { sub: id, email: `${id}@example.test`, name: "Ana Pérez", ...changes };
}

/** Una IP distinta por contexto, para que los tests no agoten entre todos el límite de la API. */
export function setOwnIp(context: BrowserContext): Promise<void> {
  const ip = `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`;
  return context.setExtraHTTPHeaders({ "X-Forwarded-For": ip });
}

export const test = base.extend({
  context: async ({ context }, provide) => {
    await setOwnIp(context);
    await provide(context);
  },
});
export { expect };

/** Rellena el formulario del Google falso (apps/api/test/support/fake-google.ts). */
export async function chooseInGoogle(page: Page, person: Person): Promise<void> {
  await page.getByLabel("Id").fill(person.sub);
  await page.getByLabel("Correo").fill(person.email);
  await page.getByLabel("Nombre").fill(person.name);
  await page.getByLabel("Foto").fill(person.picture ?? "");
  await page.getByLabel("Verificado").setChecked(person.verified ?? true);
  await page.getByRole("button", { name: "Continuar" }).click();
}

export const signInLink = (page: Page) =>
  page.getByRole("banner").getByRole("link", { name: "Entrar con Google" });
export const accountLink = (page: Page) =>
  page.getByRole("banner").getByRole("link", { name: "Tu cuenta" });

/** Entra desde la cabecera de una página en castellano. */
export async function signIn(page: Page, person: Person, from = "/es"): Promise<void> {
  await page.goto(from);
  await signInLink(page).click();
  await chooseInGoogle(page, person);
}

export async function acceptLegal(page: Page): Promise<void> {
  await page.getByRole("checkbox", { name: /Tengo 14 años o más/ }).check();
  await page.getByRole("button", { name: "Continuar" }).click();
}

/** Crea una cuenta con los textos aceptados y vuelve a la página de la que salió. */
export async function signUp(page: Page, person = newPerson(), from = "/es"): Promise<Person> {
  await signIn(page, person, from);
  await acceptLegal(page);
  await expect(accountLink(page)).toBeVisible();
  await expect(page).not.toHaveURL(/bienvenida/);
  return person;
}
