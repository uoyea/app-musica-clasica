import { describe, expect, it } from "vitest";
import { parseGoogleProfile } from "./google-profile.js";

const BASE = { sub: "123", email: "Ana@Example.test", email_verified: true, name: "Ana" };
const parse = (overrides: object) => parseGoogleProfile({ ...BASE, ...overrides });

describe("parseGoogleProfile", () => {
  it("pasa el correo a minúsculas", () => {
    expect(parse({})).toEqual({
      ok: true,
      profile: { subject: "123", email: "ana@example.test", displayName: "Ana", avatarUrl: null },
    });
  });

  it.each([false, "true", undefined, null])("correo sin verificar (%j)", (email_verified) => {
    expect(parse({ email_verified })).toEqual({ ok: false, error: "EMAIL_NOT_VERIFIED" });
  });

  it.each([{ sub: "" }, { sub: undefined }, { email: "nada" }])("perfil no válido: %j", (bad) => {
    expect(parse(bad)).toEqual({ ok: false, error: "AUTH_PROVIDER_FAILED" });
  });

  it.each([
    ["  Ana\n María ", "Ana María"],
    ["", "ana"],
    [undefined, "ana"],
    ["\u0000", "ana"],
    ["x".repeat(200), "x".repeat(100)],
  ])("nombre %j", (name, displayName) => {
    expect(parse({ name })).toMatchObject({ profile: { displayName } });
  });

  it.each(["https://lh3.googleusercontent.com/a/foto=s96-c", "https://googleusercontent.com/foto"])(
    "acepta la foto %s",
    (picture) => {
      expect(parse({ picture })).toMatchObject({ profile: { avatarUrl: picture } });
    },
  );

  it.each([
    "http://lh3.googleusercontent.com/a",
    "https://malo.example/a",
    "https://malogoogleusercontent.com/a",
    "https://googleusercontent.com.malo.example/a",
    "https://u:p@lh3.googleusercontent.com/a",
    "https://lh3.googleusercontent.com:8443/a",
    `https://lh3.googleusercontent.com/${"a".repeat(2048)}`,
    "javascript:alert(1)",
    "nada",
    42,
  ])("descarta la foto %j", (picture) => {
    expect(parse({ picture })).toMatchObject({ ok: true, profile: { avatarUrl: null } });
  });
});
