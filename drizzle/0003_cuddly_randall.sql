CREATE TABLE "chat_direct_blocks" (
	"user_low" text NOT NULL,
	"user_high" text NOT NULL,
	"low_blocked" boolean DEFAULT false NOT NULL,
	"high_blocked" boolean DEFAULT false NOT NULL,
	CONSTRAINT "chat_direct_blocks_user_low_user_high_pk" PRIMARY KEY("user_low","user_high"),
	CONSTRAINT "chat_direct_blocks_pair_check" CHECK ("chat_direct_blocks"."user_low" < "chat_direct_blocks"."user_high")
);
--> statement-breakpoint
CREATE TABLE "chat_reports" (
	"id" text PRIMARY KEY NOT NULL,
	"reporter_id" text NOT NULL,
	"reported_id" text NOT NULL,
	"reason" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chat_reports_reason_check" CHECK (length(trim("chat_reports"."reason")) BETWEEN 1 AND 1000),
	CONSTRAINT "chat_reports_different_users_check" CHECK ("chat_reports"."reporter_id" <> "chat_reports"."reported_id")
);
--> statement-breakpoint
ALTER TABLE "chat_direct_blocks" ADD CONSTRAINT "chat_direct_blocks_user_low_users_id_fk" FOREIGN KEY ("user_low") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_direct_blocks" ADD CONSTRAINT "chat_direct_blocks_user_high_users_id_fk" FOREIGN KEY ("user_high") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_reports" ADD CONSTRAINT "chat_reports_reporter_id_users_id_fk" FOREIGN KEY ("reporter_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_reports" ADD CONSTRAINT "chat_reports_reported_id_users_id_fk" FOREIGN KEY ("reported_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "chat_reports_created_idx" ON "chat_reports" USING btree ("created_at");