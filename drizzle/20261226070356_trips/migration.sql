CREATE TABLE `change` (
	`seq` integer PRIMARY KEY AUTOINCREMENT,
	`trip_id` text NOT NULL,
	`op_id` text NOT NULL,
	`by` text NOT NULL,
	`at` integer NOT NULL,
	`label` text DEFAULT '' NOT NULL,
	`touches` text DEFAULT '' NOT NULL,
	`op` text NOT NULL,
	`lost_to` integer,
	CONSTRAINT `fk_change_trip_id_trip_id_fk` FOREIGN KEY (`trip_id`) REFERENCES `trip`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `day` (
	`id` text PRIMARY KEY,
	`trip_id` text NOT NULL,
	`date` text NOT NULL,
	`title` text DEFAULT '' NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`note_private` integer DEFAULT false NOT NULL,
	`start_min` integer NOT NULL,
	`end_min` integer NOT NULL,
	CONSTRAINT `fk_day_trip_id_trip_id_fk` FOREIGN KEY (`trip_id`) REFERENCES `trip`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `email_day` (
	`day` text PRIMARY KEY,
	`count` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `expense` (
	`id` text PRIMARY KEY,
	`trip_id` text NOT NULL,
	`title` text NOT NULL,
	`amount` integer NOT NULL,
	`currency` text NOT NULL,
	`date` text NOT NULL,
	`paid_by` text NOT NULL,
	`split_with` text NOT NULL,
	CONSTRAINT `fk_expense_trip_id_trip_id_fk` FOREIGN KEY (`trip_id`) REFERENCES `trip`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `idea` (
	`id` text PRIMARY KEY,
	`trip_id` text NOT NULL,
	`name` text NOT NULL,
	`kind` text NOT NULL,
	`lat` real NOT NULL,
	`lng` real NOT NULL,
	`tz` text NOT NULL,
	`address` text DEFAULT '' NOT NULL,
	`minutes` integer NOT NULL,
	`opens` integer,
	`closes` integer,
	`meal` text,
	`note` text DEFAULT '' NOT NULL,
	`note_private` integer DEFAULT false NOT NULL,
	`added_by` text,
	`status` text NOT NULL,
	`day_id` text,
	`reason` text DEFAULT '' NOT NULL,
	`dropped_by` text,
	CONSTRAINT `fk_idea_trip_id_trip_id_fk` FOREIGN KEY (`trip_id`) REFERENCES `trip`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `invitation` (
	`id` text PRIMARY KEY,
	`trip_id` text NOT NULL,
	`token_hash` text NOT NULL UNIQUE,
	`traveler_id` text,
	`role` text NOT NULL,
	`name` text DEFAULT '' NOT NULL,
	`email` text DEFAULT '' NOT NULL,
	`invited_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`used_at` integer,
	`used_by` text,
	`revoked_at` integer,
	`email_state` text DEFAULT '' NOT NULL,
	CONSTRAINT `fk_invitation_trip_id_trip_id_fk` FOREIGN KEY (`trip_id`) REFERENCES `trip`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `packing` (
	`id` text PRIMARY KEY,
	`trip_id` text NOT NULL,
	`text` text NOT NULL,
	`traveler_id` text,
	`done` integer DEFAULT false NOT NULL,
	CONSTRAINT `fk_packing_trip_id_trip_id_fk` FOREIGN KEY (`trip_id`) REFERENCES `trip`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `photo` (
	`id` text PRIMARY KEY,
	`trip_id` text NOT NULL,
	`target_id` text,
	`day_id` text,
	`key` text NOT NULL,
	`alt` text DEFAULT '' NOT NULL,
	`caption` text DEFAULT '' NOT NULL,
	`credit` text DEFAULT '' NOT NULL,
	`width` integer NOT NULL,
	`height` integer NOT NULL,
	`focus` text DEFAULT '50% 50%' NOT NULL,
	`added_by` text,
	CONSTRAINT `fk_photo_trip_id_trip_id_fk` FOREIGN KEY (`trip_id`) REFERENCES `trip`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `place_search` (
	`query` text PRIMARY KEY,
	`results` text NOT NULL,
	`at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `star` (
	`traveler_id` text PRIMARY KEY,
	`trip_id` text NOT NULL,
	`target_id` text NOT NULL,
	CONSTRAINT `fk_star_trip_id_trip_id_fk` FOREIGN KEY (`trip_id`) REFERENCES `trip`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `stay` (
	`id` text PRIMARY KEY,
	`trip_id` text NOT NULL,
	`name` text NOT NULL,
	`address` text DEFAULT '' NOT NULL,
	`lat` real,
	`lng` real,
	`tz` text NOT NULL,
	`check_in` text NOT NULL,
	`check_in_min` integer,
	`check_out` text NOT NULL,
	`check_out_min` integer,
	`booking` text DEFAULT '' NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`note_private` integer DEFAULT false NOT NULL,
	CONSTRAINT `fk_stay_trip_id_trip_id_fk` FOREIGN KEY (`trip_id`) REFERENCES `trip`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `stop` (
	`id` text PRIMARY KEY,
	`trip_id` text NOT NULL,
	`name` text NOT NULL,
	`kind` text NOT NULL,
	`lat` real NOT NULL,
	`lng` real NOT NULL,
	`tz` text NOT NULL,
	`address` text DEFAULT '' NOT NULL,
	`minutes` integer NOT NULL,
	`opens` integer,
	`closes` integer,
	`meal` text,
	`note` text DEFAULT '' NOT NULL,
	`note_private` integer DEFAULT false NOT NULL,
	`added_by` text,
	`day_id` text NOT NULL,
	`pos` real NOT NULL,
	`fixed_at` integer,
	`mode` text,
	`travel_minutes` integer,
	`transport_id` text,
	`beside` text NOT NULL,
	`drop_asked_by` text,
	CONSTRAINT `fk_stop_trip_id_trip_id_fk` FOREIGN KEY (`trip_id`) REFERENCES `trip`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `throttle` (
	`key` text PRIMARY KEY,
	`next_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `transport` (
	`id` text PRIMARY KEY,
	`trip_id` text NOT NULL,
	`mode` text NOT NULL,
	`name` text NOT NULL,
	`from_name` text NOT NULL,
	`from_tz` text NOT NULL,
	`depart_date` text NOT NULL,
	`depart_min` integer NOT NULL,
	`to_name` text NOT NULL,
	`to_tz` text NOT NULL,
	`arrive_date` text NOT NULL,
	`arrive_min` integer NOT NULL,
	`booking` text DEFAULT '' NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`note_private` integer DEFAULT false NOT NULL,
	CONSTRAINT `fk_transport_trip_id_trip_id_fk` FOREIGN KEY (`trip_id`) REFERENCES `trip`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `traveler` (
	`id` text PRIMARY KEY,
	`trip_id` text NOT NULL,
	`user_id` text,
	`name` text NOT NULL,
	`role` text NOT NULL,
	`joined` integer DEFAULT false NOT NULL,
	`left` integer DEFAULT false NOT NULL,
	`about` text DEFAULT '' NOT NULL,
	CONSTRAINT `fk_traveler_trip_id_trip_id_fk` FOREIGN KEY (`trip_id`) REFERENCES `trip`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_traveler_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE SET NULL
);
--> statement-breakpoint
CREATE TABLE `trip` (
	`id` text PRIMARY KEY,
	`owner_id` text NOT NULL,
	`name` text NOT NULL,
	`summary` text DEFAULT '' NOT NULL,
	`currency` text NOT NULL,
	`rates` text NOT NULL,
	`mode` text NOT NULL,
	`pace` real DEFAULT 1 NOT NULL,
	`reader_token` text UNIQUE,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_trip_owner_id_user_id_fk` FOREIGN KEY (`owner_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `vote` (
	`trip_id` text NOT NULL,
	`target_id` text NOT NULL,
	`traveler_id` text NOT NULL,
	`value` integer NOT NULL,
	CONSTRAINT `vote_pk` PRIMARY KEY(`traveler_id`, `target_id`),
	CONSTRAINT `fk_vote_trip_id_trip_id_fk` FOREIGN KEY (`trip_id`) REFERENCES `trip`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE UNIQUE INDEX `change_op_idx` ON `change` (`trip_id`,`op_id`);--> statement-breakpoint
CREATE INDEX `change_trip_seq_idx` ON `change` (`trip_id`,`seq`);--> statement-breakpoint
CREATE INDEX `day_trip_idx` ON `day` (`trip_id`);--> statement-breakpoint
CREATE INDEX `expense_trip_idx` ON `expense` (`trip_id`);--> statement-breakpoint
CREATE INDEX `idea_trip_idx` ON `idea` (`trip_id`);--> statement-breakpoint
CREATE INDEX `invitation_trip_idx` ON `invitation` (`trip_id`);--> statement-breakpoint
CREATE INDEX `packing_trip_idx` ON `packing` (`trip_id`);--> statement-breakpoint
CREATE INDEX `photo_trip_idx` ON `photo` (`trip_id`);--> statement-breakpoint
CREATE INDEX `star_trip_idx` ON `star` (`trip_id`);--> statement-breakpoint
CREATE INDEX `stay_trip_idx` ON `stay` (`trip_id`);--> statement-breakpoint
CREATE INDEX `stop_trip_idx` ON `stop` (`trip_id`);--> statement-breakpoint
CREATE INDEX `transport_trip_idx` ON `transport` (`trip_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `traveler_trip_user_idx` ON `traveler` (`trip_id`,`user_id`);--> statement-breakpoint
CREATE INDEX `traveler_user_idx` ON `traveler` (`user_id`);--> statement-breakpoint
CREATE INDEX `trip_owner_idx` ON `trip` (`owner_id`);--> statement-breakpoint
CREATE INDEX `vote_trip_idx` ON `vote` (`trip_id`);