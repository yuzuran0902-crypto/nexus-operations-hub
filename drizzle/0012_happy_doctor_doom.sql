CREATE TABLE `meeting_note_drafts` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`fields` text NOT NULL,
	`revision` integer NOT NULL,
	`updated_at` text NOT NULL,
	`closed` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE INDEX `meeting_note_drafts_owner` ON `meeting_note_drafts` (`owner`,`closed`);