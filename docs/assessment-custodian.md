# Product Custodian written assessment

A surface under `/recruitment` for the central MIS post on the Dignified Life
urban programme: candidates sit the paper, the panel marks it beside the
marking scheme, the dashboard ranks them against the hire bands. Ported from a
standalone Claude artifact, whose limitation was that a candidate outside the
owner's organisation could not write to it — half the submissions travelled as
a base64 code the candidate emailed and the panel pasted in. Real logins
replace that; the code path is gone.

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
imports only `lib/assessment/custodianPaper.ts`, which holds candidate-facing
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
| `/recruitment/assessment/review/<id>` | `assessment.read` | Answers beside the scheme; per-part score, rejects, signals. `score` to save. |
| `/recruitment/assessment/dashboard` | `assessment.list` | Per-part scores, distribution, averages, who is unmarked. |

APIs: `PUT`/`POST`/`GET /api/assessment/submission` (the candidate's own paper —
no id on the wire, the row is resolved from the session) and
`PUT /api/assessment/submissions/<id>/score`.

## Part 4

Conducted live with the panel, so it has no candidate-facing form — only a
score box and a note field on the review screen. That note is the only record
of the live exercise.

## Editing the paper

Edit `docs/mis-custodian-assignment.md` in the private repo and re-extract;
`lib/assessment/custodianPaper.ts` is generated, not hand-typed. The nine Part 2
request bodies are reproduced in the senders' own voice on purpose — extracting
a requirement from informal, mistaken or over-confident prose is what Part 2
measures. Do not tidy them. Section 2 of the briefing contains the planted gaps
Part 1 is marked against: check the key before editing a word of it.
