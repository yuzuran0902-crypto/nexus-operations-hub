import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const members = sqliteTable("members", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  discordId: text("discord_id"),
  accountId: text("account_id"),
  avatarEmoji: text("avatar_emoji").notNull().default(""),
  role: text("role").notNull(),
  team: text("team").notNull(),
  owner: text("owner").notNull(),
  status: text("status").notNull().default("活動中"),
  category: text("category").notNull().default("研修生"),
  followStatus: text("follow_status").notNull().default("定期的な1on1は不要"),
  lastReminderAt: text("last_reminder_at"),
  interests: text("interests").notNull().default(""),
  challenges: text("challenges").notNull().default(""),
  recentUpdate: text("recent_update").notNull().default(""),
  privateNote: text("private_note").notNull().default(""),
  lastMeetingAt: text("last_meeting_at"),
  nextMeetingAt: text("next_meeting_at"),
  createdAt: text("created_at").notNull(),
});

export const meetings = sqliteTable("meetings", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  memberId: integer("member_id")
    .notNull()
    .references(() => members.id),
  owner: text("owner").notNull(),
  meetingType: text("meeting_type").notNull().default("定例"),
  scheduledAt: text("scheduled_at").notNull(),
  status: text("status").notNull().default("未実施"),
  completedAt: text("completed_at"),
  note: text("note").notNull().default(""),
  googleEventId: text("google_event_id"),
  googleEventUrl: text("google_event_url"),
  googleMeetUrl: text("google_meet_url"),
  googleSyncStatus: text("google_sync_status").notNull().default("未同期"),
  googleSyncedAt: text("google_synced_at"),
  createdAt: text("created_at").notNull(),
});

export const meetingNotes = sqliteTable("meeting_notes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  meetingId: integer("meeting_id").references(() => meetings.id),
  memberId: integer("member_id")
    .notNull()
    .references(() => members.id),
  heldAt: text("held_at").notNull(),
  recentState: text("recent_state").notNull(),
  topics: text("topics").notNull(),
  concerns: text("concerns").notNull().default(""),
  positives: text("positives").notNull().default(""),
  otherNote: text("other_note").notNull().default(""),
  recorder: text("recorder").notNull().default(""),
  memberAction: text("member_action").notNull().default(""),
  operatorAction: text("operator_action").notNull().default(""),
  transcriptText: text("transcript_text").notNull().default(""),
  externalUrl: text("external_url").notNull().default(""),
  createdAt: text("created_at").notNull(),
});

export const meetingNoteDrafts = sqliteTable("meeting_note_drafts", {
  id: text("id").primaryKey(),
  owner: text("owner").notNull(),
  fields: text("fields", { mode: "json" }).$type<Record<string, string>>().notNull(),
  revision: integer("revision").notNull(),
  updatedAt: text("updated_at").notNull(),
  closed: integer("closed", { mode: "boolean" }).notNull().default(false),
}, (table) => [index("meeting_note_drafts_owner").on(table.owner, table.closed)]);

export const actions = sqliteTable("actions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  memberId: integer("member_id")
    .notNull()
    .references(() => members.id),
  meetingId: integer("meeting_id").references(() => meetings.id),
  groupId: text("group_id").notNull().default(""),
  title: text("title").notNull().default(""),
  details: text("details").notNull().default(""),
  content: text("content").notNull(),
  assigneeType: text("assignee_type").notNull(),
  assigneeName: text("assignee_name").notNull(),
  dueAt: text("due_at"),
  status: text("status").notNull().default("未着手"),
  resultText: text("result_text").notNull().default(""),
  resultUrl: text("result_url").notNull().default(""),
  resultImageUrl: text("result_image_url").notNull().default(""),
  updatedAt: text("updated_at").notNull().default(""),
  createdAt: text("created_at").notNull(),
});

export const settings = sqliteTable("settings", {
  id: integer("id").primaryKey(),
  staleDays: integer("stale_days").notNull().default(30),
  updatedAt: text("updated_at").notNull(),
});

export const projects = sqliteTable("projects", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  summary: text("summary").notNull().default(""),
  leadMemberId: integer("lead_member_id")
    .notNull()
    .references(() => members.id),
  eventAudience: text("event_audience").notNull().default("主担当メンバー"),
  eventType: text("event_type").notNull().default("内部イベント"),
  operator: text("operator").notNull().default("未割当"),
  status: text("status").notNull().default("アイデア"),
  progress: text("progress").notNull().default(""),
  nextStep: text("next_step").notNull().default(""),
  targetAt: text("target_at"),
  proposalUrl: text("proposal_url").notNull().default(""),
  resourceUrl: text("resource_url").notNull().default(""),
  relatedMeetingNoteId: integer("related_meeting_note_id").references(
    () => meetingNotes.id,
  ),
  googleEventId: text("google_event_id"),
  googleEventUrl: text("google_event_url"),
  googleSyncStatus: text("google_sync_status").notNull().default("未同期"),
  googleSyncedAt: text("google_synced_at"),
  updatedAt: text("updated_at").notNull(),
  createdAt: text("created_at").notNull(),
});

// OAuth の更新トークンは、実行環境の秘密鍵で暗号化してから保存する。
// クライアントシークレットや暗号鍵そのものは D1 / GitHub に置かない。
export const googleConnections = sqliteTable("google_connections", {
  id: integer("id").primaryKey(),
  encryptedRefreshToken: text("encrypted_refresh_token").notNull(),
  tokenIv: text("token_iv").notNull(),
  accountLabel: text("account_label")
    .notNull()
    .default("NEXUS専用Googleアカウント"),
  connectedAt: text("connected_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const projectMembers = sqliteTable("project_members", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  projectId: integer("project_id")
    .notNull()
    .references(() => projects.id),
  memberId: integer("member_id")
    .notNull()
    .references(() => members.id),
});

export const followTasks = sqliteTable("follow_tasks", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  memberId: integer("member_id")
    .notNull()
    .references(() => members.id),
  operator: text("operator").notNull(),
  content: text("content").notNull(),
  scheduledAt: text("scheduled_at"),
  kind: text("kind").notNull().default("通常フォロー"),
  meetingType: text("meeting_type").notNull().default("重要"),
  status: text("status").notNull().default("未対応"),
  projectId: integer("project_id").references(() => projects.id),
  memo: text("memo").notNull().default(""),
  createdAt: text("created_at").notNull(),
});

// Phase 2の読み取り専用Discord同期で使用する元データ領域。
// member / 1on1 / project の関連は任意で、AI分析結果とは分離して保存する。
export const discordMessages = sqliteTable("discord_messages", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  discordMessageId: text("discord_message_id").notNull().unique(),
  channelId: text("channel_id").notNull(),
  authorDiscordId: text("author_discord_id").notNull(),
  content: text("content").notNull(),
  sentAt: text("sent_at").notNull(),
  sourceUrl: text("source_url").notNull().default(""),
  memberId: integer("member_id").references(() => members.id),
  meetingNoteId: integer("meeting_note_id").references(() => meetingNotes.id),
  projectId: integer("project_id").references(() => projects.id),
  createdAt: text("created_at").notNull(),
});
