CREATE TABLE `google_connections` (
	`id` integer PRIMARY KEY NOT NULL,
	`encrypted_refresh_token` text NOT NULL,
	`token_iv` text NOT NULL,
	`account_label` text DEFAULT 'NEXUS専用Googleアカウント' NOT NULL,
	`connected_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
ALTER TABLE `meetings` ADD `google_event_id` text;--> statement-breakpoint
ALTER TABLE `meetings` ADD `google_event_url` text;--> statement-breakpoint
ALTER TABLE `meetings` ADD `google_meet_url` text;--> statement-breakpoint
ALTER TABLE `meetings` ADD `google_sync_status` text DEFAULT '未同期' NOT NULL;--> statement-breakpoint
ALTER TABLE `meetings` ADD `google_synced_at` text;--> statement-breakpoint
ALTER TABLE `projects` ADD `google_event_id` text;--> statement-breakpoint
ALTER TABLE `projects` ADD `google_event_url` text;--> statement-breakpoint
ALTER TABLE `projects` ADD `google_sync_status` text DEFAULT '未同期' NOT NULL;--> statement-breakpoint
ALTER TABLE `projects` ADD `google_synced_at` text;