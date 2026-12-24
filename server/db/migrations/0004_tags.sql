-- Moved to the top by hand: the foreign key of transaction_tags needs this constraint.
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_accountId_id_unique" UNIQUE("account_id","id");--> statement-breakpoint
CREATE TABLE "tag_rules" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "tag_rules_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"account_id" uuid NOT NULL,
	"tag_id" uuid NOT NULL,
	"field" text NOT NULL,
	"pattern" text NOT NULL,
	"is_regex" boolean NOT NULL,
	CONSTRAINT "tag_rules_field_valid" CHECK ("tag_rules"."field" in ('counterparty', 'purpose', 'counterparty_iban')),
	CONSTRAINT "tag_rules_pattern_not_blank" CHECK ("tag_rules"."pattern" ~ '\S')
);
--> statement-breakpoint
ALTER TABLE "tag_rules" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "tags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"name" text NOT NULL,
	"color" text NOT NULL,
	"position" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tags_accountId_id_unique" UNIQUE("account_id","id"),
	CONSTRAINT "tags_name_unique" UNIQUE("account_id","name"),
	CONSTRAINT "tags_color_valid" CHECK ("tags"."color" ~ '^#[0-9a-f]{6}$')
);
--> statement-breakpoint
ALTER TABLE "tags" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "transaction_tags" (
	"account_id" uuid NOT NULL,
	"transaction_id" bigint NOT NULL,
	"tag_id" uuid NOT NULL,
	CONSTRAINT "transaction_tags_transaction_id_tag_id_pk" PRIMARY KEY("transaction_id","tag_id")
);
--> statement-breakpoint
ALTER TABLE "transaction_tags" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "tag_rules" ADD CONSTRAINT "tag_rules_tag_fk" FOREIGN KEY ("account_id","tag_id") REFERENCES "public"."tags"("account_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tags" ADD CONSTRAINT "tags_account_id_bank_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."bank_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transaction_tags" ADD CONSTRAINT "transaction_tags_transaction_fk" FOREIGN KEY ("account_id","transaction_id") REFERENCES "public"."transactions"("account_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transaction_tags" ADD CONSTRAINT "transaction_tags_tag_fk" FOREIGN KEY ("account_id","tag_id") REFERENCES "public"."tags"("account_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tag_rules_account_id_tag_id_index" ON "tag_rules" USING btree ("account_id","tag_id");--> statement-breakpoint
CREATE INDEX "transaction_tags_account_id_tag_id_index" ON "transaction_tags" USING btree ("account_id","tag_id");--> statement-breakpoint
CREATE POLICY "tag_rules_select_member" ON "tag_rules" AS PERMISSIVE FOR SELECT TO "badavis_app" USING (exists (select 1 from account_members m where m.account_id = "tag_rules"."account_id" and m.user_id = app_current_user_id()));--> statement-breakpoint
CREATE POLICY "tag_rules_insert_member" ON "tag_rules" AS PERMISSIVE FOR INSERT TO "badavis_app" WITH CHECK (exists (select 1 from account_members m where m.account_id = "tag_rules"."account_id" and m.user_id = app_current_user_id()));--> statement-breakpoint
CREATE POLICY "tag_rules_delete_member" ON "tag_rules" AS PERMISSIVE FOR DELETE TO "badavis_app" USING (exists (select 1 from account_members m where m.account_id = "tag_rules"."account_id" and m.user_id = app_current_user_id()));--> statement-breakpoint
CREATE POLICY "tags_select_member" ON "tags" AS PERMISSIVE FOR SELECT TO "badavis_app" USING (exists (select 1 from account_members m where m.account_id = "tags"."account_id" and m.user_id = app_current_user_id()));--> statement-breakpoint
CREATE POLICY "tags_insert_member" ON "tags" AS PERMISSIVE FOR INSERT TO "badavis_app" WITH CHECK (exists (select 1 from account_members m where m.account_id = "tags"."account_id" and m.user_id = app_current_user_id()));--> statement-breakpoint
CREATE POLICY "tags_update_member" ON "tags" AS PERMISSIVE FOR UPDATE TO "badavis_app" USING (exists (select 1 from account_members m where m.account_id = "tags"."account_id" and m.user_id = app_current_user_id())) WITH CHECK (exists (select 1 from account_members m where m.account_id = "tags"."account_id" and m.user_id = app_current_user_id()));--> statement-breakpoint
CREATE POLICY "tags_delete_member" ON "tags" AS PERMISSIVE FOR DELETE TO "badavis_app" USING (exists (select 1 from account_members m where m.account_id = "tags"."account_id" and m.user_id = app_current_user_id()));--> statement-breakpoint
CREATE POLICY "transaction_tags_select_member" ON "transaction_tags" AS PERMISSIVE FOR SELECT TO "badavis_app" USING (exists (select 1 from account_members m where m.account_id = "transaction_tags"."account_id" and m.user_id = app_current_user_id()));--> statement-breakpoint
CREATE POLICY "transaction_tags_insert_member" ON "transaction_tags" AS PERMISSIVE FOR INSERT TO "badavis_app" WITH CHECK (exists (select 1 from account_members m where m.account_id = "transaction_tags"."account_id" and m.user_id = app_current_user_id()));--> statement-breakpoint
CREATE POLICY "transaction_tags_delete_member" ON "transaction_tags" AS PERMISSIVE FOR DELETE TO "badavis_app" USING (exists (select 1 from account_members m where m.account_id = "transaction_tags"."account_id" and m.user_id = app_current_user_id()));