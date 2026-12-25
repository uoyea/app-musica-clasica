import type { ReactNode } from "react";
import { Icon } from "./icon";

export function Alert({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <div
      role="alert"
      className="border-alert-line bg-alert flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-left text-sm"
    >
      <Icon name="alert" className="text-accent size-5" />
      <div>
        {title && <p className="font-semibold">{title}</p>}
        <p className={title ? "text-soft mt-0.5" : ""}>{children}</p>
      </div>
    </div>
  );
}
