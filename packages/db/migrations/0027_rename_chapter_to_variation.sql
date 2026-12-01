-- Chapter is now called Variation: a rename only, every row is kept.
ALTER TABLE "chapters" RENAME TO "variations";--> statement-breakpoint
ALTER TABLE "move_chapters" RENAME TO "move_variations";--> statement-breakpoint
ALTER TABLE "chapter_learning" RENAME TO "variation_learning";--> statement-breakpoint
ALTER TABLE "accounts" RENAME COLUMN "chapters_per_day" TO "variations_per_day";--> statement-breakpoint
ALTER TABLE "variations" RENAME COLUMN "chapter_id" TO "variation_id";--> statement-breakpoint
ALTER TABLE "move_variations" RENAME COLUMN "chapter_id" TO "variation_id";--> statement-breakpoint
ALTER TABLE "variation_learning" RENAME COLUMN "chapter_id" TO "variation_id";--> statement-breakpoint
ALTER TABLE "repertoire_training_settings" RENAME COLUMN "chapters_per_day" TO "variations_per_day";--> statement-breakpoint
ALTER TABLE "accounts" RENAME CONSTRAINT "accounts_chapters_per_day_check" TO "accounts_variations_per_day_check";--> statement-breakpoint
ALTER TABLE "variations" RENAME CONSTRAINT "chapters_repertoire_id_repertoires_id_fk" TO "variations_repertoire_id_repertoires_id_fk";--> statement-breakpoint
ALTER TABLE "variations" RENAME CONSTRAINT "chapters_repertoire_id_chapter_id_pk" TO "variations_repertoire_id_variation_id_pk";--> statement-breakpoint
ALTER TABLE "move_variations" RENAME CONSTRAINT "move_chapters_move_fk" TO "move_variations_move_fk";--> statement-breakpoint
ALTER TABLE "move_variations" RENAME CONSTRAINT "move_chapters_chapter_fk" TO "move_variations_variation_fk";--> statement-breakpoint
ALTER TABLE "move_variations" RENAME CONSTRAINT "move_chapters_move_id_chapter_id_pk" TO "move_variations_move_id_variation_id_pk";--> statement-breakpoint
ALTER TABLE "variation_learning" RENAME CONSTRAINT "chapter_learning_player_id_accounts_id_fk" TO "variation_learning_player_id_accounts_id_fk";--> statement-breakpoint
ALTER TABLE "variation_learning" RENAME CONSTRAINT "chapter_learning_chapter_fk" TO "variation_learning_variation_fk";--> statement-breakpoint
ALTER TABLE "variation_learning" RENAME CONSTRAINT "chapter_learning_pk" TO "variation_learning_pk";--> statement-breakpoint
ALTER TABLE "repertoire_training_settings" RENAME CONSTRAINT "repertoire_training_settings_chapters_per_day_check" TO "repertoire_training_settings_variations_per_day_check";--> statement-breakpoint
ALTER INDEX "move_chapters_repertoire_idx" RENAME TO "move_variations_repertoire_idx";--> statement-breakpoint
ALTER INDEX "chapter_learning_one_open" RENAME TO "variation_learning_one_open";--> statement-breakpoint
ALTER INDEX "chapter_learning_player_started_idx" RENAME TO "variation_learning_player_started_idx";--> statement-breakpoint
ALTER INDEX "chapter_learning_chapter_idx" RENAME TO "variation_learning_variation_idx";
