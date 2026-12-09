/**
 * The Product Custodian assessment paper — CANDIDATE-FACING CONTENT ONLY.
 *
 * Every string in this file is shown to candidates, so none of it is secret.
 * The MARKING SCHEME is a different thing entirely and is deliberately absent:
 * it never enters a bundle, a prop or this repository. It is loaded server-side
 * from `lib/assessment/scheme.ts` and reaches the reviewer views only.
 *
 * GENERATED, not hand-typed. The prose below is lifted verbatim from
 * `docs/mis-custodian-assignment.md` in the private assessment repo
 * (kotlerster-sudo/urban-mis-hiring). The nine Part 2 request bodies in
 * particular are reproduced in the senders' own voice on purpose — extracting
 * a requirement from informal, mistaken or over-confident prose is what Part 2
 * measures. DO NOT TIDY THEM, and do not edit any of this here: edit the paper
 * in the private repo and re-extract, or the two copies drift and the panel is
 * marking against wording the candidate never saw.
 *
 * This module is prisma-free and safe to import from a "use client" component
 * (see [[client_server_boundary_prisma]] — a value imported from a
 * prisma-importing module into a client component passes tsc and then fails
 * `next build` on `dns`).
 */

/** Markdown (GFM — tables are used) rendered by `<PaperMarkdown>`. */
export type Markdown = string;

export type PaperField = {
  /** Answer key, stored verbatim in AssessmentSubmission.answersJson. */
  k: string;
  label: string;
  hint?: string;
  kind?: "text" | "textarea" | "select";
  opts?: string[];
  /** Taller box for the one-page answers. */
  tall?: boolean;
};

export type Ticket = {
  id: string;
  pri: string;
  from: string;
  subject: string;
  /** Paragraphs of the request, as the sender wrote it. */
  body: string[];
};

export type PartId = "p1" | "p2" | "p3" | "p4" | "p5";

export const PARTS: ReadonlyArray<{ id: PartId; n: string; title: string; max: number }> = [
  { id: "p1", n: "Part 1", title: "Reading the briefing", max: 10 },
  { id: "p2", n: "Part 2", title: "The request queue", max: 35 },
  { id: "p3", n: "Part 3", title: "Design of a follow-up mechanism", max: 20 },
  { id: "p4", n: "Part 4", title: "Practical exercise", max: 20 },
  { id: "p5", n: "Part 5", title: "Operating the request function", max: 15 },
];

export const TOTAL_MAX = PARTS.reduce((t, p) => t + p.max, 0); // 100

// The hire-band thresholds are NOT here. They mirror `hireBands` in the marking
// scheme, and this module is imported by the candidate paper — so they live in
// lib/assessment/submissions.ts, which the paper does not import. Keeping them
// out means nothing scheme-derived at all travels in a candidate's bundle.

// ── Sections ────────────────────────────────────────────────────────────────

/** Sections 1 and 2: instructions to candidates and the background briefing.
 *  Part 1 is answered against this text, so it is part of the paper, not chrome. */
export const BRIEFING_MD: Markdown = "## 1. Instructions to candidates\n\n**1.1 Prior knowledge of Frappe is not required and is not assessed.** The system described in this exercise is built on the Frappe framework. Candidates are not expected to have used it. Section 2 contains all the information about the system's construction that the exercise requires. The competencies under assessment — whether a candidate establishes the facts before building, whether they can hold the behaviour of a whole system in view, and whether they can distinguish a genuine requirement from the terms in which it was requested — are independent of any particular tool.\n\n**1.2 Access to the live system will not be provided.** This restriction is deliberate. Several tasks would, in normal practice, require the candidate to inspect the system before answering. Where that is the case, candidates should state precisely what they would inspect and what they would expect to find. These statements carry substantial weight in assessment. A response of the form \"I would establish how that field is populated, and I would expect to find X\" is valued above a confident conclusion reached without verification.\n\n**1.3 Assumptions are permitted; undeclared assumptions are not.** Where this brief does not supply information a candidate requires, the candidate should record the assumption made and proceed. A submission that answers every question with complete confidence and raises no queries will be marked down, irrespective of the quality of its conclusions.\n\n**1.4 Length.** Indicative lengths are given for each part and in section 8. Candidates should observe them. Concise reasoning is preferred to extended exposition; additional length confers no advantage.\n\n**1.5 Use of AI tools is expected.** The post involves routine development work in Frappe using Claude. Candidates may use AI tools throughout. For Part 4, the complete session transcript forms part of the submission.\n\n---\n\n## 2. Background material\n\n### 2.1 The programme\n\nDignified Life operates street by street in the poorest settlements of a city. Community organisers visit every household in a defined area, record its members and living conditions, and then assist those households in obtaining the government entitlements for which they are eligible and which they have not claimed — health insurance, old age pension, widow pension, ration cards and disability support.\n\nThe programme has operated in **Chennai** since 2025 and is currently being established in **Delhi**. Further cities are expected over the next two to three years. Chennai is the reference implementation: each new city receives the same system, populated with its own data.\n\nIn addition to household listing and entitlement management, Chennai operates elderly care assessment, a disability rehabilitation track, creches, and walk-in resource centres. New cities take on these components in stages, beginning with listing.\n\n### 2.2 Geography\n\n```\nCity\n └── Implementing organisation (a local NGO partner)\n      └── Intervention unit  (one settlement — 50 in Chennai)\n           └── Street  (approximately 875 in Chennai)\n                └── Household  (approximately 29,900 surveyed)\n                     └── Person  (approximately 95,000 recorded)\n```\n\nEvery household belongs to exactly one street, and every street to one intervention unit. Staff are allotted **geographically**: a community organiser is named against a set of streets, and all work assigned to that organiser follows from the allotment.\n\n### 2.3 Roles\n\n| Role | Responsibility |\n|---|---|\n| **Community organiser (CO)** | Visits households. Works a fixed set of streets. Uses a mobile application in the field and the web system otherwise. |\n| **Area coordinator (AC)** | Supervises 8–12 community organisers, reviews their work, and holds the street-level plan for the area. |\n| **Programme team** | City level. Monitors progress by settlement and scheme and sets priorities. |\n| **MIS anchor** | One person within each city's own team. Administers that city's configuration: fields, dropdown options, staff records, user accounts and reports. Not a developer. |\n| **Product custodian** | **The post under recruitment.** A single central position covering all cities. Responds to requests from every city's MIS anchor, maintains the shared application, and determines what is built once for all cities. |\n| **IT team** | Servers, backups, security, deployment, and any fault at the infrastructure level. |\n\n### 2.4 How field work is directed\n\nWork reaches a community organiser as **cards**. A card represents one action in respect of one household or one person — for example, line-listing a household, collecting an income certificate for a person, or conducting an elderly assessment.\n\nCards are **generated by rule** rather than assigned by a supervisor. Where a household is in scope and has not been line-listed, a line-listing card exists for it; where a case requires a document, a document card exists. These records are not entered by hand: of approximately 57,000 cards in the system, 149 were raised by a person. **The design intent is that a community organiser's daily work is assembled automatically, so that the working day is spent executing work rather than planning it.**\n\nCards are created in the state **Suggested**. No card reaches a community organiser's day until that organiser selects it. At the start of the day, the organiser assembles the day from the available Suggested cards; at the end of the day, the area coordinator reviews it.\n\nA card **closes automatically** when the record from which it derives moves forward. If an organiser updates a household's listing status, the line-listing card for that household closes without further action. Cards also record a **reason that work did not take place** — \"door locked, nobody at home\", \"household refused\", \"deferred to next cycle\" — selected from a dropdown when an organiser defers a card. Every visit attempt is logged even where no contact was made, so that three unsuccessful visits to one household are visible as three visits rather than as no activity.\n\nA nightly scheduled job operates as a safeguard: it identifies work that should have a card and does not, and creates the card.\n\n### 2.5 Entitlement management\n\nEach government scheme is held as **configuration rather than code**. A scheme definition records the documents it requires, its eligibility criteria, the schemes it excludes, and the number of days each step should take. Adding a scheme requires no programming.\n\nFor each person — or household, depending on the scheme — who may be eligible, the system holds a **case**. A case proceeds through the following stages:\n\n```\nIdentified → Document Collection → Ready to Apply → Applied → Approved → Active\n```\n\nwith `Ruled Out` and `Closed` as terminal states. Approximately 41,000 cases exist across the three active schemes.\n\nEach stage carries a target duration in days, and every case is reported in one of three bands:\n\n| Band | Definition |\n|---|---|\n| **ok** | Within the target |\n| **over** | Beyond the target |\n| **long overdue** | Beyond twice the target |\n\nThe targets are: Identified 30 days; Document Collection 30; Ready to Apply 15; Applied 42; Approved 45. A single table of targets serves the dashboards, the case pages and the cards, so that the bands are consistent throughout the system.\n\n### 2.6 Programme scope\n\nNot every surveyed household constitutes programme work. A household is **in scope** where all of the following conditions hold:\n\n- the survey recorded the premises as **occupied**; and\n- the household **consented to proceed**; and\n- its settlement has been **selected** for the programme, in full or in part; and\n- at least one **active** member is recorded.\n\nApproximately 20,600 of the 29,900 surveyed households are in scope, covering approximately 64,000 people. Unoccupied premises, households where no contact was made after three visits, households that declined, and settlements recorded as selected but not for the first phase are all out of scope.\n\nEvery figure reported to the programme team or to the board is intended to be calculated on in-scope households only.\n\n### 2.7 The multi-city rule\n\n**Shared code, city-owned configuration.** Every city runs the same application on its own site. Cities may alter configuration freely. Cities do not edit code and do not run a separate version of the application. Where a city requires something that configuration cannot express, the requirement returns to the shared application as an option available to all cities.\n\nChanges fall into three categories:\n\n| Category | Covers | Authorisation |\n|---|---|---|\n| **Green** | Adding or amending survey questions and fields; amending dropdown options; creating schemes with their documents, statuses and target durations; configuring areas, staff and user accounts; building reports | None required. The city's MIS anchor proceeds directly. |\n| **Amber** | Renaming or deleting anything that already holds data; amending statuses mid-cycle; any change affecting a common core field | A request is raised. The custodian responds within two working days. |\n| **Red** | Renaming underlying tables; amending system method names; editing code; maintaining a city-specific version of the application | Not permitted. |\n\nThe basis for the red category is that the mobile application resolves tables by their **exact name**. Renaming a table causes the application to fail for every community organiser in that city, without an error being recorded anywhere in the system.\n\nBetween **15 and 20 fields** are designated **common core**: identical across all cities, so that figures remain comparable across the programme. These cover the identification of a household and a person, household composition, principal vulnerability markers, and the definitions of the six case stages. All other fields are the city's to determine.\n\nThe rule governing what is built is as follows: **a change requested by one city is held; a change requested by two or more cities is built into the shared application for all cities.**";

export const PART1_INTRO_MD: Markdown = "## 3. Part 1 — Reading the briefing\n\n**Indicative time: 30 minutes. Weight: 10 per cent.**\n\nDelhi goes live on **1 January**. Settlements, streets and staff are being loaded now, and field work starts that week on the same application Chennai runs. Before the date is confirmed, the programme head wants your assessment of whether the system is ready to carry Delhi's first month.\n\nSection 2 is the real briefing a new custodian receives. It was written by people who have run the system for two years, so it is thorough on what they handle every day and silent on what they have never had to explain. Some of those silences matter for Delhi. And in at least one place, the briefing states two things that cannot both be true.\n\n**Find up to five things the briefing does not settle.** For each one, give three things:\n\n**1. What is unsettled.** In one sentence: what does the briefing leave open, or state inconsistently?\n\n**2. Who would answer it.** Name one — community organiser, area coordinator, programme team, city MIS anchor, IT team, or the programme head. If none of them owns the question, say so. That is itself a finding.\n\n**3. The risk to Delhi.** If the answer goes the wrong way, what goes wrong in Delhi's first month? One or two sentences.\n\nWe are not counting findings. Two findings with a clear account of the risk score higher than five with none.";
export const PART2_INTRO_MD: Markdown = "## 4. Part 2 — The request queue\n\n**Indicative time: 90 minutes. Weight: 35 per cent. This is the principal component of the written assessment.**\n\nNine requests received during a first week in post are reproduced below. **The text of each request is reproduced as written by the sender, and the stated priority is the sender's own.**\n\nFor **each** request, complete the following response table:\n\n| Field | Required content |\n|---|---|\n| **Category** | Green, Amber or Red |\n| **Action** | Build; Clarify first; Route to IT; Do not build |\n| **The actual requirement** | One line. What does the sender need, as distinct from what the sender has asked for? |\n| **Proposed implementation** | Three lines maximum. Where the action is not \"Build\", state what you would send in response. |\n| **Consequence of building the request as stated** | One or two lines. If there is no adverse consequence, state that. |\n| **What you would inspect** | What you would examine before responding, and what you would expect to find. |\n\nResponses should be brief. The assessment is concerned with whether the candidate identified the right place to look, not with the length of the answer.";
export const PART3_INTRO_MD: Markdown = "## 5. Part 3 — Design of a follow-up mechanism\n\n**Indicative time: 45 minutes. Weight: 20 per cent.**\n\nThe system is designed to direct work to staff rather than to wait for staff to seek it. Cards are created by rule, pursue their holder, and close automatically. One element of this cycle is not functioning.\n\n**The situation.** Each day a community organiser assembles a day of cards and works through it. At the close of the day, the area coordinator is required to review that day — to confirm what took place, identify what did not, and act accordingly. The review consists of a single confirmation step on the day record.\n\n**The established facts are as follows:**\n\n- Over the last 30 days, **442 days were assembled by community organisers and 74 were reviewed by an area coordinator.**\n- **Two** review mechanisms exist in the system, built at different times. **Neither has recorded any activity in six weeks.**\n- The median card-holding community organiser holds **884 open cards**; the maximum is 3,882. The list presented to the organiser is limited to 400 rows.\n- The instruction from the programme head is: **\"make the ACs review.\"**\n\n**Required.** One page describing the follow-up mechanism, addressing each of the following:\n\n1. The **trigger** — the precise condition, stated with sufficient specificity to be implemented.\n2. **Who** is notified, and through **which channel**.\n3. **Frequency**, and the behaviour on the second, third and tenth occasion on which nothing changes.\n4. What **escalates**, **to whom**, and **at what point**.\n5. What is presented on the **area coordinator's own page**, and what is presented on the **programme head's page**.\n6. **The condition under which the mechanism ceases.** State this explicitly.\n7. What the mechanism must **not** do.\n8. What you would **measure after six weeks** to establish whether it has been effective, and which figure would indicate that the position had deteriorated.\n\n**In addition.** State the circumstances in which you would return to the programme head and advise that this mechanism should not be built, and identify the specific matter you would want established first.";
export const PART4_MD: Markdown = "## 6. Part 4 — Practical exercise\n\n**Indicative time: 90 minutes, conducted with the assessment panel on a practice system. No action taken during this exercise can affect any city's live data. Weight: 20 per cent.**\n\nA Frappe site and access to Claude will be provided. A short orientation to the system will precede the exercise.\n\n**The requirement, in the terms in which the programme would present it:**\n\n> Households come to our resource centres with requests and complaints — a pension that stopped, a ration card not working, a school admission problem. At the moment the centre staff write them in a notebook. We want them in the system: recorded when they come in, given to a CO to follow up, and tracked until they are resolved. The programme team wants to see what is coming in, what is stuck, and who is sitting on things.\n\n**To be built:**\n\n1. A new record type for a household request, with the fields you consider necessary — including the origin of the request, its category, the person to whom it has been assigned, and the manner of its resolution.\n2. A **list view** presenting open requests, oldest first.\n3. A **report** presenting open requests by category and by the staff member holding them, with the duration for which each has been open.\n4. A **workflow** of three states, with a notification issued when a request is assigned.\n\n**To be submitted:**\n\n- The **complete transcript** of the session with Claude, including any part of it that did not succeed. This is the principal document assessed for this part.\n- **Ten lines** stating what was tested and what was found to be wrong in the candidate's own first version.\n\nThis part is not assessed on completeness or presentation. The assessment considers how the candidate decomposed the task, whether the candidate verified what was returned, and whether the result was tested from the perspective of a user other than the candidate.";
export const PART5_INTRO_MD: Markdown = "## 7. Part 5 — Operating the request function\n\n**Indicative time: 30 minutes. Weight: 15 per cent.**";
export const PART5_A_MD: Markdown = "### 7.1 Operating method\n\nWithin two years, as many as fifteen cities may be submitting requests to this post. Describe how you would operate that function, addressing:\n\n- How a request reaches you, and in what form.\n- What must be established before a request is accepted.\n- How a city establishes the current status of its request.\n- What record you maintain, such that a year later any person can determine **why a particular field exists** and who requested it.\n- How fifteen cities are informed of what has changed.\n\nHalf a page. The assessment is concerned with a method the candidate would operate in practice, rather than with a process diagram.";
export const PART5_B_MD: Markdown = "### 7.2 Shared or city-specific\n\nDelhi requests a new field on the household record. The post maintains a single application across fifteen cities.\n\n- On what basis do you determine whether the field enters the shared application for all cities or remains specific to Delhi?\n- Two cities request the same field and require different names for it. How do you proceed?\n- A third city has been collecting data for a year under the previous definition. Does that alter your answer?";
export const PART5_C_MD: Markdown = "### 7.3 Adoption of an existing process\n\nA **configuration change approval workflow** already exists in the Chennai system. It is correctly constructed. Its stages are: *Draft → Circulated to coordinators → Vetted → Anchor approval → Approved → Set in configuration → Rolled out*, with a sign-off table recording those who vetted the change.\n\nIt holds **no records**. No change has ever passed through it.\n\n**State why you consider that to be the case, and what you would do differently.**";
export const CLOSING_MD: Markdown = "## 8. Assessment and weighting\n\n| Part | Component | Weight | Indicative length |\n|---|---|---|---|\n| 1 | Up to five findings, each with its owner and its risk to Delhi | 10% | ½ page |\n| 2 | Nine response tables | 35% | 2–3 pages |\n| 3 | Follow-up mechanism: eight points, and the concluding question | 20% | 1 page |\n| 4 | Practical exercise: Claude transcript and ten-line test note | 20% | Conducted with the panel |\n| 5 | Operating method, the shared-or-specific rule, and process adoption | 15% | 1 page |\n\nAcross all parts, the assessment gives weight to the following in particular: the establishment of facts before a change is made; the identification of the requirement underlying a request; the recognition of consequences elsewhere in the system; and the declaration of assumptions and open questions.\n\n---\n\n## 9. Submission\n\nParts 1, 2, 3 and 5 are to be submitted within **48 hours of receipt** of this exercise. Part 4 is scheduled separately.\n\nFollowing review of the submission, candidates will be asked for a **20-minute discussion**, directed principally at those responses in which the candidate stated that they would inspect the system.";

// ── Part 1 — five findings, three fields each ───────────────────────────────

export const P1_FINDING_COUNT = 5;

/** Field keys for finding `i` (1-based): qN / qNw / qNc. */
export function p1Fields(i: number): PaperField[] {
  return [
    {
      k: `q${i}`,
      label: "1 · What is unsettled",
      hint: "One sentence: what does the briefing leave open, or state inconsistently?",
    },
    {
      k: `q${i}w`,
      label: "2 · Who would answer it",
      kind: "text",
      hint: "Community organiser, area coordinator, programme team, city MIS anchor, IT team, or the programme head. If none of them owns it, say so — that is itself a finding.",
    },
    {
      k: `q${i}c`,
      label: "3 · The risk to Delhi",
      hint: "If the answer goes the wrong way, what goes wrong in Delhi's first month? One or two sentences.",
    },
  ];
}

// ── Part 2 — nine requests ──────────────────────────────────────────────────

export const TICKETS: ReadonlyArray<Ticket> = [
  {
    "id": "T-101",
    "pri": "Urgent",
    "from": "Programme Lead, Chennai",
    "subject": "The visit failure report is wrong — please fix",
    "body": [
      "Hi — the report on why visits don't happen says that 4 out of every 5 cards failed because the door was locked and nobody was home. The AC team has gone through this with the COs and they say it's nonsense, they're being let in most of the time. Either the report is counting wrong or that reason is being picked by mistake. Can you fix the report? Honestly the simplest thing might be to just remove \"door locked\" from the dropdown so people have to pick something real. Need this before the board review on the 14th."
    ]
  },
  {
    "id": "T-102",
    "pri": "Urgent",
    "from": "City Head, Chennai *(copied to the programme board)*",
    "subject": "Staff productivity",
    "body": [
      "I have been looking at the document follow-up numbers. 6,900 cards cancelled against 520 completed. That is a 7% completion rate and it is not acceptable. I want a dashboard showing each CO's completed-versus-cancelled ratio, and a weekly ranking of all COs by that ratio, so that ACs can act on the bottom of the list. Please have it ready for Monday."
    ]
  },
  {
    "id": "T-103",
    "pri": "Urgent",
    "from": "MIS Anchor, Delhi *(newly appointed, three weeks in post)*",
    "subject": "Did we break something over the weekend?",
    "body": [
      "I was going through the Chennai dashboards to learn how they work before we go live here. On Friday the document collection cases were mostly amber. This morning about 3,000 of them are \"long overdue\" — dark red, the whole page. I checked and there was no field activity over the weekend, it was a Sunday. Did something break, or did somebody change the targets? I don't want to report this wrong to my team here. Also, while I have you — what does \"days at this step\" actually count from?"
    ]
  },
  {
    "id": "T-104",
    "pri": "Normal",
    "from": "Area Coordinator, Zone 4, Chennai",
    "subject": "List of households with no documents needed",
    "body": [
      "For the cases where no documents are required, there's nothing for my COs to do except apply, so they shouldn't be sitting in Document Collection. Can you give me a report of all cases where documents required = 0, by street, so I can get the COs to push them straight through? I had a look at the numbers and there seem to be about 19,000 of them, which would clear most of my backlog."
    ]
  },
  {
    "id": "T-105",
    "pri": "Normal",
    "from": "Programme Team, Chennai",
    "subject": "New card type not generating — cache problem?",
    "body": [
      "I set up a new card type for creche attendance follow-up. I filled in the card type record — name in English and Tamil, the module, the weight, and I wrote out the generation rule in the generation rule field (\"one card per enrolled child whose attendance is below 60% in the last 30 days, weekly\") and the completion rule as well. Saved it two days ago and not a single card has appeared. Is there a cache that needs clearing, or does it only run at month end?"
    ]
  },
  {
    "id": "T-106",
    "pri": "Urgent",
    "from": "City Head, Delhi",
    "subject": "\"Street\" should be \"Block\"",
    "body": [
      "In Delhi we don't have streets in our settlements, we have blocks, and our staff will not understand \"street\" — it means something different here. Please rename the street table to Block so that all the forms, reports and dashboards say Block. We have not loaded any data yet so this is the right moment to do it, before we put 900 of them in. Our field work starts on 1 January and I don't want to be changing this later."
    ]
  },
  {
    "id": "T-107",
    "pri": "Normal",
    "from": "IT Team Lead",
    "subject": "Error log is unusable",
    "body": [
      "We cannot monitor this site. The error log has over 8,000 entries in the last 30 days. When we look at them, most are not errors at all — they are messages saying things like \"created 139 cards\" and \"closed 24 days\". We cannot set up any alerting on top of that. Can you stop the system writing to the error log, or at least stop writing these success messages? Separately there is one script that seems to be firing every five minutes around the clock; we have not worked out what it is doing yet."
    ]
  },
  {
    "id": "T-108",
    "pri": "Normal",
    "from": "Raised on the monthly all-cities call, by two MIS anchors",
    "subject": "Same report, two different numbers",
    "body": [
      "Chennai's number for households pending health insurance is 3,339. We copied the report into our own site and ran the same thing and got 11,675 for Chennai's data. Two of us have checked and we both get the bigger number. One of these is wrong and we would like to know which, because we are about to build our own version of this report and we would rather build the right one. Also, is this number defined anywhere we can read?"
    ]
  },
  {
    "id": "T-109",
    "pri": "Normal",
    "from": "Area Coordinator, Zone 2, Chennai",
    "subject": "Small request on the pending list",
    "body": [
      "On the pending households list, could it show when we last spoke to the household? And could the ones we haven't touched in the longest time come at the top? At the moment I scroll through looking for the old ones and I miss some."
    ]
  }
];

/** The response table, per ticket. Answer key is `${ticketId}-${k}`. */
export const TICKET_FIELDS: ReadonlyArray<PaperField> = [
  { k: "lane", label: "Category", kind: "select", opts: ["Green", "Amber", "Red", "Not a change"] },
  { k: "action", label: "Action", kind: "select", opts: ["Build", "Clarify first", "Route to IT", "Do not build"] },
  {
    k: "req",
    label: "The actual requirement",
    hint: "One line. What does the sender need, as distinct from what the sender has asked for?",
  },
  {
    k: "how",
    label: "Proposed implementation",
    hint: "Three lines maximum. Where the action is not “Build”, state what you would send in response.",
  },
  {
    k: "brk",
    label: "Consequence of building the request as stated",
    hint: "One or two lines. If there is no adverse consequence, state that.",
  },
  {
    k: "look",
    label: "What you would inspect",
    hint: "What you would examine before responding, and what you would expect to find.",
  },
];

export function ticketFieldKey(ticketId: string, k: string) {
  return `${ticketId}-${k}`;
}

// ── Part 3 — the eight points and the concluding question ───────────────────

export const PART3_FIELDS: ReadonlyArray<PaperField> = [
  { k: "n1", label: "1 · The trigger", hint: "The precise condition, stated with sufficient specificity to be implemented." },
  { k: "n2", label: "2 · Who is notified, and how", hint: "Through which channel." },
  { k: "n3", label: "3 · Frequency", hint: "And the behaviour on the second, third and tenth occasion on which nothing changes." },
  { k: "n4", label: "4 · What escalates, to whom, and at what point" },
  { k: "n5", label: "5 · What each page presents", hint: "The area coordinator's own page, and the programme head's page." },
  { k: "n6", label: "6 · The condition under which the mechanism ceases", hint: "State this explicitly." },
  { k: "n7", label: "7 · What the mechanism must not do" },
  { k: "n8", label: "8 · What you would measure after six weeks", hint: "And which figure would indicate that the position had deteriorated." },
  {
    k: "n9",
    label: "In addition · when would you advise that this should not be built?",
    hint: "Identify the specific matter you would want established first.",
  },
];

// ── Part 5 — three answers ──────────────────────────────────────────────────

export const PART5_FIELDS: ReadonlyArray<PaperField> = [
  { k: "p5a", label: "5a · Your operating method", tall: true },
  { k: "p5b", label: "5b · Shared or city-specific", tall: true },
  { k: "p5c", label: "5c · Why it holds no records, and what you would do differently", tall: true },
];

// ── Every answer key, in paper order ────────────────────────────────────────

/** Used to size the progress bar and to reject unknown keys on save. */
export const ALL_FIELD_KEYS: ReadonlyArray<string> = (() => {
  const keys: string[] = [];
  for (let i = 1; i <= P1_FINDING_COUNT; i++) for (const f of p1Fields(i)) keys.push(f.k);
  for (const t of TICKETS) for (const f of TICKET_FIELDS) keys.push(ticketFieldKey(t.id, f.k));
  for (const f of PART3_FIELDS) keys.push(f.k);
  for (const f of PART5_FIELDS) keys.push(f.k);
  return keys;
})();

export const FIELD_KEY_SET: ReadonlySet<string> = new Set(ALL_FIELD_KEYS);

/**
 * Not an answer: the candidate's own "I have recorded my findings" click, which
 * reveals Part 2. Stored alongside the answers so the gate stays open across
 * devices and reloads, exactly as the artifact kept it in localStorage. Allowed
 * through save validation; ignored everywhere a score is computed.
 */
export const OPENED_KEY = "__opened";

/** Keys a save is allowed to carry. */
export function isAllowedAnswerKey(k: string): boolean {
  return k === OPENED_KEY || FIELD_KEY_SET.has(k);
}

