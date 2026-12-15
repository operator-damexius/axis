CREATE TYPE "public"."chat_conversation_type" AS ENUM('direct', 'group');--> statement-breakpoint
CREATE TABLE "chat_conversations" (
	"id" text PRIMARY KEY NOT NULL,
	"type" "chat_conversation_type" NOT NULL,
	"title" text,
	"created_by" text NOT NULL,
	"direct_user_low" text,
	"direct_user_high" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chat_conversations_type_details_check" CHECK ((
        "chat_conversations"."type" = 'direct'
        AND "chat_conversations"."title" IS NULL
        AND "chat_conversations"."direct_user_low" IS NOT NULL
        AND "chat_conversations"."direct_user_high" IS NOT NULL
        AND "chat_conversations"."direct_user_low" < "chat_conversations"."direct_user_high"
        AND "chat_conversations"."created_by" IN ("chat_conversations"."direct_user_low", "chat_conversations"."direct_user_high")
      ) OR (
        "chat_conversations"."type" = 'group'
        AND "chat_conversations"."title" IS NOT NULL
        AND length(trim("chat_conversations"."title")) BETWEEN 1 AND 120
        AND "chat_conversations"."direct_user_low" IS NULL
        AND "chat_conversations"."direct_user_high" IS NULL
      ))
);
--> statement-breakpoint
CREATE TABLE "chat_members" (
	"conversation_id" text NOT NULL,
	"user_id" text NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_read_at" timestamp with time zone,
	"last_read_message_id" text,
	"typing_until" timestamp with time zone,
	CONSTRAINT "chat_members_conversation_id_user_id_pk" PRIMARY KEY("conversation_id","user_id"),
	CONSTRAINT "chat_members_read_cursor_check" CHECK (("chat_members"."last_read_at" IS NULL) = ("chat_members"."last_read_message_id" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "chat_messages" (
	"id" text PRIMARY KEY NOT NULL,
	"conversation_id" text NOT NULL,
	"author_id" text NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chat_messages_body_check" CHECK (length(trim("chat_messages"."body")) BETWEEN 1 AND 8000)
);
--> statement-breakpoint
CREATE TABLE "chat_presence" (
	"user_id" text PRIMARY KEY NOT NULL,
	"last_seen_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "chat_conversations" ADD CONSTRAINT "chat_conversations_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_conversations" ADD CONSTRAINT "chat_conversations_direct_user_low_users_id_fk" FOREIGN KEY ("direct_user_low") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_conversations" ADD CONSTRAINT "chat_conversations_direct_user_high_users_id_fk" FOREIGN KEY ("direct_user_high") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_members" ADD CONSTRAINT "chat_members_conversation_id_chat_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."chat_conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_members" ADD CONSTRAINT "chat_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_conversation_id_chat_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."chat_conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_presence" ADD CONSTRAINT "chat_presence_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "chat_conversations_direct_pair_unique" ON "chat_conversations" USING btree ("direct_user_low","direct_user_high");--> statement-breakpoint
CREATE INDEX "chat_members_user_conversation_idx" ON "chat_members" USING btree ("user_id","conversation_id");--> statement-breakpoint
CREATE INDEX "chat_messages_conversation_created_idx" ON "chat_messages" USING btree ("conversation_id","created_at","id");