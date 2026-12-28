-- Búsqueda del catálogo (F-02, parte 1).
-- CreateEnum
CREATE TYPE "SearchNameSource" AS ENUM ('ORIGINAL', 'WIKIDATA', 'RULES', 'MANUAL', 'CATALOG');

-- AlterTable
ALTER TABLE "composers" ADD COLUMN "short_code" VARCHAR(5);

-- AlterTable
ALTER TABLE "works" ADD COLUMN "short_code" VARCHAR(5);

-- Las filas que ya estaban reciben su código: 5 letras minúsculas y números al azar, sin repetir.
CREATE FUNCTION pg_temp.random_short_code() RETURNS text LANGUAGE sql VOLATILE AS $$
  SELECT string_agg(substr('abcdefghijklmnopqrstuvwxyz0123456789', 1 + floor(random() * 36)::int, 1), '')
  FROM generate_series(1, 5)
$$;

DO $$
BEGIN
  LOOP
    UPDATE "composers" SET "short_code" = pg_temp.random_short_code()
    WHERE "short_code" IS NULL OR "id" IN (
      SELECT "id" FROM (
        SELECT "id", row_number() OVER (PARTITION BY "short_code" ORDER BY "id") AS "n" FROM "composers"
      ) AS "repeated" WHERE "n" > 1
    );
    EXIT WHEN NOT EXISTS (SELECT 1 FROM "composers" GROUP BY "short_code" HAVING count(*) > 1);
  END LOOP;
END $$;
ALTER TABLE "composers" ALTER COLUMN "short_code" SET NOT NULL;

DO $$
BEGIN
  LOOP
    UPDATE "works" SET "short_code" = pg_temp.random_short_code()
    WHERE "short_code" IS NULL OR "id" IN (
      SELECT "id" FROM (
        SELECT "id", row_number() OVER (PARTITION BY "short_code" ORDER BY "id") AS "n" FROM "works"
      ) AS "repeated" WHERE "n" > 1
    );
    EXIT WHEN NOT EXISTS (SELECT 1 FROM "works" GROUP BY "short_code" HAVING count(*) > 1);
  END LOOP;
END $$;
ALTER TABLE "works" ALTER COLUMN "short_code" SET NOT NULL;

-- CreateTable
CREATE TABLE "search_names" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "work_id" UUID,
    "composer_id" UUID,
    "locale" VARCHAR(5),
    "name" VARCHAR(300) NOT NULL,
    "normalized_name" VARCHAR(300) NOT NULL,
    "source" "SearchNameSource" NOT NULL,

    CONSTRAINT "search_names_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "search_names_work_id_idx" ON "search_names"("work_id");

-- CreateIndex
CREATE INDEX "search_names_composer_id_idx" ON "search_names"("composer_id");

-- CreateIndex
CREATE INDEX "search_names_source_normalized_name_idx" ON "search_names"("source", "normalized_name");

-- CreateIndex
CREATE INDEX "search_names_normalized_name_idx" ON "search_names" USING GIN ("normalized_name" gin_trgm_ops);

-- CreateIndex
CREATE UNIQUE INDEX "composers_short_code_key" ON "composers"("short_code");

-- CreateIndex
CREATE UNIQUE INDEX "works_short_code_key" ON "works"("short_code");

-- AddForeignKey
ALTER TABLE "search_names" ADD CONSTRAINT "search_names_work_id_fkey" FOREIGN KEY ("work_id") REFERENCES "works"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "search_names" ADD CONSTRAINT "search_names_composer_id_fkey" FOREIGN KEY ("composer_id") REFERENCES "composers"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Cada nombre es de una obra o de un compositor, nunca de los dos ni de ninguno.
ALTER TABLE "search_names" ADD CONSTRAINT "search_names_owner_check" CHECK (("work_id" IS NULL) <> ("composer_id" IS NULL));
-- El código corto solo admite letras minúsculas y números.
ALTER TABLE "composers" ADD CONSTRAINT "composers_short_code_check" CHECK ("short_code" ~ '^[a-z0-9]{5}$');
ALTER TABLE "works" ADD CONSTRAINT "works_short_code_check" CHECK ("short_code" ~ '^[a-z0-9]{5}$');
