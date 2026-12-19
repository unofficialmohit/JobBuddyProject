CREATE TABLE "contact_lookups" (
	"user_id" uuid NOT NULL,
	"company_id" uuid NOT NULL,
	"step" text NOT NULL,
	"found" integer DEFAULT 0 NOT NULL,
	"checked_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "contact_lookups_user_id_company_id_step_pk" PRIMARY KEY("user_id","company_id","step"),
	CONSTRAINT "contact_lookups_step_check" CHECK ("contact_lookups"."step" in ('job_post', 'website', 'hunter', 'tomba', 'snov', 'apollo', 'pattern'))
);
--> statement-breakpoint
ALTER TABLE "contact_lookups" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "contacts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"company_id" uuid NOT NULL,
	"name" text,
	"role" text,
	"email" text NOT NULL,
	"source" text NOT NULL,
	"confidence" text NOT NULL,
	"verified" boolean DEFAULT false NOT NULL,
	"source_url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "contacts_source_check" CHECK ("contacts"."source" in ('job_post', 'website', 'hunter', 'tomba', 'snov', 'apollo', 'pattern', 'manual', 'csv')),
	CONSTRAINT "contacts_confidence_check" CHECK ("contacts"."confidence" in ('high', 'medium', 'low'))
);
--> statement-breakpoint
ALTER TABLE "contacts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "contact_lookups" ADD CONSTRAINT "contact_lookups_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_lookups" ADD CONSTRAINT "contact_lookups_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "contact_lookups_company_id_index" ON "contact_lookups" USING btree ("company_id");--> statement-breakpoint
CREATE UNIQUE INDEX "contacts_user_id_email_index" ON "contacts" USING btree ("user_id","email");--> statement-breakpoint
CREATE INDEX "contacts_user_id_company_id_index" ON "contacts" USING btree ("user_id","company_id");--> statement-breakpoint
CREATE INDEX "contacts_company_id_index" ON "contacts" USING btree ("company_id");