CREATE TABLE "personal_calendar_events" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"title" text NOT NULL,
	"start_time" timestamp with time zone NOT NULL,
	"end_time" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "personal_calendar_events_title_check" CHECK (length(trim("personal_calendar_events"."title")) BETWEEN 1 AND 160),
	CONSTRAINT "personal_calendar_events_time_check" CHECK ("personal_calendar_events"."end_time" > "personal_calendar_events"."start_time")
);
--> statement-breakpoint
ALTER TABLE "personal_calendar_events" ADD CONSTRAINT "personal_calendar_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "personal_calendar_events_user_start_idx" ON "personal_calendar_events" USING btree ("user_id","start_time");