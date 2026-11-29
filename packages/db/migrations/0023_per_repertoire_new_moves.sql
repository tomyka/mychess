CREATE TABLE "repertoire_training_settings" (
	"player_id" text NOT NULL,
	"repertoire_id" uuid NOT NULL,
	"new_per_day" integer NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "repertoire_training_settings_player_id_repertoire_id_pk" PRIMARY KEY("player_id","repertoire_id"),
	CONSTRAINT "repertoire_training_settings_new_per_day_check" CHECK ("repertoire_training_settings"."new_per_day" between 0 and 50)
);
--> statement-breakpoint
ALTER TABLE "reviews" ADD COLUMN "learned_from_repertoire_id" uuid;--> statement-breakpoint
ALTER TABLE "repertoire_training_settings" ADD CONSTRAINT "repertoire_training_settings_player_id_accounts_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "repertoire_training_settings" ADD CONSTRAINT "repertoire_training_settings_repertoire_id_repertoires_id_fk" FOREIGN KEY ("repertoire_id") REFERENCES "public"."repertoires"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_learned_from_repertoire_id_repertoires_id_fk" FOREIGN KEY ("learned_from_repertoire_id") REFERENCES "public"."repertoires"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "reviews_learned_from_repertoire_idx" ON "reviews" USING btree ("learned_from_repertoire_id");