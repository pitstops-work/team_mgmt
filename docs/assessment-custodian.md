# Data Analyst written assessment

A surface under `/recruitment` for the central MIS post on the Dignified Life
urban programme: candidates sit the paper, the panel marks it beside the
marking scheme, the dashboard ranks them against the hire bands. Ported from a
standalone Claude artifact, whose limitation was that a candidate outside the
owner's organisation could not write to it — half the submissions travelled as
a base64 code the candidate emailed and the panel pasted in. Real logins
replace that; the code path is gone.

## Names

The post was **Product Custodian, Central Management Information System** until
16 December 2026 and is now **Data Analyst**; the programme was **Dignified Life
Urban Programme** and is now just the **Urban Programme**. Candidate-facing and
panel-facing strings were renamed in both repositories.

Internal identifiers were deliberately **not** renamed, because nothing reads
them but the code and renaming them means reloading rows for no gain:

| Stays | What it is |
|---|---|
| `custodian-paper`, `custodian` | the two `AssessmentScheme` row keys |
| `ASSESSMENT_KEY = "custodian"` | the submissions' assessment column |
| `scripts/load-custodian-*.ts` | the loaders |
| `docs/assessment-custodian.md` | this file |
| `assessment-candidate`, `assessment-panel` | the two role slugs |
| `urban-mis-hiring`, `mis-custodian-assignment.md` | the private repo and its paper |

## How it runs (December 2026)

**One supervised sitting of 60 minutes, then the interview the same day.** The
candidate attends in person or on a call, signs in, shares their screen, and
presses Start with a member of staff beside them. The staff member does not mark
and does not need an account — the clock and the Finish button are on the
candidate's own screen, which is being shared anyway.

It was a 48-hour take-home of 285 indicative minutes until 16 December 2026. The
take-home paper is kept at `docs/archive/` in the private repo, and its Parts 4
and 5 under `retired` in `key.json`, so either can be swapped back.

Five parts, 100 marks, 56 minutes of work inside a 60-minute window:

| | Part | Marks | Shape |
|---|---|---|---|
| 1 | Programme scope | 10 | Five decisions on §2.6, read as a rule |
| 2 | Reading the briefing | 15 | Three findings |
| 3 | The request queue | 40 | Five requests |
| 4 | Reviewing work produced with AI | 20 | Five determinations on a specification, and one line |
| 5 | One decision | 15 | Three answers |

Part 1 was five lookups against §2.6 until 16 December 2026, when it was
rebuilt: six of its ten marks went to anyone who had simply read the
pre-reading. Now one item is a straightforward application of the rule, kept as
the control against a candidate who answers "cannot be determined" to
everything, and the rest turn on where §2.6 is **silent** (a blank consent
field) or **disagrees with itself** (its four conditions say a household is in
scope; its list of exclusions names a fifth test that is not among them).
Scope over time is deliberately not asked here — that is Part 2's first gap, and
asking it twice would hand the candidate their own finding.

**45 of the 100 marks mark themselves** — Parts 1 and 4 entirely, and both
dropdowns on each request in Part 3 — so the interviewer has a result before
walking in. See *Automatic marking* below.

**Sections 1 and 2 go out in advance** as pre-reading; `tools/build-paper.py`
writes `build/briefing.md` from the same source as the paper's own copy of them,
so the two cannot diverge. The hour does not allow for reading the briefing cold.

**The live exercise is not in this app.** What the paper cannot show — whether a
candidate can get work out of an AI assistant — is twenty minutes in the
interview, over a generated extract with four faults planted in it. Brief,
answers and rubric are in the private repo at `docs/live-exercise.md`; the
interviewer sheet links to it by name.

## The marking scheme is not in this repository

`pitstops-work/team_mgmt` is public on GitHub. The answer key and the model
answers are not here, were never here, and must not be added. They are authored
in `key/key.json` in the **private** assessment repo
(`kotlerster-sudo/urban-mis-hiring`) and arrive at runtime.

`lib/assessment/scheme.ts` loads them, first hit wins:

| | Source | For |
|---|---|---|
| 1 | `AssessmentScheme` row, key `custodian` | **Production.** Seeded out of band. |
| 2 | `CUSTODIAN_SCHEME_JSON` env var (raw JSON or base64) | A preview deployment with no DB write. ~42 KB raw, ~56 KB base64 — watch the platform's env-var budget. |
| 3 | `CUSTODIAN_SCHEME_PATH` (absolute path to key.json) | Local development against the private checkout. |

To seed or update the row, from a machine that has the private repo:

```
pnpm tsx scripts/load-custodian-scheme.ts ~/urban-mis-hiring/key/key.json --check
pnpm tsx scripts/load-custodian-scheme.ts ~/urban-mis-hiring/key/key.json
```

`--check` validates and reports what would change without writing. Nothing is
copied into the working tree; only a 12-character sha is printed, and the
reviewer screens show that sha so the panel can tell which revision of
`key.json` they are marking against.

**Append to `rejects` and `overrides`; never reorder them.** `AssessmentScore`
stores ticked rejects and signals as indices into those arrays, so reordering
silently re-labels every tick already recorded. The loader warns when an entry
changed in place.

The module is `import "server-only"`, so importing it from a `"use client"`
file is a build failure rather than a leaked answer key. The candidate page
imports only `lib/assessment/paperTypes.ts`, which holds candidate-facing
prose and nothing else. The only page that renders scheme content is
`/recruitment/assessment/review/[id]`, and it flattens the scheme into labelled
paragraphs before handing them to the client component.

The paper itself *is* committed, as a generated module — it is sent to every
candidate anyway, so committing it is no worse than serving it. If the panel
would rather candidates could not pre-read it from GitHub, the same out-of-band
mechanism would hold the paper too; say so and it moves.

## Access

New RBAC resource `assessment`, actions `take | list | read | score`:

| Action | Who | What |
|---|---|---|
| `take` | `assessment-candidate`, super-admin | Open the paper, save a draft, submit. Scoped `own`. |
| `read` | `assessment-panel`, super-admin | One submission beside the marking scheme. |
| `score` | as above | Save a mark. |
| `list` | as above | The dashboard. |

Seeded by `pnpm tsx scripts/seed-assessment-perms.ts` (targeted, not
`seed-role.ts` — that one deletes and recreates a role's grants).

### Giving an internal panel member access

Move their `User` onto the **`assessment-panel`** role at `/settings/users`. It
is `MEMBER_GRANTS` plus `assessment.read / .list / .score` — 144 grants against
a member's 141 — so a panel member who was a `member` keeps their ordinary work.
Their way in is the **Written assessment** card on `/portal`, gated on
`assessment.read`. Changes go live within 60s (`ROLE_PERMS_TTL_MS`).

The role exists rather than a few ticks on an existing one because of two
constraints worth knowing before you reorganise anything:

- **`User.role` is a single string.** There is no per-user grant, so granting
  the resource to a role grants it to everyone on that role — `member` and
  `budget-admin` each carry ~20 people, which is too many to hand an answer key.
  The same fact is the role's one sharp edge: **only move a `member` onto it.**
  An `admin` or `budget-admin` moved here would *lose* access, because it
  carries no admin or budget grants.
- **`/settings/roles` cannot create a role** (there is no POST on
  `/api/admin/rbac/roles`), which is why the role lives in `ROLES_CONFIG` in
  `lib/rbacSeed.ts` and is seeded by script.

`assessment-panel` deliberately holds no `recruitment.*`: scouting desks are
other roles' candidate PII, and a custodian-panel member has no business there.
That is also why the portal card is gated on `assessment.read` and not on
`recruitment.list`.

A super-admin can still widen it by hand at `/settings/roles` → the role → the
`assessment` group, if some other role should carry it.

A candidate is an ordinary `User` row on the `assessment-candidate` role; there
is no second identity system. Two layers confine them, and **both** are needed:

- `assessmentCandidateAllowedPath()` in `middleware.ts` — the URL allowlist,
  which runs *before* RBAC. Without an entry here the click silently redirects.
- the `assessment.take` grant — without it the page 404s.

Surfaces: `assessment.paper`, `assessment.review`, `assessment.dashboard`.

`app/(app)/layout.tsx` renders bare chrome for the candidate role: they have no
nav worth a sidebar.

### Inviting a candidate

`/settings/users` → new user → role `assessment-candidate`, and **set the
password in that form**. Do not look for an invite or reset email: no sending
domain is verified, so every mail 403s silently
([[resend_email_silently_refused]]). Send the credentials out of band.

They sign in at `/login`, which pushes `/portal`; the middleware bounces them to
`/recruitment/assessment`, and so does `/` → `/operations`. There is no nav in
their chrome, so the paper's own header carries the only two other things they
can do: **Change password** (`/settings`, allowed as an exact path — the rest of
the settings subtree is not, and the page hides every section they have no grant
for) and **Sign out**.

After hiring, note that `AssessmentSubmission.candidateId` is
`onDelete: Cascade`: **deleting the User deletes their paper and its marking.**
To retire a login while keeping the hiring record, move them to `viewer`
instead of deleting them.

The 48-hour window in the paper is **not enforced in code.** `submittedAt` is
recorded so lateness is visible, and a candidate can keep editing and re-submit
afterwards, which replaces what the panel sees. Say so when you send the paper,
or ask for a lock.

## Pages

| Route | Grant | Notes |
|---|---|---|
| `/recruitment/assessment` | `assessment.take` | The paper. A panel member is redirected to the review list. |
| `/recruitment/assessment/review` | `assessment.read` | Submission list; `?paper=1` previews the paper read-only. |
| `/recruitment/assessment/review/<id>` | `assessment.read` | Answers beside the scheme; per-part score, rejects, signals, and the automatic marks. `score` to save. |
| `/recruitment/assessment/review/<id>/sheet` | `assessment.read` | **One page for the interviewer**, print-styled: automatic result, what they got wrong with the key's reason, their own sentences, questions to ask. |
| `/recruitment/assessment/dashboard` | `assessment.list` | Per-part scores, automatic column, distribution, averages, who is unmarked. |

APIs: `GET`/`PUT`/`POST /api/assessment/submission` (the candidate's own paper —
no id on the wire, the row is resolved from the session),
`POST /api/assessment/start`, and `PUT /api/assessment/submissions/<id>/score`.

Each candidate path needs an entry in `assessmentCandidateAllowedPath` in
`middleware.ts` as well as the RBAC grant — per [[middleware_rbac_layering]],
that list runs BEFORE RBAC, so a missing entry makes the click redirect in
silence. They are listed one at a time and not as an `/api/assessment` prefix,
because a prefix would also hand over `/api/assessment/submissions`, which is
every other candidate's paper.

## The window

`AssessmentSubmission.startedAt` is stamped once, by `POST /api/assessment/start`,
and never moves: a second call returns the first start, so a reload, a dropped
connection or a double click buys nobody another hour. A row that already exists
with a null `startedAt` is stamped rather than left — otherwise that candidate
would be refused every save for ever.

Everything after that is computed from `startedAt` plus the paper's own
`windowMinutes`:

- **The routes refuse writes past the deadline.** The countdown in the browser
  is a courtesy; `windowClosed()` in the save path is the rule.
- **A sitting that times out still reaches the panel.** The close flips the row
  to `submitted`, and `effectiveStatus()` treats a closed window as submitted
  whatever the stored status says — a paper abandoned at 59 minutes must not sit
  in the list as a draft on the one day it is needed.
- **The paper is only in the payload while the sitting is running.** Before
  Start the page renders `StartGate` without the paper prop at all; after the
  close it renders a completion notice. A timed sitting that serves the
  questions an hour early is not a timed sitting.

## Automatic marking

`key.json` carries an `auto` map — answer key → accepted values and marks — which
`build-paper.py` copies into `marking.auto`. `autoMark()` runs **on read**, so
nothing is stored and a corrected key re-marks every paper on the next reload.

Three guards, because a box that silently stops being marked is worse than one
that is marked wrongly:

1. `build-paper.py` **fails** if an `auto` key is not a box the paper generates.
2. It also fails if an accepted value is not an option that box offers — such a
   value could never be chosen, so it would mark everyone zero.
3. `validatePaper()` refuses a paper whose `marking.auto` names an unknown key,
   so the same check holds for a paper loaded from anywhere.

These are **answers**, so they live in `Marking`, never in `Paper` — see *Why
the candidate's copy is a projection* below. `marking.auto` would have been in a
candidate's page payload under the old cast.

## The paper is not in this repository either

Not for secrecy — every candidate reads it — but because it is still being
written, and because the Part 3 request bodies are verbatim, so the only copy
that should exist is the one in the private repo's
`docs/mis-custodian-assignment.md`. A part's SHAPE is data too: each part
carries its own intro and a list of blocks (`statements`, `repeat`, `tickets`,
`fields`), so turning nine requests into five, or an eight-point design question
into three boxes, is a row edit. An earlier version named each part's shape in
the type (`p1FindingCount`, `part3Fields`) and so needed a deploy to change the
paper's structure, which defeated the point of loading it at runtime.

`lib/assessment/paper.ts` loads it exactly as the scheme is loaded, first hit
wins: the `AssessmentScheme` row with key **`custodian-paper`**, then
`CUSTODIAN_PAPER_JSON`, then `CUSTODIAN_PAPER_PATH`. One table, two kinds of
row; each loader validates its own shape and refuses the other's.

### Revising it

In the private repo:

```
python3 tools/build-paper.py
```

Then from a pitstops checkout:

```
npx tsx scripts/load-custodian-paper.ts ~/urban-mis-hiring/build/paper.json --check
npx tsx scripts/load-custodian-paper.ts ~/urban-mis-hiring/build/paper.json
```

Live within 60 seconds. **No deploy** — that is the point of the move. Weights,
titles, hire bands, the facts table and every word of prose are row content.

`build-paper.py` derives rather than restates, so the paper cannot contradict
itself:

- the **weights** come from the section 8 table, and the build FAILS if they
  disagree with `weights` in `key.json`;
- the **hire bands** come from `key.json`, the only place they are defined;
- the **facts table** at the head of the paper is computed from each part's own
  "Indicative time" line and the submission window in section 9 — change
  section 9 to four hours and the table follows.

### What is still a code change

- **A sixth part.** `AssessmentScore` stores p1…p5 as five columns, so a sixth
  scored part needs a migration. Reweighting the five, renaming them, reordering
  them, or changing any part's shape is not a code change.
- **A new kind of block.** `statements`, `repeat`, `tickets` and `fields` cover
  the current paper; a fifth kind needs a case in `validatePaper`, in
  `blockFieldKeys`, and in the three places that render blocks (PaperClient,
  the console's `answerRows`, the sheet's `writtenAnswers`).
- **A new kind of field.** `PaperField.kind` is text / textarea / select.
- **The length of the sitting is not** — `windowMinutes` comes from section 9 of
  the paper, and `build-paper.py` refuses to build a paper whose parts' own
  indicative times add up to more than the window it publishes.

### What to be careful about

**Renaming or removing a field key orphans answers.** They are stored under the
keys the paper defined at the time. The load script counts how many submissions
actually hold an answer under a key that is about to disappear and says so
before writing; `--check` stops there.

**The nine request bodies are in the senders' own voice on purpose** —
extracting a requirement from informal, mistaken or over-confident prose is
what Part 2 measures. Do not tidy them. Section 2 of the briefing contains the
planted gaps Part 1 is marked against: check the key before editing a word of
it.

### Why the candidate's copy is a projection, not a cast

`validatePaper` returns `{ paper, marking }`: `paper` is what a candidate may
see, `marking` is the weights and the bands. It **builds** `paper` field by
field rather than casting the parsed row, because the first version did cast
it — and a cast narrows the type while keeping the value, so the whole row
travelled into the candidate's page payload and the hire bands turned up in it.
Anything added to the row but not named in that projection will not reach a
candidate, which is the safe direction.

### Checking the boundary again

There is a script for it, because this check has to be re-run after any change
to the surface and a naive version of it passes when it should fail:

```
npx tsx scripts/check-assessment-boundary.ts
python3 -I scripts/check-assessment-boundary.py <the outDir it printed>
```

It signs in to **production** as a throwaway candidate and a throwaway panel
member, walks the paper as a candidate does, dumps the HTML and every asset each
one is served, and deletes both accounts in a `finally`. Last run, 16 December
2026, against the live paper and key:

| | scheme fragments |
|---|---|
| candidate, before Start | **0** of 133 |
| candidate, during the sitting | **0** of 133 |
| candidate, gate open (all 5 parts) | **0** of 133 |
| candidate, after the window closed | **0** of 133 |
| panel console | 68 of 133 ← positive control |
| interviewer sheet | 8 of 133 |
| submission list | 0 of 133 |

Also confirmed in that run: all **20 of 20** automatically marked boxes rendered
with nothing distinguishing the accepted option; the paper is absent from the
payload before Start and gone again after the close; and a `PUT` 61 minutes
after Start returned **410**, flipped the row to `submitted`, and did not write
the late answer.

Three traps the script now encodes, each of which made an earlier version of
this check report the wrong thing:

1. **An option list is not an answer.** A box must offer its accepted value, so
   "the accepted value appears near its key" matches every dropdown ever
   rendered — it reported four leaks that were just the Part 1 selects. What
   matters is whether anything *distinguishes* the right option. A blank
   placeholder carrying `selected` is the empty state, not a leak.
2. **The gate hides three parts.** Fifteen of the twenty marked boxes are behind
   the Part 2 gate, so a dump taken straight after Start sees five of them and
   reports nothing found — which is the gate, not the boundary. The script opens
   the gate first, and the analyser fails if it cannot match all twenty.
3. **The shared bundles are not the payload.** `"auto"` appears in every
   Tailwind/React chunk. The analyser separates the page's own HTML from the
   assets, or it cries leak on every run and stops being read.

The sharpest needle is no longer a band label: **`marking.auto` is the literal
answer key to Parts 1 and 4**, 45 marks for reading a page source. The script
greps for it as a pairing of key to accepted value, not as loose strings.
