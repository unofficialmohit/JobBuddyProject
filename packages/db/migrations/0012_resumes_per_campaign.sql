ALTER TABLE "resumes" ALTER COLUMN "is_primary" SET DEFAULT false;--> statement-breakpoint
ALTER TABLE "campaigns" ADD COLUMN "resume_id" uuid;--> statement-breakpoint
ALTER TABLE "resumes" ADD COLUMN "name" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_resume_id_resumes_id_fk" FOREIGN KEY ("resume_id") REFERENCES "public"."resumes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "campaigns_resume_id_index" ON "campaigns" USING btree ("resume_id");--> statement-breakpoint
UPDATE "resumes" SET "name" = regexp_replace("file_name", '\.pdf$', '', 'i') WHERE "name" = '';--> statement-breakpoint
UPDATE "resumes" SET "is_primary" = false;--> statement-breakpoint
UPDATE "resumes" SET "is_primary" = true WHERE "id" IN (SELECT DISTINCT ON ("user_id") "id" FROM "resumes" ORDER BY "user_id", "created_at" DESC, "id" DESC);--> statement-breakpoint
CREATE UNIQUE INDEX "resumes_one_default" ON "resumes" USING btree ("user_id") WHERE "resumes"."is_primary";