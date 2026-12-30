import { describe, expect, it } from "vitest";
import { AdminSheetRequestsQuerySchema, SheetRequestStateSchema } from "./sheets.js";
import { WorkDetailSchema } from "./catalog.js";

describe("esquemas de las peticiones de fichas", () => {
  it("el estado de una obra solo admite NONE, PENDING o READY", () => {
    const work = {
      code: "abc12",
      title: "Sinfonía n.º 5",
      originalTitle: null,
      composer: { code: "def34", slug: "beethoven", name: "Beethoven" },
      genre: null,
      isFeatured: true,
      hasSheet: false,
      slugs: { es: "sinfonia-5", ca: "simfonia-5" },
      subtitle: null,
      facts: [],
      movements: [],
      sources: [],
      sheet: null,
    };
    expect(WorkDetailSchema.safeParse({ ...work, sheetStatus: "PENDING" }).success).toBe(true);
    expect(WorkDetailSchema.safeParse({ ...work, sheetStatus: "FAILED" }).success).toBe(false);
  });

  it("el SuperAdmin no tiene límite; los demás, uno positivo", () => {
    const state = { sheetStatus: "NONE", requested: false, pending: 0 };
    expect(SheetRequestStateSchema.safeParse({ ...state, limit: null }).success).toBe(true);
    expect(SheetRequestStateSchema.safeParse({ ...state, limit: 0 }).success).toBe(false);
  });

  it("la lista del panel rechaza campos desconocidos", () => {
    expect(AdminSheetRequestsQuerySchema.parse({ locale: "ca" })).toEqual({
      page: 1,
      locale: "ca",
    });
    expect(AdminSheetRequestsQuerySchema.safeParse({ locale: "es", userId: "x" }).success).toBe(
      false,
    );
  });
});
