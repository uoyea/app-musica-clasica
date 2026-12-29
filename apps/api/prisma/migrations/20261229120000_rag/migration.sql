-- RAG (specs/rag.md): textos fiables de cada obra y compositor, partidos en fragmentos con su embedding.

-- CreateEnum
CREATE TYPE "SourcesStatus" AS ENUM ('PENDING', 'OWN_ARTICLE', 'NO_ARTICLE');

-- CreateEnum
CREATE TYPE "SourceType" AS ENUM ('WIKIPEDIA', 'TEXTBOOK', 'BOOK');

-- AlterTable
ALTER TABLE "works" ADD COLUMN     "embedding" vector(384),
ADD COLUMN     "embedding_model" VARCHAR(100),
ADD COLUMN     "embedding_text_hash" VARCHAR(64),
ADD COLUMN     "sources_checked_at" TIMESTAMPTZ(3),
ADD COLUMN     "sources_status" "SourcesStatus" NOT NULL DEFAULT 'PENDING';

-- CreateTable
CREATE TABLE "source_documents" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "type" "SourceType" NOT NULL,
    "language" VARCHAR(5) NOT NULL,
    "title" VARCHAR(300) NOT NULL,
    "author" VARCHAR(300),
    "year" SMALLINT,
    "url" VARCHAR(2000) NOT NULL,
    "revision_id" VARCHAR(64) NOT NULL,
    "license" VARCHAR(50) NOT NULL,
    "fetched_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "work_id" UUID,
    "composer_id" UUID,

    CONSTRAINT "source_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "source_fragments" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "document_id" UUID NOT NULL,
    "section" VARCHAR(500) NOT NULL,
    "position" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "embedding" vector(384) NOT NULL,
    "embedding_model" VARCHAR(100) NOT NULL,

    CONSTRAINT "source_fragments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "source_documents_work_id_idx" ON "source_documents"("work_id");

-- CreateIndex
CREATE INDEX "source_documents_composer_id_idx" ON "source_documents"("composer_id");

-- CreateIndex
CREATE UNIQUE INDEX "source_documents_type_language_title_revision_id_key" ON "source_documents"("type", "language", "title", "revision_id");

-- CreateIndex
CREATE UNIQUE INDEX "source_fragments_document_id_position_key" ON "source_fragments"("document_id", "position");

-- AddForeignKey
ALTER TABLE "source_documents" ADD CONSTRAINT "source_documents_work_id_fkey" FOREIGN KEY ("work_id") REFERENCES "works"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "source_documents" ADD CONSTRAINT "source_documents_composer_id_fkey" FOREIGN KEY ("composer_id") REFERENCES "composers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "source_fragments" ADD CONSTRAINT "source_fragments_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "source_documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Un documento es de una obra o de un compositor, nunca de los dos.
ALTER TABLE "source_documents" ADD CONSTRAINT "source_documents_one_owner"
  CHECK (("work_id" IS NULL) <> ("composer_id" IS NULL));

-- Búsqueda por parecido en el catálogo (F-02, F-11 y F-12). Los fragmentos no lo necesitan: siempre
-- se buscan dentro de una obra.
CREATE INDEX "works_embedding_idx" ON "works" USING hnsw ("embedding" vector_cosine_ops);
