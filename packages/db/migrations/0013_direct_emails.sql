DROP INDEX "outbound_emails_one_thread_per_address";--> statement-breakpoint
ALTER TABLE "outbound_emails" ALTER COLUMN "campaign_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "outbound_emails" ADD COLUMN "attachment_name" text;--> statement-breakpoint
CREATE INDEX "outbound_emails_to" ON "outbound_emails" USING btree ("user_id","to_email");