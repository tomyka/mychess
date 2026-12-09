# FSRS scheduling per repertoire Move, after a Learn pass

Status: accepted (2026-10-16, #226 Q6, Q15, Q30; owner-rulings R-22, R-24)

Each own-side Move a Player trains gets its own FSRS schedule (ts-fsrs): one Review per Player and Repertoire Move. A Move enters Review only after a Learn pass (arrows, then a blind retest, kept from v1). Free play against the Repertoire is a second mode. From M3, a Player mistake in a real game is recorded as a Lapse, making the Move Due now.

## Consequences

- The v1 mastery model (learn units, bands, practice pool, solved/learned) is retired, along with its depth gating.
- Training state is per Move, so every Repertoire change needs Reconciliation (ADR 0005).
- "Mastered Line/Variation" (for Mastery goals and progress) is derived from per-Move Review state; Mastered = every Move learned and retrievability >= 90% today (R-56). One correct blind retest ends the learn pass (R-55); free play does not change FSRS state.
- Reviews are capped by a daily Review budget, most at-risk (lowest retrievability) first, and new learning is held while a backlog is large (R-300, R-302); the 90% target and FSRS itself are unchanged.

## Considered options

- Keep v1's learn units + bands + weakest-first practice pool (v1 had abandoned FSRS for it): rejected in favour of FSRS per Move, keeping only v1's learn pass and reconciliation ideas.
