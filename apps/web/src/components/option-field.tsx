export interface Option<T extends string> {
  value: T;
  label: string;
  description?: string;
  lang?: string;
}

/** Opciones excluyentes en tarjetas. Va dentro de un `fieldset` con su `legend`. */
export function OptionCards<T extends string>({
  name,
  options,
  value,
  onChange,
  disabled,
}: {
  name: string;
  options: readonly Option<T>[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  return options.map((option) => (
    <label
      key={option.value}
      className="border-line bg-surface has-checked:border-accent has-checked:bg-raised has-checked:ring-accent has-focus-visible:outline-accent flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 has-checked:ring-1 has-focus-visible:outline-2 has-focus-visible:outline-offset-2"
    >
      <input
        type="radio"
        name={name}
        value={option.value}
        checked={option.value === value}
        onChange={() => onChange(option.value)}
        disabled={disabled}
        className="accent-accent mt-0.5 size-4.5 shrink-0"
      />
      <span>
        <span lang={option.lang} className="block font-semibold">
          {option.label}
        </span>
        {option.description && (
          <span className="text-soft mt-0.5 block text-sm">{option.description}</span>
        )}
      </span>
    </label>
  ));
}
