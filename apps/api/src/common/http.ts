import type cookieParser from "cookie-parser";

type Handler = ReturnType<typeof cookieParser>;

/** Tipos de Express, a través de los de cookie-parser: el proyecto no depende de Express directamente. */
export type Request = Parameters<Handler>[0];
export type Response = Parameters<Handler>[1];
export type CookieOptions = NonNullable<Parameters<Response["clearCookie"]>[1]>;
