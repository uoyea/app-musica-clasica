-- Cola de fichas de F-22 y peticiones y avisos de F-03 (parte 1).

-- CreateEnum
CREATE TYPE "SubjectType" AS ENUM ('WORK', 'COMPOSER', 'TERM');

-- CreateEnum
CREATE TYPE "GenerationOrigin" AS ENUM ('BATCH', 'REQUEST', 'REGENERATION');

-- CreateEnum
CREATE TYPE "GenerationStatus" AS ENUM ('PENDING', 'RESERVED', 'DONE', 'SKIPPED', 'FAILED', 'DISCARDED');

-- CreateEnum
CREATE TYPE "NoticeType" AS ENUM ('SHEET_READY', 'SHEET_DISCARDED');

-- CreateTable
CREATE TABLE "generation_items" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "origin" "GenerationOrigin" NOT NULL,
    "subject_type" "SubjectType" NOT NULL,
    "subject_id" UUID NOT NULL,
    "status" "GenerationStatus" NOT NULL DEFAULT 'PENDING',
    "failure_reason" VARCHAR(500),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMPTZ(3),

    CONSTRAINT "generation_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sheet_requests" (
    "item_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sheet_requests_pkey" PRIMARY KEY ("item_id","user_id")
);

-- CreateTable
CREATE TABLE "notices" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "user_id" UUID NOT NULL,
    "type" "NoticeType" NOT NULL,
    "work_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "read_at" TIMESTAMPTZ(3),

    CONSTRAINT "notices_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "generation_items_subject_type_subject_id_idx" ON "generation_items"("subject_type", "subject_id");

-- CreateIndex
CREATE INDEX "generation_items_status_idx" ON "generation_items"("status");

-- CreateIndex
CREATE INDEX "sheet_requests_user_id_idx" ON "sheet_requests"("user_id");

-- CreateIndex
CREATE INDEX "notices_user_id_read_at_idx" ON "notices"("user_id", "read_at");

-- CreateIndex
CREATE INDEX "notices_created_at_idx" ON "notices"("created_at");

-- AddForeignKey
ALTER TABLE "sheet_requests" ADD CONSTRAINT "sheet_requests_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "generation_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sheet_requests" ADD CONSTRAINT "sheet_requests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notices" ADD CONSTRAINT "notices_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notices" ADD CONSTRAINT "notices_work_id_fkey" FOREIGN KEY ("work_id") REFERENCES "works"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Una obra, un compositor o un término está una sola vez en la cola mientras no termina (F-22).
CREATE UNIQUE INDEX "generation_items_open_subject_key" ON "generation_items"("subject_type", "subject_id")
    WHERE "status" IN ('PENDING', 'RESERVED', 'FAILED');
