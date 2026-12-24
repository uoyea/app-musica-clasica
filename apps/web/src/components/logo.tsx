const LOGOS = {
  /** Cabecera en escritorio. Mínimo, 140 px de ancho. */
  horizontal: "logo-horizontal",
  /** Portada. Mínimo, 80 px de ancho. */
  stacked: "logo-stacked",
  /** Cabecera en móvil. Mínimo, 40 px de ancho. */
  symbol: "logo-symbol",
} as const;

/**
 * El logo aprobado, con los archivos del kit sin retocar, en claro y en oscuro. Es decorativo: quien
 * lo usa pone el nombre accesible. La versión simplificada de dos filas es solo para el favicon.
 */
export function Logo({ version, className }: { version: keyof typeof LOGOS; className: string }) {
  const file = `/icons/${LOGOS[version]}`;
  return (
    <span className={className}>
      {/* eslint-disable @next/next/no-img-element -- son SVG */}
      <img src={`${file}-light.svg`} alt="" className="w-full dark:hidden" />
      <img src={`${file}-dark.svg`} alt="" className="hidden w-full dark:block" />
      {/* eslint-enable @next/next/no-img-element */}
    </span>
  );
}
