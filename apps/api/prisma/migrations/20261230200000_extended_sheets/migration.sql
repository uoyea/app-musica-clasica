-- Fichas extensas (specs/fichas-extensas.md): «La obra» pasa a tener apartados y «Cómo es», varios
-- párrafos. Las secciones generadas con el formato anterior solo existen en el PC del autor: se
-- borran (sus traducciones y citas, en cascada) y sus obras vuelven a la cola. Los datos básicos se
-- conservan.

-- La última entrega hecha de cada obra vuelve a la cola, salvo que ya tenga otra abierta: una obra
-- está una sola vez en la cola. Quienes la pidieron siguen asociados y recibirán el aviso otra vez.
UPDATE "generation_items" AS item
SET "status" = 'PENDING',
    "failure_reason" = NULL,
    "reservation_id" = NULL,
    "reserved_until" = NULL,
    "finished_at" = NULL
WHERE item."id" IN (
  SELECT DISTINCT ON (done."subject_id") done."id"
  FROM "generation_items" AS done
  WHERE done."subject_type" = 'WORK'
    AND done."status" = 'DONE'
    AND done."subject_id" IN (
      SELECT "subject_id" FROM "generated_contents"
      WHERE "subject_type" = 'WORK' AND "section" IN ('ABOUT', 'FORM_OVERVIEW')
    )
    AND NOT EXISTS (
      SELECT 1 FROM "generation_items" AS open
      WHERE open."subject_type" = done."subject_type"
        AND open."subject_id" = done."subject_id"
        AND open."status" IN ('PENDING', 'RESERVED', 'FAILED')
    )
  ORDER BY done."subject_id", done."finished_at" DESC NULLS LAST
);

DELETE FROM "generated_contents"
WHERE "subject_type" = 'WORK' AND "section" IN ('ABOUT', 'FORM_OVERVIEW');
