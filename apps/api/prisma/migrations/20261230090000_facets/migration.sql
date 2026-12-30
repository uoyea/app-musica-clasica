-- Facetas del catálogo (specs/facetas.md).

-- CreateEnum
CREATE TYPE "FacetKind" AS ENUM ('SCORING', 'FORM');

-- CreateEnum
CREATE TYPE "FacetSource" AS ENUM ('RULES', 'WIKIDATA', 'SHEET', 'MANUAL');

-- CreateTable
CREATE TABLE "work_facets" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "work_id" UUID NOT NULL,
    "kind" "FacetKind" NOT NULL,
    "value" VARCHAR(40) NOT NULL,
    "source" "FacetSource" NOT NULL,

    CONSTRAINT "work_facets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "work_facets_kind_value_idx" ON "work_facets"("kind", "value");

-- CreateIndex
CREATE UNIQUE INDEX "work_facets_work_id_kind_value_key" ON "work_facets"("work_id", "kind", "value");

-- AddForeignKey
ALTER TABLE "work_facets" ADD CONSTRAINT "work_facets_work_id_fkey" FOREIGN KEY ("work_id") REFERENCES "works"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Los códigos son mayúsculas, números y guiones bajos, como en @music/schemas.
ALTER TABLE "work_facets" ADD CONSTRAINT "work_facets_value_check" CHECK ("value" ~ '^[A-Z][A-Z0-9_]*$');
