CREATE TABLE "imports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"imported_by" uuid,
	"source" text NOT NULL,
	"period_from" date NOT NULL,
	"period_to" date NOT NULL,
	"opening_balance" bigint NOT NULL,
	"closing_balance" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "imports_accountId_id_unique" UNIQUE("account_id","id"),
	CONSTRAINT "imports_period_valid" CHECK ("imports"."period_from" <= "imports"."period_to")
);
--> statement-breakpoint
ALTER TABLE "imports" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "transactions" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "transactions_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"account_id" uuid NOT NULL,
	"import_id" uuid NOT NULL,
	"booking_date" date NOT NULL,
	"value_date" date NOT NULL,
	"amount" bigint NOT NULL,
	"type" text NOT NULL,
	"counterparty" text NOT NULL,
	"counterparty_iban" text NOT NULL,
	"bic" text NOT NULL,
	"purpose" text NOT NULL,
	"customer_reference" text NOT NULL,
	"mandate_reference" text NOT NULL,
	"creditor_id" text NOT NULL,
	"extra" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "transactions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "imports" ADD CONSTRAINT "imports_account_id_bank_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."bank_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "imports" ADD CONSTRAINT "imports_imported_by_users_id_fk" FOREIGN KEY ("imported_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_account_id_bank_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."bank_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_account_id_import_id_imports_account_id_id_fk" FOREIGN KEY ("account_id","import_id") REFERENCES "public"."imports"("account_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "imports_account_id_period_from_index" ON "imports" USING btree ("account_id","period_from");--> statement-breakpoint
CREATE INDEX "transactions_account_id_booking_date_index" ON "transactions" USING btree ("account_id","booking_date");--> statement-breakpoint
CREATE POLICY "imports_select_member" ON "imports" AS PERMISSIVE FOR SELECT TO "badavis_app" USING (exists (select 1 from account_members m where m.account_id = "imports"."account_id" and m.user_id = app_current_user_id()));--> statement-breakpoint
CREATE POLICY "imports_insert_member" ON "imports" AS PERMISSIVE FOR INSERT TO "badavis_app" WITH CHECK (exists (select 1 from account_members m where m.account_id = "imports"."account_id" and m.user_id = app_current_user_id()) and "imports"."imported_by" = app_current_user_id());--> statement-breakpoint
CREATE POLICY "transactions_select_member" ON "transactions" AS PERMISSIVE FOR SELECT TO "badavis_app" USING (exists (select 1 from account_members m where m.account_id = "transactions"."account_id" and m.user_id = app_current_user_id()));--> statement-breakpoint
CREATE POLICY "transactions_insert_member" ON "transactions" AS PERMISSIVE FOR INSERT TO "badavis_app" WITH CHECK (exists (select 1 from account_members m where m.account_id = "transactions"."account_id" and m.user_id = app_current_user_id()));