import type { LlmKind } from "./llm-provider.js";

/** Una fila de `ai_usage`. No dice quién hizo la petición. */
export interface UsageEntry {
  provider: string;
  model: string;
  kind: LlmKind;
  inputTokens: number;
  outputTokens: number;
  success: boolean;
  createdAt: Date;
}

export type SpentEntry = Pick<UsageEntry, "model" | "inputTokens" | "outputTokens" | "createdAt">;

/** Dónde se guarda lo gastado, para contar la cuota. En la API, PostgreSQL. */
export interface UsageStore {
  record(entry: UsageEntry): Promise<void>;
  /** Lo gastado con un proveedor desde `since`, incluida. */
  entriesSince(provider: string, since: Date): Promise<SpentEntry[]>;
}

/** En memoria, para los tests y para lo que no necesita sobrevivir a un reinicio. */
export class MemoryUsageStore implements UsageStore {
  readonly entries: UsageEntry[] = [];

  async record(entry: UsageEntry): Promise<void> {
    this.entries.push({ ...entry });
  }

  async entriesSince(provider: string, since: Date): Promise<SpentEntry[]> {
    return this.entries
      .filter((e) => e.provider === provider && e.createdAt >= since)
      .map(({ model, inputTokens, outputTokens, createdAt }) => ({
        model,
        inputTokens,
        outputTokens,
        createdAt,
      }));
  }
}
