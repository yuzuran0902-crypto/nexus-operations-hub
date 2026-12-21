ALTER TABLE `projects` ADD `event_audience` text DEFAULT '主担当メンバー' NOT NULL;--> statement-breakpoint
ALTER TABLE `projects` ADD `event_type` text DEFAULT '内部イベント' NOT NULL;