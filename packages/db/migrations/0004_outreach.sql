CREATE TABLE "campaigns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"template_id" uuid NOT NULL,
	"follow_up_template_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"attach_resume" boolean DEFAULT true NOT NULL,
	"use_ai" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "campaigns_status_check" CHECK ("campaigns"."status" in ('active', 'paused')),
	CONSTRAINT "campaigns_follow_ups_check" CHECK (cardinality("campaigns"."follow_up_template_ids") <= 3)
);
--> statement-breakpoint
ALTER TABLE "campaigns" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "email_events" (
	"id" uuid PRIMARY KEY NOT NULL,
	"email_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"type" text NOT NULL,
	"detail" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "email_events_type_check" CHECK ("email_events"."type" in ('approved', 'sent', 'retry', 'failed', 'replied', 'bounced', 'opted_out', 'cancelled'))
);
--> statement-breakpoint
ALTER TABLE "email_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "outbound_emails" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"campaign_id" uuid NOT NULL,
	"thread_id" uuid NOT NULL,
	"step" integer DEFAULT 0 NOT NULL,
	"contact_id" uuid,
	"company_id" uuid NOT NULL,
	"job_id" uuid,
	"to_email" text NOT NULL,
	"subject" text NOT NULL,
	"body" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"scheduled_at" timestamp with time zone,
	"sent_at" timestamp with time zone,
	"message_id" text,
	"error" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "outbound_emails_status_check" CHECK ("outbound_emails"."status" in ('draft', 'queued', 'sending', 'sent', 'replied', 'bounced', 'failed', 'cancelled')),
	CONSTRAINT "outbound_emails_step_check" CHECK ("outbound_emails"."step" between 0 and 3),
	CONSTRAINT "outbound_emails_attempts_check" CHECK ("outbound_emails"."attempts" >= 0)
);
--> statement-breakpoint
ALTER TABLE "outbound_emails" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "suppressions" (
	"user_id" uuid NOT NULL,
	"email" text NOT NULL,
	"reason" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "suppressions_user_id_email_pk" PRIMARY KEY("user_id","email"),
	CONSTRAINT "suppressions_reason_check" CHECK ("suppressions"."reason" in ('bounced', 'opt_out', 'manual'))
);
--> statement-breakpoint
ALTER TABLE "suppressions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"subject" text DEFAULT '' NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "templates_kind_check" CHECK ("templates"."kind" in ('initial', 'follow_up'))
);
--> statement-breakpoint
ALTER TABLE "templates" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "job_matches" ALTER COLUMN "ai_score" SET DATA TYPE numeric(2, 1);--> statement-breakpoint
ALTER TABLE "job_matches" ADD COLUMN "ai_scored_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "imap_state" jsonb;--> statement-breakpoint
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_template_id_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."templates"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_events" ADD CONSTRAINT "email_events_email_id_outbound_emails_id_fk" FOREIGN KEY ("email_id") REFERENCES "public"."outbound_emails"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_events" ADD CONSTRAINT "email_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outbound_emails" ADD CONSTRAINT "outbound_emails_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outbound_emails" ADD CONSTRAINT "outbound_emails_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outbound_emails" ADD CONSTRAINT "outbound_emails_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outbound_emails" ADD CONSTRAINT "outbound_emails_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outbound_emails" ADD CONSTRAINT "outbound_emails_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "suppressions" ADD CONSTRAINT "suppressions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "templates" ADD CONSTRAINT "templates_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "campaigns_user_id_index" ON "campaigns" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "campaigns_template_id_index" ON "campaigns" USING btree ("template_id");--> statement-breakpoint
CREATE INDEX "email_events_email_id_index" ON "email_events" USING btree ("email_id");--> statement-breakpoint
CREATE INDEX "email_events_user_id_type_created_at_index" ON "email_events" USING btree ("user_id","type","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "outbound_emails_thread_id_step_index" ON "outbound_emails" USING btree ("thread_id","step");--> statement-breakpoint
CREATE UNIQUE INDEX "outbound_emails_one_thread_per_address" ON "outbound_emails" USING btree ("user_id","to_email") WHERE "outbound_emails"."step" = 0 and "outbound_emails"."status" not in ('cancelled', 'failed');--> statement-breakpoint
CREATE INDEX "outbound_emails_due" ON "outbound_emails" USING btree ("scheduled_at") WHERE "outbound_emails"."status" = 'queued';--> statement-breakpoint
CREATE INDEX "outbound_emails_user_id_status_index" ON "outbound_emails" USING btree ("user_id","status");--> statement-breakpoint
CREATE INDEX "outbound_emails_user_id_company_id_created_at_index" ON "outbound_emails" USING btree ("user_id","company_id","created_at");--> statement-breakpoint
CREATE INDEX "outbound_emails_user_id_sent_at_index" ON "outbound_emails" USING btree ("user_id","sent_at");--> statement-breakpoint
CREATE INDEX "outbound_emails_message_id_index" ON "outbound_emails" USING btree ("message_id");--> statement-breakpoint
CREATE INDEX "outbound_emails_campaign_id_index" ON "outbound_emails" USING btree ("campaign_id");--> statement-breakpoint
CREATE INDEX "outbound_emails_contact_id_index" ON "outbound_emails" USING btree ("contact_id");--> statement-breakpoint
CREATE INDEX "outbound_emails_company_id_index" ON "outbound_emails" USING btree ("company_id");--> statement-breakpoint
CREATE INDEX "outbound_emails_job_id_index" ON "outbound_emails" USING btree ("job_id");--> statement-breakpoint
CREATE INDEX "templates_user_id_index" ON "templates" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "job_matches" ADD CONSTRAINT "job_matches_ai_score_check" CHECK ("job_matches"."ai_score" is null or "job_matches"."ai_score" between 1 and 5);