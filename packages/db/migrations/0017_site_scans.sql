CREATE TABLE "site_checks" (
	"user_id" uuid NOT NULL,
	"site" text NOT NULL,
	"status" text NOT NULL,
	"jobs" integer NOT NULL,
	"error" text,
	"checked_at" timestamp with time zone NOT NULL,
	CONSTRAINT "site_checks_user_id_site_pk" PRIMARY KEY("user_id","site"),
	CONSTRAINT "site_checks_status_check" CHECK ("site_checks"."status" in ('ok', 'failed'))
);
--> statement-breakpoint
ALTER TABLE "site_checks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "site_scans" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone,
	"total" integer NOT NULL,
	"added" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "site_scans" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "site_checks" ADD CONSTRAINT "site_checks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_scans" ADD CONSTRAINT "site_scans_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;