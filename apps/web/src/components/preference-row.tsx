"use client";

import { useTranslations } from "next-intl";
import { useId, useRef, useState } from "react";
import { useAction } from "@/lib/use-action";
import { Alert } from "./alert";
import { Icon, type IconName } from "./icon";
import { type Option, OptionCards } from "./option-field";

/** Una preferencia con su valor. Al pulsarla se elige otro, que se guarda al momento. */
export function PreferenceRow<T extends string>({
  icon,
  label,
  note,
  options,
  value,
  onSave,
}: {
  icon: IconName;
  label: string;
  note?: string;
  options: readonly Option<T>[];
  value: T;
  onSave: (value: T) => Promise<void> | void;
}) {
  const t = useTranslations("Profile");
  const errors = useTranslations("Errors");
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const { pending, error, run } = useAction();
  // Mientras se guarda ya se ve marcada la nueva. Si falla, vuelve la anterior.
  const [chosen, setChosen] = useState(value);

  function choose(next: T) {
    setChosen(next);
    void run(async () => onSave(next));
  }

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
        className={ROW_CLASS}
      >
        <Icon name={icon} className="text-soft size-5" />
        <span className="flex-1 font-medium">{label}</span>
        <span className="text-soft text-sm">
          {options.find((option) => option.value === value)?.label}
        </span>
        <Icon name="chevron" className="text-soft size-4" />
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        // Pulsar fuera, en el fondo, también la cierra.
        onClick={(event) => event.target === event.currentTarget && dialog.current?.close()}
        className="bg-surface text-text m-auto mb-0 w-full max-w-none rounded-t-3xl shadow-2xl backdrop:bg-black/55 sm:mb-auto sm:max-w-md sm:rounded-3xl"
      >
        <div className="flex flex-col gap-2.5 px-5 pt-4 pb-8">
          <div className="flex items-center justify-between">
            <h2 id={titleId} className="font-display text-2xl">
              {label}
            </h2>
            <button
              type="button"
              aria-label={t("close")}
              onClick={() => dialog.current?.close()}
              className="focus-ring -mr-2 flex size-11 cursor-pointer items-center justify-center rounded-full"
            >
              <Icon name="close" />
            </button>
          </div>
          <OptionCards
            name={titleId}
            options={options}
            value={pending ? chosen : value}
            disabled={pending}
            onChange={choose}
          />
          {error && <Alert>{errors(error)}</Alert>}
          {note && <p className="text-soft mt-1 text-xs">{note}</p>}
        </div>
      </dialog>
    </>
  );
}

export const ROW_CLASS =
  "border-line hover:bg-tint focus-ring flex min-h-13 w-full cursor-pointer items-center gap-3.5 border-t px-1 text-left";
