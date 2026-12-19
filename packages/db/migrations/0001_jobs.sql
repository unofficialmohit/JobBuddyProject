CREATE TABLE "companies" (
	"id" uuid PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"domain" text,
	"ats_type" text,
	"ats_slug" text,
	"careers_url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "companies_key_unique" UNIQUE("key")
);
--> statement-breakpoint
ALTER TABLE "companies" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "job_matches" (
	"user_id" uuid NOT NULL,
	"job_id" uuid NOT NULL,
	"score" integer NOT NULL,
	"bucket" text NOT NULL,
	"reasons" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"matched_skills" text[] DEFAULT '{}'::text[] NOT NULL,
	"missing_skills" text[] DEFAULT '{}'::text[] NOT NULL,
	"ai_score" integer,
	"ai_reason" text,
	"status" text DEFAULT 'new' NOT NULL,
	"previous_status" text,
	"status_changed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "job_matches_user_id_job_id_pk" PRIMARY KEY("user_id","job_id"),
	CONSTRAINT "job_matches_bucket_check" CHECK ("job_matches"."bucket" in ('qualified', 'review', 'rejected')),
	CONSTRAINT "job_matches_status_check" CHECK ("job_matches"."status" in ('new', 'shortlisted', 'dismissed')),
	CONSTRAINT "job_matches_score_check" CHECK ("job_matches"."score" between 0 and 100)
);
--> statement-breakpoint
ALTER TABLE "job_matches" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "jobs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"source" text NOT NULL,
	"external_id" text NOT NULL,
	"company_id" uuid NOT NULL,
	"title" text NOT NULL,
	"location" text,
	"work_mode" text,
	"salary_min" integer,
	"salary_max" integer,
	"salary_currency" text,
	"salary_period" text,
	"description" text DEFAULT '' NOT NULL,
	"url" text NOT NULL,
	"posted_at" timestamp with time zone,
	"hash" text NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "jobs_hash_unique" UNIQUE("hash"),
	CONSTRAINT "jobs_source_check" CHECK ("jobs"."source" in ('greenhouse', 'lever', 'ashby', 'workday', 'remotive', 'remoteok', 'jobicy', 'himalayas', 'arbeitnow', 'weworkremotely', 'hackernews', 'adzuna', 'careerjet', 'manual')),
	CONSTRAINT "jobs_work_mode_check" CHECK ("jobs"."work_mode" is null or "jobs"."work_mode" in ('remote', 'hybrid', 'office')),
	CONSTRAINT "jobs_salary_period_check" CHECK ("jobs"."salary_period" is null or "jobs"."salary_period" in ('month', 'year'))
);
--> statement-breakpoint
ALTER TABLE "jobs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "refresh_runs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"trigger" text NOT NULL,
	"result" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "refresh_runs_trigger_check" CHECK ("refresh_runs"."trigger" in ('manual', 'schedule'))
);
--> statement-breakpoint
ALTER TABLE "refresh_runs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "scheduler_locks" (
	"name" text PRIMARY KEY NOT NULL,
	"holder" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "scheduler_locks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "profiles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "refresh_tokens" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "resumes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "user_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "country" text DEFAULT 'in' NOT NULL;--> statement-breakpoint
ALTER TABLE "job_matches" ADD CONSTRAINT "job_matches_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_matches" ADD CONSTRAINT "job_matches_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refresh_runs" ADD CONSTRAINT "refresh_runs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "companies_ats_type_index" ON "companies" USING btree ("ats_type");--> statement-breakpoint
CREATE INDEX "job_matches_user_id_bucket_score_index" ON "job_matches" USING btree ("user_id","bucket","score");--> statement-breakpoint
CREATE INDEX "job_matches_job_id_index" ON "job_matches" USING btree ("job_id");--> statement-breakpoint
CREATE UNIQUE INDEX "jobs_source_external_id_index" ON "jobs" USING btree ("source","external_id");--> statement-breakpoint
CREATE INDEX "jobs_company_id_index" ON "jobs" USING btree ("company_id");--> statement-breakpoint
CREATE INDEX "jobs_archived_posted_at_index" ON "jobs" USING btree ("archived","posted_at");--> statement-breakpoint
CREATE INDEX "refresh_runs_user_id_created_at_index" ON "refresh_runs" USING btree ("user_id","created_at");