ALTER TABLE "health_reports" ADD COLUMN "author_id" UUID;
ALTER TABLE "report_notes" ADD COLUMN "author_id" UUID;

UPDATE "health_reports" SET "author_id" = (SELECT "id" FROM "dentists" ORDER BY "id" LIMIT 1) WHERE "author_id" IS NULL;
UPDATE "report_notes" SET "author_id" = (SELECT "id" FROM "dentists" ORDER BY "id" LIMIT 1) WHERE "author_id" IS NULL;

ALTER TABLE "health_reports" ALTER COLUMN "author_id" SET NOT NULL;
ALTER TABLE "report_notes" ALTER COLUMN "author_id" SET NOT NULL;

ALTER TABLE "health_reports" ADD CONSTRAINT "health_reports_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "dentists"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "report_notes" ADD CONSTRAINT "report_notes_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "dentists"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
