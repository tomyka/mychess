# mychess

Opening training for Lithuanian chess players: players learn and review opening repertoires by spaced repetition, and coaches assign repertoires, monitor progress and talk to their players. Single context. Rulings behind these terms are in [owner-rulings.md](owner-rulings.md).

## Language

### People and links

**Account**:
One signed-in person. Every account is a Player; there is no separate coach account.
_Avoid_: User (in domain talk), profile (for the Account itself), coach account, student account

**Player**:
An Account in its role as someone who trains. Every Account is a Player, including every Coach. The Coach's screens call the Players linked to that Coach "Students" (owner, 2026-12-12, #492, R-310); the domain term stays Player.
_Avoid_: learner, trainee

**Coach**:
A capability an Account switches on that lets it link Players, assign Repertoires and see their progress. A Coach is still a Player and may have Coaches of their own.
_Avoid_: Trainer (reserved for the FIDE trainer title badge), teacher, coach role/account

**Display name**:
The name an Account shows to others (Coaches, Group members, thread participants): trimmed, never blank, at most 50 characters.
_Avoid_: Username, nickname, handle

**Coach link**:
The accepted relationship between one Coach and one Player that grants the Coach access to that Player. A Player may have several Coach links; ending one (unlinking) removes the Coach's access immediately.
_Avoid_: Connection, follow, relationship, membership

**Invite**:
A link or code a Coach issues that, when a Player accepts it, creates a Coach link (and optionally Group membership).
_Avoid_: Referral, join code

**Invite teaser**:
What a valid Invite's link says to a visitor who is not signed in: the Coach's display name and the Group's name, nothing else (R-235). An invalid Invite names no one.
_Avoid_: Invite preview (that is the signed-in confirm page)

**Comes with**:
The repertoires currently assigned to the Group an Invite joins the Player to, each with its deadline, listed on the signed-in confirm page before accepting (R-236). Empty for an Invite that joins no Group.
_Avoid_: Included repertoires, bundle

**Group**:
A Coach's named set of linked Players, used to assign to and message several Players at once. Belongs to one Coach.
_Avoid_: Class, team, club (clubs are a separate, post-MVP concept)

**Profile**:
An Account's display name, the part a person edits in settings and on onboarding (R-91). Never the Account itself.
_Avoid_: Account settings (in domain talk), user profile

**Provider link**:
A sign-in method other than the magic link (Google or Lichess) linked to an Account. Created at sign-up or from settings while signed in; Lichess never by matching emails (R-69); Google only with a verified email (R-87).
_Avoid_: Connection, social account, OAuth account

**Chess.com link**:
A Chess.com username linked to an Account after the Player proved it is theirs with a code in their public profile (R-314), used only to import that account's games. Not a Provider link: Chess.com is never a way to sign in (R-68).
_Avoid_: Provider link, Chess.com sign-in

**Admin**:
The owner's operator capability: disabling Accounts, publishing Starter repertoires, triggering integration imports, viewing usage, all recorded in an audit log. Not a Coach power.
_Avoid_: Moderator, superuser

### Repertoires

**Repertoire**:
A Player's or Coach's prepared moves for one side (White or Black), organised into Variations. An Account may own several Repertoires for the same side.
_Avoid_: Opening (an opening is a Variation's subject, not the repertoire), course, study

**Repertoire screen**:
The page of a Repertoire's own actions, apart from studying it: rename, download, add from PGN, share and delete for its owner (with the Coach's assignees), or pause, download and make a Fork for an assigned Player (R-226). The route segment and code name are `manage`.

**Side**:
The colour a Repertoire is played from: White or Black. Fixed per Repertoire.
_Avoid_: Colour (in prose fine), perspective

**Variation**:
A named part of a Repertoire covering one opening. A variation named by the taxonomy takes, in English, the name of the deepest named line of lichess-org/chess-openings its main line reaches (by position, derived whenever titles are built; R-216). The site is English only (R-217).
Called Chapter until 2026-12-01, when the owner renamed it everywhere: screens, code, database, URL and these docs (Learn variation, Variations a day, "Variation N"). It is not a PGN side line (see **Sideline**) and not the "variation" part of an opening name such as "Najdorf Variation" (see **Opening family**). A Line is the path of Moves inside one. Dated specs, plans and rulings still say Chapter.
_Avoid_: Chapter (the old name), Section, folder

**PGN game**:
One game in an uploaded PGN file. On import each valid PGN game becomes one Variation (R-63, R-64); a broken one is listed as skipped by its 1-based number in the file. Code inside `packages/chess/src/pgn/` may say "game" for it.
_Avoid_: Game (outside PGN import code), variation (before import)

**Answer**:
The single own-side Move a Repertoire plays in a Position. A Repertoire has at most one answer per Position; a second answer belongs in another Repertoire (R-54) and is refused or skipped on import (`repertoire.secondAnswer`, `pgn.secondAnswer`).
_Avoid_: Reply (that is the opponent's Move), choice

**Position**:
A chess position as it arises in a Repertoire, independent of the move order that reached it.
_Avoid_: Node, FEN (as a domain word)

**Position key**:
The identity of a Position: two move orders reaching the same Position share one Position key.
_Avoid_: FEN (as an identity), hash

**Move** (repertoire move):
One edge of a Repertoire: from a Position, the move the Repertoire plays or expects. Own-side Moves (in code and specs: **player moves**, `isPlayerMove`) are the ones a Player is drilled on; opponent Moves are the replies the Repertoire prepares against.
_Avoid_: Ply (fine as a count), node, sideline (a Move is not a line)

**Line**:
A path of Moves from a Variation's starting Position to a leaf, or to a Move that returns to a Position already on the path; that Move ends the line and belongs to it (R-79). The main line follows the first Move added at each Position. A prose and reporting unit (progress per line, mastery of a line), not the unit of storage or scheduling.
_Avoid_: v1's "variation" (the retired identity unit)

**Sideline**:
A branch written in parentheses in PGN movetext (PGN's own word is "variation"), and the indented block that shows it in the move list. Code, messages and docs say sideline for it so that **Variation** means one thing. The opening-name word in "Najdorf Variation" is neither: see **Opening family**.
_Avoid_: Variation (that is a part of a Repertoire)

**Transposition**:
Two different move orders in a Repertoire reaching the same Position key, which therefore merge into one Position.
_Avoid_: Duplicate, merge (as a noun)

**Split position**:
The Position a Repertoire's card shows: following Variation 1's main line from its starting Position, the first Position where Variation 1 holds more than one Move; its last Position when the line never branches; the start Position for an empty Repertoire (R-241, R-245).
_Avoid_: Key position, signature position, thumbnail position

**Needs you today**:
A Repertoire whose card offers a training action today: Review N (Moves due) or Learn 1 variation (a Variation it may learn today) (R-242, R-243, R-246, R-273). The rest are "Up to date".
_Avoid_: Pending, active

**Starter repertoire**:
An owner-approved Repertoire for a Tier, published by an Admin, that a Player can take as a starting point.
_Avoid_: Template, default repertoire, course

### Assignment and ownership

**Assignment**:
A Coach giving a Repertoire to a Player or a Group, live-linked: the Player trains the Coach's Repertoire and sees the Coach's later edits. May carry a deadline. A Group assignment applies to current and future members while they remain in the Group.
_Avoid_: Copy, share, subscription

**Teaching material**:
A Coach's own Repertoire assigned to at least one Player or Group. It is not the Coach's own training: it leaves the Coach's Today and its counts, though the Coach can still open it and train it from its page (R-230).
_Avoid_: Library, course

**Assignee** (of a Coach's Repertoire):
A Player an Assignment reaches, individually or through a Group, including one who made a Fork of it. "Assigned to N" counts assignees (R-225, R-230). The **live players** are the assignees who still train it, Forks left out (paused ones count); the delete warning counts those (R-131).

**Fork**:
A Player's personal, editable copy of an assigned Repertoire, cut off from the Coach's later edits. The only way for a Player to change or add Moves to something they were assigned.
Its **Fork origin** records the source Repertoire and the assigning Coach's display name at fork time; the source becomes unknown when that Repertoire is deleted, and the name stays (R-49), so the Player's list can say whose Assignment it was. A Coach learns that a Repertoire shared with them is the Fork of their own Assignment, and links to it, only while it is shared through an active link (R-43, R-155); the newest such Fork is named.
_Avoid_: Clone, copy, duplicate (in the code and docs; the UI labels a Fork "Own copy" and its action "Make my own copy", ruled UI wording, R-226)

**Fork offer**:
A 30-day offer to keep a Fork of an Assignment that ended for a Player (unassigned, unlinked, left the Group, or the Repertoire deleted). It holds a snapshot taken when the Assignment ended, so later Coach edits or deletes do not change what the Player can keep (R-44, R-130, R-131).
_Avoid_: Copy offer, export

**Deadline** (of an Assignment):
A calendar date by which the Player should have every own-side Move Tracked, which makes the Assignment **done** (R-129, R-181). Passed and not done, the Assignment is **overdue** for the Player and the Coach (R-51); nothing is blocked. Not the same as a Review being Due.
_Avoid_: Due date (collides with Due)

**Paused** (Assignment):
A Player's pause of an Assignment: it stays assigned but adds no Reviews and no new Moves until resumed (R-46). A paused Assignment can still be overdue (R-132).
_Avoid_: Suspended, archived

**Updated** (Assignment):
The flag a Player sees on an assigned Repertoire after the Coach changed its Moves, Comments or marks since the Player last opened it (R-133, R-136).
_Avoid_: New, changed

**Comment**:
Text on a Move of a Repertoire, from PGN or written in the builder. It belongs to the Repertoire: it is exported with it and seen by whoever may see the Repertoire (R-102, one paragraph per R-105). On a Coach's own Repertoire it is a Coach note.
_Avoid_: Annotation, note (a Personal note is private)

**NAG**:
A PGN symbol on a Move, such as ! ? !? or ⩲, kept with the Move, shown after its SAN wherever the Move is written, review included ("6... a6!? ⩲", R-268), and exported (R-175). Only the standard move and position assessments are shown; others are kept and exported.

**Annotation** (only as the umbrella): a Move's Comment and NAGs together, as an import fills them in (R-176). Never for a Comment alone.

**Personal note**:
A Player's private note on a Move or Position of any Repertoire they train, including a live-linked one. Never visible to the Coach.
_Avoid_: Annotation, comment (a Comment belongs to the Repertoire)

**Coach note**:
A Coach's note on a Move of a Repertoire they own, shown to Players they assigned it to; or on a Repertoire a Player shared with them, shown read-only to that Player with the Coach's name (R-42, R-107).
_Avoid_: Annotation, comment (a Comment belongs to the Repertoire; discussion is a Thread)

**Reconciliation**:
Carrying a Player's training state across a change to a live-linked Repertoire: unchanged Moves keep their state, new Moves become to-learn, removed Moves leave review, a changed Move starts fresh. Followed by a "coach updated" Notification. It has no step of its own: Reviews are keyed by position and Move, so the training day reading the live Repertoire is the Reconciliation (owner, #452); the edit's Move changes (`playerMoveChanges`) name what was added and removed.
_Avoid_: Sync, migration, re-upload

### Training

**Learn pass**:
The first encounter with a Move: shown with arrows, then retested blind. A Move enters Review only after its Learn pass. With the Player's **arrows setting** off (R-205), the arrow round is skipped: the Move is asked blind at once and a wrong answer shows its arrow.
_Avoid_: Practice, lesson, teach mode

**Learn order**:
The order new Moves are taught in by default: the Player's Repertoires in their order, then each Variation's walk (R-145).

**Focus**:
The one Variation a learn session teaches (R-206, R-272); a Line is no longer a focus. Without one, the session teaches the Variation to learn (R-273).

**Variation in progress**:
The one Variation of a Repertoire whose learning a Player started (its first Move taught by a Learn pass) and that still has untracked own-side new Moves (R-270). While it exists, no other Variation of that Repertoire starts learning. A Move tracked through a transposition never starts one.
_Avoid_: active variation, current variation (that is the Variation open on the page)

**Variations a day**:
The daily learning limit (R-269): how many Variations a Player may start learning per Repertoire per day, the Repertoire's own number from Settings, else the Player's default. Continuing the Variation in progress uses none. A learn session teaches the whole Variation.

**Review**:
The spaced-repetition schedule for one own-side Move, started by its Learn pass (or, before R-274, "I know this"), one per (Player, Repertoire Move). Also the session in which due Reviews are drilled.
_Avoid_: Card (implementation word), practice pool, drill (fine as a verb; in code, "drill" also names the training screen's interactive session, ReviewDrill and LearnDrill, R-149)

**Tracked** (Move):
An own-side Move the Player has a Review of: its Learn pass finished (or, before R-274, "I know this", R-58). An Assignment is **done** when every own-side Move of its Repertoire as it is now is Tracked, so a Coach edit that adds Moves makes it not done again (R-129, R-181). Tracked says nothing about recall: a Due or skipped Move is still Tracked.
_Avoid_: Learned (that is a Move state, R-151), known, completed

**Due**:
A Review whose scheduled time has arrived, so it belongs in the next review session.
_Avoid_: Overdue (unless meaning past due by a stated margin), pending

**Next due**:
The earliest time after now at which a Review of a Repertoire that is not paused becomes Due; none when no such Review is waiting. Shown when nothing is Due.

**Allowance**:
How many Variations the Player may still start learning today in one Repertoire: its Variations a day less the Variations started there since midnight in the Player's time zone, never below zero (R-269). Continuing the Variation in progress needs none. An unscoped learn session teaches the first Repertoire in the Learn order that has a Variation to learn (R-239, R-273).
_Avoid_: quota, budget (a bare "budget" is the Review budget)

**Review budget**:
The most Reviews the app asks of a Player in a day, from any entry point; Reviews done today count against it, and Moves over it wait, the most at-risk first (R-300). Not the Allowance, which counts new Variations.
_Avoid_: session size, daily limit

**Pace**:
A named bundle of the Player's training numbers (Review budget, break, Learning hold, Variations a day): Gentle, Steady, Intensive or Full, or Custom once a number was edited (R-301). A suggestion by workload; it gates nothing.
_Avoid_: level, tier, plan

**Learning hold**:
While more Reviews wait than the Pace's number, starting a new Variation is held back; the Variation in progress continues and "Learn anyway" overrides it (R-302).

**Training day**:
Everything one day's training decides from: the Repertoires in scope (paused ones included), the Player's Reviews, the Moves learned or skipped, the Variations each Repertoire started today and its open Variation, the Reviews left in today's Review budget and each Repertoire's Variations a day. Due counts, Next due, the Allowance and what the training screen starts with are all read from it.

**Lapse**:
A failed Review: the Player played a wrong Move in a drill, or a Player mistake in a real game was detected. A Lapse makes the Move Due now and shortens its schedule.
_Avoid_: Miss, error, demotion

**Ask**:
One time a review session puts a Move's position to the Player. A Move's **first ask** in a session comes from the queue of Due Moves; a chained Move (the next own-side Move of the same line, when it is also in the session, R-143) is asked at once after it. A Lapse or hint brings the Move back as a Repeat (R-78).

**Repeat**:
A later Ask, in the same review session, of a Move answered in it, because its FSRS learning or relearning step (1 or 10 minutes) brings it back before the end of the training day (R-78, R-59). It is asked once its step has run out, before the next first ask, and asked early when nothing else is left. Repeats count toward the session size and are never cut by it; each records its own outcome.
_Avoid_: Round, retry, relearn

**Practice**:
A session over the Tracked Moves of a Repertoire or Variation, any time, even with nothing Due (R-320). Answers are checked, shown and repeated as in Review; a right one changes no date and a miss is a Lapse. Not the retired v1 practice pool.

**Self-test**:
The Player's own check of a Repertoire or Variation before a game: every own-side Move of it is asked, Tracked or not, and the session ends with a score and the missed Moves (R-321). It changes nothing: no Review, Lapse, Allowance or Review budget is touched, nothing is stored and no Coach sees it. Since R-326 it runs only as the Prep check; "Test yourself" left the repertoire page.
_Avoid_: Test out, quiz, exam, "I know this" (retired, R-274)

**Pre-game prep**:
Preparing for one game against one opponent, from the opponent's search result on Players (R-326): the opponent's opening families against the Player's side, matched to the Player's lines, ticked and checked once. Not Repertoire training: nothing is stored. With no games found, the Player picks families from their own Repertoires (R-327).

**Prep check**:
The temporary check of Pre-game prep: a Self-test over the own-side Moves on the Player's lines through the Meeting points of the ticked families (R-326).

**Meeting point**:
The deepest position the Player's Repertoires of a side reach along a named opening line from the taxonomy (R-216), walked by position key; a position counts only when the lines have a move from it or reach it by a move. Prepared when the Player is to move there or the line ends, except at the start position: when none of a White Player's first moves is the opening's, the opening is not met (it never arises in their games) and is not checkable. Otherwise the opponent's next move has no reply and the family is flagged "no line". With no repertoire with moves for the side, there is no meeting point.

**Mastered share**:
Of a Repertoire's own-side Moves, the share that are learned (Move state, R-151) with retrievability at 90% or more today (R-322). Per Move, unlike the Mastered badge of a Line or Variation (R-56).

**Free play**:
A second training mode where the Player plays against their Repertoire from the start rather than drilling Due Moves.
_Avoid_: Sparring, practice

### Real games

**Imported game**:
A real game of a Player brought in from a linked Lichess account (rated standard blitz, rapid and classical games, #435), a linked Chess.com account (#436), both only the last 12 months (R-296), or an uploaded or pasted PGN (#434). It is stored with its own PGN and the Player's side, once per Player however often it is added, and listed under Games > My games, where it opens on the in-app board. A Player keeps at most 5,000. It is private to the Player: Coaches do not see Imported games or their Deviations until the owner decides otherwise (R-283; the Deviation slice, #498, kept them private).
_Avoid_: Game (unqualified, ambiguous with drills)

**Deviation**:
The first point where an Imported game leaves a Repertoire. Two kinds:
- **Player mistake**: the Player chose a Move other than the Repertoire's, in a position the Player's Repertoires cover. Causes a Lapse once per game and Move (R-315) and ranks that Move first in review; a game has one, the earliest against the Repertoires the Player trains now (R-318). The Coach dashboard flag (R-24) is not built while Imported games stay private.
- **Opponent left book**: the opponent played a Move the Repertoire does not prepare. Produces a suggestion to add a line from the explorer.
_Avoid_: Error, blunder, out-of-book (unqualified)

**Game analysis**:
Stockfish's evaluation of every move of an Imported game or a Broadcast game, run in the Player's browser on demand: an evaluation per move, Inaccuracy/Mistake/Blunder labels with the better move, and an accuracy per side (R-286, R-287). A complete Game analysis of an Imported game is saved with the game (a **Saved analysis**, R-289, R-291); one of a Broadcast game is not. Not seen by a Coach today (not decided, R-289). Its labels are about engine evaluation, not the Repertoire: a Blunder is not a Deviation, and a Deviation is not a Blunder.
_Avoid_: Review (that is FSRS training), computer analysis

**Broadcast game**:
An over-the-board game Lichess broadcast, found by a FIDE ID search through the broadcast index for opponent preparation (R-171). It is not an Imported game: no Deviation, no Coach visibility (R-172).
_Avoid_: Imported game, real game (for these)

**Opening family**:
The part of a Broadcast game's Lichess opening name before the first colon ("Sicilian Defense" from "Sicilian Defense: Najdorf Variation"); when the game has no name, the family of its ECO code's taxonomy entry; with neither, "Other". Opponent's games groups by it, and pre-game prep uses the same rule (R-189, R-328). Within a family the Players drill-down splits by the opening variation: the part of the name after the colon up to the first comma ("Najdorf Variation" from "Sicilian Defense: Najdorf Variation, English Attack"), or none. That is not a Repertoire's **Variation**.

**Broadcast month**:
One monthly Lichess broadcast dump, indexed nightly while among the 12 newest, or when a search needs it first (R-184, R-195). Its state is pending, processing, done or failed.

**Broadcast tournament**:
One Lichess broadcast event (a "tour" in Lichess's API and in code), fetched once when finished and indexed beside the Broadcast months. It reaches the index only from an Approved organiser's nightly list (R-196, R-201). Its state is pending, processing, done or failed, as a month's.
_Avoid_: event (for the indexed unit)

**Approved organiser**:
A Lichess account whose broadcast tournaments are listed nightly; the owner approves each (R-196, R-200). Not a player searched (R-191).

**Official broadcast**:
A broadcast Lichess marks official; its games reach the monthly dumps, so a Broadcast month's games count as official.

**Community broadcast**:
A broadcast not marked official; never in the dumps. Where a community game and an official copy of it both exist, a search shows the official one.

### Coaching

**Goal**:
A target a Coach or Player sets for a Player. Three kinds:
- **Habit goal**: a training-frequency target (for example, review every day).
- **Mastery goal**: a Line or Variation mastered by a date.
- **Results goal**: no Player mistake Deviations in the next N Imported games.
_Avoid_: Target, objective, quest (v1 gamification)

**Thread**:
A conversation. Three kinds: a 1:1 thread between a Coach and a linked Player, a group thread for a Group, and a move comment thread attached to a Move or Position.
_Avoid_: Chat, conversation, DM

**Notification**:
An in-app notice to an Account about something that happened (new Assignment, coach update, message, goal event).
_Avoid_: Alert, message (a message lives in a Thread)

**Digest**:
A daily email summarising an Account's unread Notifications. On by default; the Account can opt out.
_Avoid_: Newsletter, summary email

**Weak spot**:
A Move or Line where a Player keeps lapsing, surfaced on the Coach dashboard.
_Avoid_: Problem area, blunder

**Move state**:
Where one own-side Move of a Repertoire stands for a Player, as the Coach sees it, in exactly one of four (R-151): not started (no Review), skipped ("I know this" before R-274, never graded since), Due, learned. Counted for a Repertoire, a Variation and a Line; Mastered is a badge on those, not a fifth state. A Review counts wherever the Player trained the Move (R-156).
_Avoid_: Status, progress level

**Standing**:
A set of Moves' counts per Move state (not started, skipped, Due, learned) and whether that set is Mastered: what the Coach sees for a Repertoire, a Variation or a Line.
_Avoid_: Stats, summary

**Coach view**:
What a Coach sees of one of a linked Player's Repertoires, as the access rules decide it (Q26): the Repertoire, whether it is assigned or shared, the Assignment's status, and its Standing where granted; of a forked Assignment only that it is forked, naming the Player's Fork when they share it (R-155). It is tagged assigned, shared or fork by one rule on every coach page: a forked Assignment, or a shared Repertoire that is the Player's Fork of the Coach's own, is a fork.
_Avoid_: Progress row, card (a card is how the player page shows one)

**Last trained**:
When a Player last trained on a Repertoire the Coach may see progress on (R-154), shown as whole days ago in Vilnius. Training on a private Repertoire never shows.
_Avoid_: Last active, last seen

### Product structure

**Tier**:
A rating band (0-1400, 1400-2000, 2000+) used as a QA persona and to pick soft defaults (suggested depth, Starter repertoire). Never gates a feature.
_Avoid_: Level, band (retired v1 term), plan

**Entitlement**:
What an Account is allowed to use on the commercial side. Everything is free in the MVP; Entitlement is the seam where coach subscriptions will attach.
_Avoid_: Plan, tier (a Tier is a rating band), permission

**Milestone**:
One of the three MVP delivery stages: M1 Core loop, M2 Coaching, M3 Ecosystem.
_Avoid_: Phase, release, sprint

## Relationships

- An **Account** is always a **Player**; it may also have the **Coach** capability and the **Admin** capability.
- A **Coach link** joins one **Coach** to one **Player**; it is created when the Player accepts an **Invite**. A Player may have many Coach links.
- A **Group** belongs to one **Coach** and contains Players the Coach is linked to.
- A **Repertoire** has one **Side**, one owning Account, and many **Variations**. Its **Moves** connect **Positions**, identified by **Position key**, so **Transpositions** merge.
- An **Assignment** links one Repertoire to a Player or a Group, live. A **Fork** turns an Assignment into a Player-owned Repertoire.
- Each own-side **Move** a Player trains has a **Learn pass** and then one **Review**, which becomes **Due** on schedule and records **Lapses**.
- A Coach editing an assigned Repertoire triggers **Reconciliation** for every affected Player and a **Notification**.
- An **Imported game** may produce one **Deviation**; a Player mistake Deviation causes a **Lapse**.
- A **Goal** is set by a Coach or the Player for one Player; a **Results goal** is measured over Imported games.
- **Notifications** roll up into the daily **Digest**.

## Visibility

- A Coach sees everything about the Repertoires they assigned to a Player. A Player's Imported games stay private for now (R-283).
- A Player's own Repertoires (built, imported or forked) are private unless the Player shares them.
- **Personal notes** are visible only to their author.
- Unlinking ends a Coach's access immediately; the Player keeps their progress and is offered a Fork.

## Flagged ambiguities (resolved where marked R-n)

- **"Review"** is both the per-Move schedule and the drilling session. Kept deliberately; if it causes confusion, rename the session "review session".
- **"Line"** is used for progress and Mastery goals, but storage and scheduling are per Move. Mastered = every Move in the learned Move state (not Due, not skipped, not not-started) and FSRS retrievability >= 90% today (R-56, R-178). An Assignment is done when every own-side Move is Tracked (R-129, R-181), not learned: "learned" keeps only the Move state meaning (R-151).
- **Same Move in two Repertoires** (for example, two Coaches assigning overlapping openings): one Review per Player, position and Move (R-53); different answers in the same position are trained in context (R-54).
- **"Shared"** for a private Repertoire means shared with chosen linked Coaches, read-only with progress (R-42).
- **Fork and training state**: a Fork keeps the Player's Reviews, since Reviews belong to the Player, not the Repertoire (R-43, R-53).
- **"Trainer"** collides with the FIDE trainer title; use Coach for the capability and "FIDE trainer title" for the badge.
- **"Tier"** must not be used for Entitlement or subscription levels.

## Retired v1 terms

These come from v1 (`archive/v1/mychess/CONTEXT.md`) and are not used in v2. FSRS per Move replaced the v1 mastery model.

- **Learn unit**: replaced by the per-Move **Learn pass**.
- **Band** (Bronze/Silver/Gold/Platinum): retired; there is no depth gating. Do not confuse with **Tier**.
- **Practice pool**: replaced by **Review** (FSRS schedule). **Practice** is now R-320's session over Tracked Moves.
- **v1 Variation** (as the identified, addressable unit, before this word named a part of a Repertoire): replaced by **Move** for storage and scheduling; use **Line** in prose.
- **Solved / learned / mastered plies**: replaced by Review state.
- **Attempt**: no longer a domain unit; a drill outcome is either a pass or a **Lapse**.
- **Mastery** (as the name of the v1 teaching module): retired; "mastery" now only appears in **Mastery goal**.
- **Student**: use **Player**.
- Kept with a new meaning: **Repertoire** (now one Side, many Variations, position-keyed), **Variation** (now one opening), **Reconciliation** (now triggered by any Coach edit to a live-linked Repertoire, not only variation removal).
