-- Búsqueda de usuarios sin distinguir acentos (F-18). Viene con PostgreSQL.
CREATE EXTENSION IF NOT EXISTS unaccent;

-- CreateEnum
CREATE TYPE "LogLevel" AS ENUM ('INFO', 'WARN', 'ERROR');

-- CreateEnum
CREATE TYPE "LogSource" AS ENUM ('SERVER', 'WEB');

-- CreateTable
CREATE TABLE "role_changes" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "user_id" UUID,
    "changed_by_id" UUID,
    "from_role" "Role" NOT NULL,
    "to_role" "Role" NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "role_changes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "app_logs" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "level" "LogLevel" NOT NULL,
    "source" "LogSource" NOT NULL,
    "context" VARCHAR(100),
    "message" VARCHAR(2000) NOT NULL,
    "request_id" VARCHAR(64),
    "user_id" UUID,
    "method" VARCHAR(10),
    "path" VARCHAR(512),
    "status" SMALLINT,
    "duration_ms" INTEGER,
    "stack" VARCHAR(16000),
    "meta" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "app_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "role_changes_created_at_idx" ON "role_changes"("created_at");

-- CreateIndex
CREATE INDEX "app_logs_created_at_idx" ON "app_logs"("created_at");

-- CreateIndex
CREATE INDEX "app_logs_level_created_at_idx" ON "app_logs"("level", "created_at");

-- CreateIndex
CREATE INDEX "app_logs_request_id_idx" ON "app_logs"("request_id");

-- AddForeignKey
ALTER TABLE "role_changes" ADD CONSTRAINT "role_changes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_changes" ADD CONSTRAINT "role_changes_changed_by_id_fkey" FOREIGN KEY ("changed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

