-- The training result kind 'learned' (a Move whose learn pass finished) is
-- renamed 'tracked', the CONTEXT.md term (#454); 'learned' stays the name of
-- a Move state. The old check is dropped, every stored 'learned' rewritten,
-- then the new check added, so no row is left that it refuses. The browser
-- and the endpoint read a queued or posted 'learned' as 'tracked'.
ALTER TABLE "review_results" DROP CONSTRAINT "review_results_kind_check";--> statement-breakpoint
UPDATE "review_results" SET "kind" = 'tracked' WHERE "kind" = 'learned';--> statement-breakpoint
ALTER TABLE "review_results" ADD CONSTRAINT "review_results_kind_check" CHECK ("review_results"."kind" in ('tracked', 'pass', 'lapse', 'hint'));
