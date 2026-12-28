CREATE TABLE "blocked_companies" (
	"user_id" uuid NOT NULL,
	"company_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "blocked_companies_user_id_company_id_pk" PRIMARY KEY("user_id","company_id")
);
--> statement-breakpoint
ALTER TABLE "blocked_companies" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "email_messages" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"email_id" uuid NOT NULL,
	"thread_id" uuid NOT NULL,
	"direction" text NOT NULL,
	"address" text NOT NULL,
	"name" text,
	"reply_to" text,
	"subject" text NOT NULL,
	"body" text NOT NULL,
	"message_id" text,
	"auto" boolean DEFAULT false NOT NULL,
	"attachments" text[] DEFAULT '{}' NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "email_messages_direction_check" CHECK ("email_messages"."direction" in ('in', 'out'))
);
--> statement-breakpoint
ALTER TABLE "email_messages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "job_matches" ADD COLUMN "resume_id" uuid;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "reposted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "resumes" ADD COLUMN "job_id" uuid;--> statement-breakpoint
ALTER TABLE "resumes" ADD COLUMN "notes" jsonb;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "hide_emailed_jobs" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "blocked_companies" ADD CONSTRAINT "blocked_companies_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "blocked_companies" ADD CONSTRAINT "blocked_companies_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_messages" ADD CONSTRAINT "email_messages_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_messages" ADD CONSTRAINT "email_messages_email_id_outbound_emails_id_fk" FOREIGN KEY ("email_id") REFERENCES "public"."outbound_emails"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "blocked_companies_company_id_index" ON "blocked_companies" USING btree ("company_id");--> statement-breakpoint
CREATE UNIQUE INDEX "email_messages_user_id_message_id_index" ON "email_messages" USING btree ("user_id","message_id");--> statement-breakpoint
CREATE INDEX "email_messages_user_id_thread_id_at_index" ON "email_messages" USING btree ("user_id","thread_id","at");--> statement-breakpoint
CREATE INDEX "email_messages_email_id_index" ON "email_messages" USING btree ("email_id");--> statement-breakpoint
ALTER TABLE "job_matches" ADD CONSTRAINT "job_matches_resume_id_resumes_id_fk" FOREIGN KEY ("resume_id") REFERENCES "public"."resumes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "resumes" ADD CONSTRAINT "resumes_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "job_matches_resume_id_index" ON "job_matches" USING btree ("resume_id");--> statement-breakpoint
CREATE INDEX "resumes_job_id_index" ON "resumes" USING btree ("job_id");--> statement-breakpoint
CREATE UNIQUE INDEX "resumes_one_per_job" ON "resumes" USING btree ("user_id","job_id") WHERE "resumes"."job_id" is not null;--> statement-breakpoint
ALTER TABLE "resumes" ADD CONSTRAINT "resumes_default_check" CHECK (not ("resumes"."is_primary" and "resumes"."job_id" is not null));