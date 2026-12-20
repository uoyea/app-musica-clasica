import { IDIOMA_POR_DEFECTO } from "@musica/esquemas";
import type { MetadataRoute } from "next";
import { COLORES, NOMBRE_APP, NOMBRE_CORTO } from "@/config/marca";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: NOMBRE_APP[IDIOMA_POR_DEFECTO],
    short_name: NOMBRE_CORTO,
    lang: IDIOMA_POR_DEFECTO,
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: COLORES.papel,
    theme_color: COLORES.granate,
    icons: [
      { src: "/iconos/icono-192.png", sizes: "192x192", type: "image/png" },
      { src: "/iconos/icono-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/iconos/icono-512-maskable.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
