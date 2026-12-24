import {
  type DeleteAccount,
  type Me,
  MeSchema,
  type Onboarding,
  type UpdateMe,
} from "@music/schemas";
import { apiFetch, forgetSession, setMe } from "./session";

const ME = "/api/users/me";

async function saveMe(path: string, method: string, body: object): Promise<Me> {
  const response = await apiFetch(path, { method, body: JSON.stringify(body) });
  const me = MeSchema.parse(await response.json());
  setMe(me);
  return me;
}

export const updateMe = (changes: UpdateMe) => saveMe(ME, "PATCH", changes);

export const completeOnboarding = (body: Onboarding) => saveMe(`${ME}/onboarding`, "POST", body);

export async function deleteAccount(body: DeleteAccount): Promise<void> {
  await apiFetch(ME, { method: "DELETE", body: JSON.stringify(body) });
  forgetSession();
}

/** Descarga el archivo. Va con `fetch` porque un enlace no puede llevar el token. */
export async function downloadData(fileName: string): Promise<void> {
  const url = URL.createObjectURL(await (await apiFetch(`${ME}/export`)).blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
