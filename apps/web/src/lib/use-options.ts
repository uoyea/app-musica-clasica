import { LEVELS, LOCALES, type Level, type Locale } from "@music/schemas";
import { useTranslations } from "next-intl";
import type { Option } from "@/components/option-field";
import { THEMES, type Theme } from "./theme";

export function useLocaleOptions(): Option<Locale>[] {
  const t = useTranslations("Languages");
  return LOCALES.map((value) => ({ value, label: t(value), lang: value }));
}

export function useLevelOptions(): Option<Level>[] {
  const t = useTranslations("Levels");
  return LEVELS.map((value) => ({
    value,
    label: t(`${value}.name`),
    description: t(`${value}.description`),
  }));
}

export function useThemeOptions(): Option<Theme>[] {
  const t = useTranslations("Themes");
  return THEMES.map((value) => ({
    value,
    label: t(`${value}.name`),
    description: t(`${value}.description`),
  }));
}
