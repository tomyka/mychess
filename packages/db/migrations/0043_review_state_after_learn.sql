-- R-319 (#503): a move finished by the learn pass starts review in FSRS
-- Review state. Before, startReview left it in Learning (step 1 of the
-- 1m/10m learning steps) with its due pushed a day out, so a Lapse
-- restarted both learning steps and asked two repeats. Moves every stored
-- Review still in that first-review Learning state (state 1 with its due at
-- least about a day after its last review; a real learning step is minutes
-- long) to Review (state 2), its learning steps done and its scheduled days
-- the whole days to its due, at least one. Its due, stability and
-- difficulty are kept. A data change, so a custom migration; idempotent, as
-- it only touches rows still in Learning.
UPDATE "reviews"
SET
	"state" = 2,
	"learning_steps" = 0,
	"scheduled_days" = GREATEST(
		1,
		ROUND(EXTRACT(EPOCH FROM ("due" - "last_review")) / 86400)::integer
	)
WHERE "state" = 1
	AND "last_review" IS NOT NULL
	AND "due" >= "last_review" + INTERVAL '23 hours';
