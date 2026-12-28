-- Catálogo (specs/precarga-catalogo.md).
-- CreateEnum
CREATE TYPE "Epoch" AS ENUM ('MEDIEVAL', 'RENAISSANCE', 'BAROQUE', 'CLASSICAL', 'EARLY_ROMANTIC', 'ROMANTIC', 'LATE_ROMANTIC', 'TWENTIETH_CENTURY', 'POST_WAR', 'TWENTY_FIRST_CENTURY');

-- CreateEnum
CREATE TYPE "Genre" AS ENUM ('CHAMBER', 'KEYBOARD', 'ORCHESTRAL', 'STAGE', 'VOCAL');

-- CreateEnum
CREATE TYPE "TitleSource" AS ENUM ('WIKIDATA', 'RULES', 'ORIGINAL', 'MANUAL');

-- CreateEnum
CREATE TYPE "PortraitLicense" AS ENUM ('PUBLIC_DOMAIN', 'CC0', 'CC_BY', 'CC_BY_SA');

-- CreateTable
CREATE TABLE "composers" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "open_opus_id" VARCHAR(10),
    "wikidata_id" VARCHAR(13),
    "name" VARCHAR(120) NOT NULL,
    "name_es" VARCHAR(120) NOT NULL,
    "name_ca" VARCHAR(120) NOT NULL,
    "birth_year" SMALLINT,
    "death_year" SMALLINT,
    "epoch" "Epoch",
    "portrait_file" VARCHAR(20),
    "portrait_author" VARCHAR(300),
    "portrait_license" "PortraitLicense",
    "portrait_license_url" VARCHAR(2000),
    "portrait_source_url" VARCHAR(2000),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "composers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "works" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "composer_id" UUID NOT NULL,
    "open_opus_id" VARCHAR(10),
    "wikidata_id" VARCHAR(13),
    "title" VARCHAR(300) NOT NULL,
    "subtitle" VARCHAR(200),
    "title_es" VARCHAR(300) NOT NULL,
    "title_es_source" "TitleSource" NOT NULL,
    "title_ca" VARCHAR(300) NOT NULL,
    "title_ca_source" "TitleSource" NOT NULL,
    "genre" "Genre",
    "is_featured" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "works_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "composers_open_opus_id_key" ON "composers"("open_opus_id");

-- CreateIndex
CREATE UNIQUE INDEX "composers_wikidata_id_key" ON "composers"("wikidata_id");

-- CreateIndex
CREATE UNIQUE INDEX "works_open_opus_id_key" ON "works"("open_opus_id");

-- CreateIndex
CREATE UNIQUE INDEX "works_wikidata_id_key" ON "works"("wikidata_id");

-- CreateIndex
CREATE INDEX "works_composer_id_idx" ON "works"("composer_id");

-- CreateIndex
CREATE INDEX "works_is_featured_idx" ON "works"("is_featured");

-- AddForeignKey
ALTER TABLE "works" ADD CONSTRAINT "works_composer_id_fkey" FOREIGN KEY ("composer_id") REFERENCES "composers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Cada compositor y cada obra se reconoce por su id de Open Opus o de Wikidata: al menos uno.
ALTER TABLE "composers" ADD CONSTRAINT "composers_source_id_check" CHECK ("open_opus_id" IS NOT NULL OR "wikidata_id" IS NOT NULL);
ALTER TABLE "works" ADD CONSTRAINT "works_source_id_check" CHECK ("open_opus_id" IS NOT NULL OR "wikidata_id" IS NOT NULL);
