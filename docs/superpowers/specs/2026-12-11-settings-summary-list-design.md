# Settings: the summary list (option B) - design

Issue: #485. Owner decision 2026-12-10: option B, the summary list with
drill-down, with option C's "Fine-tune numbers" fold inside Training.
Options page: https://claude.ai/artifact/Cm8W3fufXqFurjAw7m4GK5.

No setting is added, removed or renamed. No ruling changes: R-237 (explicit
Save buttons) holds on every screen with a form; Coach mode keeps acting at
once, as it does today.

## What is wrong today

`/settings` is one column of six cards, about four phone screens: Training
(four paces, four numbers, an arrows box and one field per repertoire), My
coaches, Account (display name and sign-in methods), Coach mode, Install the
app, and Your data with Delete account. Preferences, relationships, security
and a danger zone share one scroll, and rare settings weigh as much as the
pace.

## What changes

### 1. Settings home: a short list

`/settings` is a list of rows. Each row names a screen and shows its current
value, so most checks need no tap:

| Row | Value shown | Opens |
| --- | --- | --- |
| Training | the pace and the reviews a day, e.g. "Steady, 20 reviews a day"; "Custom, ..." off the paces | `/settings/training` |
| Profile | the display name | `/settings/profile` |
| Sign-in methods | Email, then each connected provider: "Email, Lichess" | `/settings/sign-in` |
| My coaches | "None", "1 coach", "2 coaches" | `/settings/coaches` |
| Coach mode | a switch, on or off, with the one-line intro | acts at once |

A second group holds Install the app (only where the browser offers an
install, as today), Export my data, and Delete account last, in the error
colour.

Coach mode is a switch (`role="switch"`) in its row. Switching on acts at
once; switching off is still refused while players are linked (R-100), and
the refusal with the players to unlink shows under the row.

### 2. One screen per job

Each row opens its own screen with one job and, where it has a form, one
Save. A screen's header is its own title, with the back link "Settings" to
the list (keeping `?from=`, so the list's own back link still returns to the
tab Settings was opened from).

- **Training** (`/settings/training`): the pace first; then a fold, "Fine-tune
  numbers", holding reviews a day, the break, the learning hold, variations a
  day and the learn arrows; then Save; then a row "Per repertoire" with how
  many repertoires have their own number, opening its own sub-screen. (Built
  with the row below Save, not above it: the row leaves the screen, so Save
  stays with the fields it sends.)
  The fold opens by itself when a refusal names a field inside it. Choosing a
  pace still fills the numbers, folded or not.
- **Per repertoire** (`/settings/training/repertoires`): every repertoire the
  player trains with its own number, and Save; back goes to Training. Saving
  it keeps the other training settings as stored. With no repertoire, the
  Training screen shows no Per repertoire row, and the sub-screen says there
  is nothing to set yet.
- **Profile** (`/settings/profile`): the display name.
- **Sign-in methods** (`/settings/sign-in`): the providers, as today. Linking
  and unlinking come back here, with `?error=` shown here.
- **My coaches** (`/settings/coaches`): as today.
- **Install the app** (`/settings/install`): as today; where the browser has
  no install to offer, one line says so.
- **Export my data** (`/settings/export`): the download, or the ask to sign in
  again (R-95).
- **Delete account** (`/settings/delete`): what goes and the delete control.

The Lichess notice (R-90) shows above the list and on every Settings screen
until dismissed.

### 3. Desktop: two panes

From `lg` (1024px) Settings is two panes: the list on the left, the open
screen on the right, the open row marked. `/settings` shows Training on the
right. Below `lg` the list and each screen are separate pages.

### 4. Links into Settings

- `ROUTES.trainingSettings` becomes `/settings/training`, `ROUTES.myCoaches`
  and `myCoachesPath(from)` `/settings/coaches` (plus `?from=`).
- Old links `/settings#training` and `/settings#coaches` land on their screen.
- `requireCoach` still sends a non-coach to `/settings`.

## Not in this slice

- No new setting, no setting renamed or removed, no change to what a save
  does.
- No change to the account menu beyond where its links lead.

## Acceptance criteria

- The list shows each row's current value; each row opens its screen.
- Each form screen has one Save; Per repertoire saves without changing the
  other training settings.
- Coach mode switches from its row; switching off with linked players is
  refused with the players listed.
- Two panes from `lg`, one at a time below.
- Old hash links and every link into Settings land on the right screen.
- Screenshots at phone and desktop width in both themes; gate and E2E green.
