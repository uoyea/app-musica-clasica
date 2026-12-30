-- Generador local de fichas (F-22) y contenido de las fichas de obras (F-03, parte 2a).

-- CreateEnum
CREATE TYPE "FactKind" AS ENUM ('YEAR', 'PREMIERE_DATE', 'PREMIERE_PLACE', 'KEY', 'INSTRUMENTS', 'DURATION');

-- CreateEnum
CREATE TYPE "FactSource" AS ENUM ('WIKIDATA', 'IMSLP', 'MUSICBRAINZ', 'WIKIPEDIA_AI');

-- CreateEnum
CREATE TYPE "SheetSection" AS ENUM ('ABOUT', 'FORM_OVERVIEW', 'FORM_ANALYSIS');

-- CreateEnum
CREATE TYPE "ContentStatus" AS ENUM ('GENERATING', 'UNREVIEWED', 'REVIEWED', 'HIDDEN', 'FAILED');

-- AlterTable
ALTER TABLE "generation_items" ADD COLUMN     "reservation_id" UUID,
ADD COLUMN     "reserved_until" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "works" ADD COLUMN     "facts_fetched_at" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "generator_tokens" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "token_hash" CHAR(64) NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),
    "last_used_at" TIMESTAMPTZ(3),

    CONSTRAINT "generator_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "work_facts" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "work_id" UUID NOT NULL,
    "kind" "FactKind" NOT NULL,
    "value" JSONB NOT NULL,
    "source" "FactSource" NOT NULL,
    "source_url" VARCHAR(2000),
    "fragment_id" UUID,
    "confirmed_by_id" UUID,
    "confirmed_at" TIMESTAMPTZ(3),

    CONSTRAINT "work_facts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "movements" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "work_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "title" JSONB NOT NULL,
    "key" VARCHAR(100),
    "source" "FactSource" NOT NULL,
    "source_url" VARCHAR(2000),
    "fragment_id" UUID,
    "confirmed_by_id" UUID,
    "confirmed_at" TIMESTAMPTZ(3),

    CONSTRAINT "movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "generated_contents" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "subject_type" "SubjectType" NOT NULL,
    "subject_id" UUID NOT NULL,
    "section" "SheetSection" NOT NULL,
    "content" JSONB NOT NULL,
    "status" "ContentStatus" NOT NULL,
    "models" JSONB NOT NULL,
    "prompt_version" VARCHAR(50) NOT NULL,
    "reviewed_by_id" UUID,
    "reviewed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "generated_contents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "content_fragments" (
    "content_id" UUID NOT NULL,
    "fragment_id" UUID NOT NULL,

    CONSTRAINT "content_fragments_pkey" PRIMARY KEY ("content_id","fragment_id")
);

-- CreateTable
CREATE TABLE "translations" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "content_id" UUID NOT NULL,
    "locale" VARCHAR(5) NOT NULL,
    "content" JSONB NOT NULL,
    "is_stale" BOOLEAN NOT NULL DEFAULT false,
    "model" VARCHAR(100),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "translations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "generator_tokens_token_hash_key" ON "generator_tokens"("token_hash");

-- CreateIndex
CREATE UNIQUE INDEX "work_facts_work_id_kind_key" ON "work_facts"("work_id", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "movements_work_id_position_key" ON "movements"("work_id", "position");

-- CreateIndex
CREATE UNIQUE INDEX "generated_contents_subject_type_subject_id_section_key" ON "generated_contents"("subject_type", "subject_id", "section");

-- CreateIndex
CREATE INDEX "content_fragments_fragment_id_idx" ON "content_fragments"("fragment_id");

-- CreateIndex
CREATE UNIQUE INDEX "translations_content_id_locale_key" ON "translations"("content_id", "locale");

-- CreateIndex
CREATE UNIQUE INDEX "generation_items_reservation_id_key" ON "generation_items"("reservation_id");

-- AddForeignKey
ALTER TABLE "generator_tokens" ADD CONSTRAINT "generator_tokens_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_facts" ADD CONSTRAINT "work_facts_work_id_fkey" FOREIGN KEY ("work_id") REFERENCES "works"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_facts" ADD CONSTRAINT "work_facts_fragment_id_fkey" FOREIGN KEY ("fragment_id") REFERENCES "source_fragments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_facts" ADD CONSTRAINT "work_facts_confirmed_by_id_fkey" FOREIGN KEY ("confirmed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movements" ADD CONSTRAINT "movements_work_id_fkey" FOREIGN KEY ("work_id") REFERENCES "works"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movements" ADD CONSTRAINT "movements_fragment_id_fkey" FOREIGN KEY ("fragment_id") REFERENCES "source_fragments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movements" ADD CONSTRAINT "movements_confirmed_by_id_fkey" FOREIGN KEY ("confirmed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "generated_contents" ADD CONSTRAINT "generated_contents_reviewed_by_id_fkey" FOREIGN KEY ("reviewed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_fragments" ADD CONSTRAINT "content_fragments_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "generated_contents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_fragments" ADD CONSTRAINT "content_fragments_fragment_id_fkey" FOREIGN KEY ("fragment_id") REFERENCES "source_fragments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "translations" ADD CONSTRAINT "translations_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "generated_contents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Un token caduca siempre después de crearse.
ALTER TABLE "generator_tokens" ADD CONSTRAINT "generator_tokens_expires_check" CHECK ("expires_at" > "created_at");

-- Solo hay un token activo: crear otro revoca el anterior (F-22).
CREATE UNIQUE INDEX "generator_tokens_one_active_key" ON "generator_tokens" ((true)) WHERE "revoked_at" IS NULL;

-- Un dato de Wikipedia leído por la IA cita su fragmento; los demás, su dirección.
ALTER TABLE "work_facts" ADD CONSTRAINT "work_facts_source_check"
    CHECK (("source" = 'WIKIPEDIA_AI') = ("fragment_id" IS NOT NULL));
ALTER TABLE "movements" ADD CONSTRAINT "movements_source_check"
    CHECK (("source" = 'WIKIPEDIA_AI') = ("fragment_id" IS NOT NULL));

