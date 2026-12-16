import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const roleEnum = pgEnum("member_role", ["member", "admin", "owner"]);
export const assignmentStatusEnum = pgEnum("assignment_status", [
  "pending",
  "in_progress",
  "completed",
]);
export const chatConversationTypeEnum = pgEnum("chat_conversation_type", [
  "direct",
  "group",
]);

const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

export const users = pgTable(
  "users",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull(),
    emailVerified: boolean("email_verified").notNull().default(false),
    avatarUrl: text("avatar_url"),
    username: text("username"),
    bio: text("bio"),
    role: roleEnum("role").notNull().default("member"),
    calendarConnected: boolean("calendar_connected").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [uniqueIndex("users_email_unique").on(table.email), uniqueIndex("users_username_unique").on(table.username)],
);

export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    token: text("token").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    impersonatedBy: text("impersonated_by"),
  },
  (table) => [
    uniqueIndex("sessions_token_unique").on(table.token),
    index("sessions_user_id_idx").on(table.userId),
  ],
);

export const oauthAccounts = pgTable(
  "oauth_accounts",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    provider: text("provider").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    encryptedRefreshToken: text("encrypted_refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", {
      withTimezone: true,
    }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", {
      withTimezone: true,
    }),
    scopes: text("scopes"),
    password: text("password"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("oauth_accounts_provider_account_unique").on(
      table.provider,
      table.accountId,
    ),
    index("oauth_accounts_user_id_idx").on(table.userId),
  ],
);

export const verifications = pgTable(
  "verifications",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [index("verifications_identifier_idx").on(table.identifier)],
);

export const assignments = pgTable(
  "assignments",
  {
    id: text("id").primaryKey(),
    assignedTo: text("assigned_to")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    assignedBy: text("assigned_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    startTime: timestamp("start_time", { withTimezone: true }).notNull(),
    endTime: timestamp("end_time", { withTimezone: true }).notNull(),
    status: assignmentStatusEnum("status").notNull().default("pending"),
    googleEventId: text("google_event_id"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index("assignments_assigned_to_start_time_idx").on(
      table.assignedTo,
      table.startTime,
    ),
  ],
);

export const personalCalendarEvents = pgTable(
  "personal_calendar_events",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    startTime: timestamp("start_time", { withTimezone: true }).notNull(),
    endTime: timestamp("end_time", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index("personal_calendar_events_user_start_idx").on(table.userId, table.startTime),
    check("personal_calendar_events_title_check", sql`length(trim(${table.title})) BETWEEN 1 AND 160`),
    check("personal_calendar_events_time_check", sql`${table.endTime} > ${table.startTime}`),
  ],
);

export const perks = pgTable("perks", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  description: text("description").notNull(),
  redeemCodeOrUrl: text("redeem_code_or_url").notNull(),
  minRole: roleEnum("min_role").notNull().default("member"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const forumThreads = pgTable(
  "forum_threads",
  {
    id: text("id").primaryKey(),
    authorId: text("author_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    category: text("category").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    isPinned: boolean("is_pinned").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index("forum_threads_category_created_idx").on(
      table.category,
      table.createdAt,
    ),
    index("forum_threads_pinned_created_idx").on(
      table.isPinned,
      table.createdAt,
    ),
  ],
);

export const forumReplies = pgTable(
  "forum_replies",
  {
    id: text("id").primaryKey(),
    threadId: text("thread_id")
      .notNull()
      .references(() => forumThreads.id, { onDelete: "cascade" }),
    authorId: text("author_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [index("forum_replies_thread_created_idx").on(table.threadId, table.createdAt)],
);

export const chatConversations = pgTable(
  "chat_conversations",
  {
    id: text("id").primaryKey(),
    type: chatConversationTypeEnum("type").notNull(),
    title: text("title"),
    createdBy: text("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    directUserLow: text("direct_user_low").references(() => users.id, {
      onDelete: "cascade",
    }),
    directUserHigh: text("direct_user_high").references(() => users.id, {
      onDelete: "cascade",
    }),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("chat_conversations_direct_pair_unique").on(
      table.directUserLow,
      table.directUserHigh,
    ),
    check(
      "chat_conversations_type_details_check",
      sql`(
        ${table.type} = 'direct'
        AND ${table.title} IS NULL
        AND ${table.directUserLow} IS NOT NULL
        AND ${table.directUserHigh} IS NOT NULL
        AND ${table.directUserLow} < ${table.directUserHigh}
        AND ${table.createdBy} IN (${table.directUserLow}, ${table.directUserHigh})
      ) OR (
        ${table.type} = 'group'
        AND ${table.title} IS NOT NULL
        AND length(trim(${table.title})) BETWEEN 1 AND 120
        AND ${table.directUserLow} IS NULL
        AND ${table.directUserHigh} IS NULL
      )`,
    ),
  ],
);

export const chatMembers = pgTable(
  "chat_members",
  {
    conversationId: text("conversation_id")
      .notNull()
      .references(() => chatConversations.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
    lastReadAt: timestamp("last_read_at", { withTimezone: true }),
    lastReadMessageId: text("last_read_message_id"),
    typingUntil: timestamp("typing_until", { withTimezone: true }),
  },
  (table) => [
    primaryKey({ columns: [table.conversationId, table.userId] }),
    index("chat_members_user_conversation_idx").on(table.userId, table.conversationId),
    check(
      "chat_members_read_cursor_check",
      sql`(${table.lastReadAt} IS NULL) = (${table.lastReadMessageId} IS NULL)`,
    ),
  ],
);

export const chatMessages = pgTable(
  "chat_messages",
  {
    id: text("id").primaryKey(),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => chatConversations.id, { onDelete: "cascade" }),
    authorId: text("author_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    index("chat_messages_conversation_created_idx").on(
      table.conversationId,
      table.createdAt,
      table.id,
    ),
    check("chat_messages_body_check", sql`length(trim(${table.body})) BETWEEN 1 AND 8000`),
  ],
);

export const chatDirectBlocks = pgTable(
  "chat_direct_blocks",
  {
    userLow: text("user_low").notNull().references(() => users.id, { onDelete: "cascade" }),
    userHigh: text("user_high").notNull().references(() => users.id, { onDelete: "cascade" }),
    lowBlocked: boolean("low_blocked").notNull().default(false),
    highBlocked: boolean("high_blocked").notNull().default(false),
  },
  (table) => [
    primaryKey({ columns: [table.userLow, table.userHigh] }),
    check("chat_direct_blocks_pair_check", sql`${table.userLow} < ${table.userHigh}`),
  ],
);

export const chatReports = pgTable(
  "chat_reports",
  {
    id: text("id").primaryKey(),
    reporterId: text("reporter_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    reportedId: text("reported_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    reason: text("reason").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    index("chat_reports_created_idx").on(table.createdAt),
    check("chat_reports_reason_check", sql`length(trim(${table.reason})) BETWEEN 1 AND 1000`),
    check("chat_reports_different_users_check", sql`${table.reporterId} <> ${table.reportedId}`),
  ],
);

export const chatPresence = pgTable("chat_presence", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull(),
});

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: text("id").primaryKey(),
    actorId: text("actor_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    action: text("action").notNull(),
    targetId: text("target_id").notNull(),
    details: jsonb("details").$type<Record<string, unknown>>(),
    createdAt: createdAt(),
  },
  (table) => [
    index("audit_logs_actor_created_idx").on(table.actorId, table.createdAt),
    index("audit_logs_target_idx").on(table.targetId),
  ],
);

export type Role = (typeof roleEnum.enumValues)[number];
export type AssignmentStatus =
  (typeof assignmentStatusEnum.enumValues)[number];
