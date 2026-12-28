"use client";

import { useState } from "react";

function initials(name: string): string {
  const words = name.split(" ").filter(Boolean);
  const letters = words.length > 1 ? [words[0]!, words.at(-1)!] : words;
  return letters.map((word) => [...word][0]!.toLocaleUpperCase()).join("");
}

/** Una foto (la de Google o un retrato) o, si no hay o no carga, las iniciales. */
export function Avatar({
  name,
  url,
  className,
}: {
  name: string;
  url: string | null;
  className: string;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const shape = `shrink-0 rounded-full ${className}`;
  if (url === null || url === failedUrl) {
    return (
      <span
        aria-hidden="true"
        className={`bg-accent text-on-accent inline-flex items-center justify-center font-semibold ${shape}`}
      >
        {initials(name)}
      </span>
    );
  }
  return (
    // Sin next/image: pasaría la foto por el servidor de la web, y de la de Google no se guarda copia.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={url}
      alt=""
      referrerPolicy="no-referrer"
      onError={() => setFailedUrl(url)}
      className={`object-cover ${shape}`}
    />
  );
}
