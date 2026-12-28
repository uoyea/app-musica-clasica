-- Proveedores de IA (specs/proveedores-ia.md): lo gastado, para contar la cuota.

-- CreateEnum
CREATE TYPE "AiKind" AS ENUM ('WRITE', 'LIGHT', 'VISION');

-- CreateTable
CREATE TABLE "ai_usage" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "provider" VARCHAR(30) NOT NULL,
    "model" VARCHAR(100) NOT NULL,
    "kind" "AiKind" NOT NULL,
    "input_tokens" INTEGER NOT NULL,
    "output_tokens" INTEGER NOT NULL,
    "success" BOOLEAN NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_usage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ai_usage_provider_created_at_idx" ON "ai_usage"("provider", "created_at");
