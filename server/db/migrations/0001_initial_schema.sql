CREATE TABLE "account_members" (
	"account_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "account_members_account_id_user_id_pk" PRIMARY KEY("account_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "account_members" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "bank_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"iban" text,
	"currency" text DEFAULT 'EUR' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "bank_accounts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"issuer" text NOT NULL,
	"subject" text NOT NULL,
	"display_name" text,
	"email" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_issuer_subject_unique" UNIQUE("issuer","subject")
);
--> statement-breakpoint
ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "account_members" ADD CONSTRAINT "account_members_account_id_bank_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."bank_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "account_members" ADD CONSTRAINT "account_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "account_members_select_self" ON "account_members" AS PERMISSIVE FOR SELECT TO "badavis_app" USING ("account_members"."user_id" = app_current_user_id());--> statement-breakpoint
CREATE POLICY "bank_accounts_select_member" ON "bank_accounts" AS PERMISSIVE FOR SELECT TO "badavis_app" USING (exists (select 1 from account_members m where m.account_id = "bank_accounts"."id" and m.user_id = app_current_user_id()));--> statement-breakpoint
CREATE POLICY "bank_accounts_update_member" ON "bank_accounts" AS PERMISSIVE FOR UPDATE TO "badavis_app" USING (exists (select 1 from account_members m where m.account_id = "bank_accounts"."id" and m.user_id = app_current_user_id())) WITH CHECK (exists (select 1 from account_members m where m.account_id = "bank_accounts"."id" and m.user_id = app_current_user_id()));--> statement-breakpoint
CREATE POLICY "bank_accounts_delete_member" ON "bank_accounts" AS PERMISSIVE FOR DELETE TO "badavis_app" USING (exists (select 1 from account_members m where m.account_id = "bank_accounts"."id" and m.user_id = app_current_user_id()));--> statement-breakpoint
CREATE POLICY "users_select_self" ON "users" AS PERMISSIVE FOR SELECT TO "badavis_app" USING ("users"."id" = app_current_user_id());