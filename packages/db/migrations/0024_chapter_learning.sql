CREATE TABLE "chapter_learning" (
	"player_id" text NOT NULL,
	"repertoire_id" uuid NOT NULL,
	"chapter_id" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"completed_at" timestamp with time zone,
	CONSTRAINT "chapter_learning_pk" PRIMARY KEY("player_id","repertoire_id","chapter_id","started_at")
);
--> statement-breakpoint
ALTER TABLE "chapter_learning" ADD CONSTRAINT "chapter_learning_player_id_accounts_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chapter_learning" ADD CONSTRAINT "chapter_learning_chapter_fk" FOREIGN KEY ("repertoire_id","chapter_id") REFERENCES "public"."chapters"("repertoire_id","chapter_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "chapter_learning_one_open" ON "chapter_learning" USING btree ("player_id","repertoire_id") WHERE "chapter_learning"."completed_at" is null;--> statement-breakpoint
CREATE INDEX "chapter_learning_player_started_idx" ON "chapter_learning" USING btree ("player_id","started_at");--> statement-breakpoint
CREATE INDEX "chapter_learning_chapter_idx" ON "chapter_learning" USING btree ("repertoire_id","chapter_id");