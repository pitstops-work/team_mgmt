/**
 * The candidate paper's shape, and the pure functions that derive answer keys
 * from it. No prisma, no `server-only`: this module is imported by the client
 * component that renders the paper, so a candidate's bundle carries these types
 * and these helpers — and nothing else from the assessment.
 *
 * The CONTENT does not live here. It is loaded at runtime by
 * `lib/assessment/paper.ts` from a database row, an environment variable or a
 * private file, exactly as the marking scheme is. Keeping the two behind one
 * mechanism means the paper can be revised without a deploy, which is what a
 * paper still under development needs.
 */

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

/**
 * The five parts are fixed because AssessmentScore stores them as five
 * columns (p1…p5). Their WEIGHTS and TITLES are the paper's to change; a sixth
 * part — the 20-minute discussion, say — is a migration, not a content edit.
 */
export type PartId = "p1" | "p2" | "p3" | "p4" | "p5";
export const PART_IDS: ReadonlyArray<PartId> = ["p1", "p2", "p3", "p4", "p5"];

export type PaperPart = { id: PartId; n: string; title: string; max: number };
export type HireBand = { from: number; label: string };

export type PaperSections = {
  /** Sections 1 and 2. Part 1 is answered against this text. */
  briefing: Markdown;
  p1Intro: Markdown;
  p2Intro: Markdown;
  p3Intro: Markdown;
  /** Part 4 is conducted live with the panel, so it is a briefing, not a form. */
  p4: Markdown;
  p5Intro: Markdown;
  p5a: Markdown;
  p5b: Markdown;
  p5c: Markdown;
  /** Sections 8 and 9: weighting and submission. */
  closing: Markdown;
};

/**
 * What a candidate may see. This is the object handed to the client component
 * that renders the paper, so nothing the panel keeps to itself belongs in it —
 * which is why the weights and the hire bands are in `Marking` instead, and
 * why the candidate page cannot pass them by accident: PaperClient's prop is
 * typed `Paper`.
 */
export type Paper = {
  /** Free text, shown to the panel so they can tell which revision they mark. */
  revised?: string;
  /**
   * The facts table at the head of the paper — the post, how long each
   * component takes, and the submission window. Derived by the build script
   * from the paper's own indicative times and section 9, so it cannot
   * contradict the text beneath it.
   */
  facts: ReadonlyArray<{ k: string; v: string }>;
  sections: PaperSections;
  p1FindingCount: number;
  /** One finding's fields, with `{i}` standing for the finding's number. */
  p1FieldTemplate: ReadonlyArray<PaperField>;
  tickets: ReadonlyArray<Ticket>;
  /** The same response table for every ticket. */
  ticketFields: ReadonlyArray<PaperField>;
  part3Fields: ReadonlyArray<PaperField>;
  part5Fields: ReadonlyArray<PaperField>;
};

/**
 * What the panel marks with: the weight of each part and the hire bands.
 *
 * Section 8 of the paper publishes the weights, so they are not a secret — but
 * the band thresholds are not published anywhere a candidate reads, and this
 * is the only copy of them that the application uses. The marking scheme
 * carries its own `hireBands`; the review screen compares the two and says so
 * if they have drifted, rather than quietly preferring one.
 */
export type Marking = {
  parts: ReadonlyArray<PaperPart>;
  hireBands: ReadonlyArray<HireBand>;
};

export type PaperSource = "db" | "env" | "file";

/** Same discriminated shape as SchemeLoad, so both loaders read alike. */
export type PaperLoad =
  | {
      ok: true;
      paper: Paper;
      marking: Marking;
      source: PaperSource;
      revised: string;
      /** First 12 hex of the sha-256 of the loaded JSON, for telling revisions apart. */
      sourceSha: string | null;
    }
  | { ok: false; reason: string };

/**
 * Not an answer: the candidate's own "I have recorded my findings" click, which
 * reveals Part 2. Stored alongside the answers so the gate stays open across
 * devices and reloads. Allowed through save validation; ignored wherever a
 * score is computed.
 */
export const OPENED_KEY = "__opened";

/** Field keys for finding `i` (1-based), from the template. */
export function p1Fields(paper: Paper, i: number): PaperField[] {
  return paper.p1FieldTemplate.map((f) => ({ ...f, k: f.k.replace(/\{i\}/g, String(i)) }));
}

export function ticketFieldKey(ticketId: string, k: string) {
  return `${ticketId}-${k}`;
}

export function totalMaxOf(marking: Marking): number {
  return marking.parts.reduce((t, p) => t + p.max, 0);
}

export function partOf(marking: Marking, id: PartId): PaperPart | undefined {
  return marking.parts.find((p) => p.id === id);
}

/** Every answer key, in paper order. Sizes the progress bar; rejects unknown keys on save. */
export function allFieldKeys(paper: Paper): string[] {
  const keys: string[] = [];
  for (let i = 1; i <= paper.p1FindingCount; i++) for (const f of p1Fields(paper, i)) keys.push(f.k);
  for (const t of paper.tickets) for (const f of paper.ticketFields) keys.push(ticketFieldKey(t.id, f.k));
  for (const f of paper.part3Fields) keys.push(f.k);
  for (const f of paper.part5Fields) keys.push(f.k);
  return keys;
}

export function fieldKeySet(paper: Paper): ReadonlySet<string> {
  return new Set(allFieldKeys(paper));
}

/**
 * Keys a save is allowed to carry.
 *
 * Takes the key set rather than the paper so a save path cannot accidentally
 * widen what it accepts: the caller has to have loaded a paper to build one.
 * An answer whose field was REMOVED from a later revision stops being allowed
 * through — it stays in the stored JSON, and the console simply no longer
 * shows it, which is the right behaviour for a paper under revision.
 */
export function isAllowedAnswerKey(allowed: ReadonlySet<string>, k: string): boolean {
  return k === OPENED_KEY || allowed.has(k);
}

// ── Validation ──────────────────────────────────────────────────────────────

const SECTION_KEYS = [
  "briefing",
  "p1Intro",
  "p2Intro",
  "p3Intro",
  "p4",
  "p5Intro",
  "p5a",
  "p5b",
  "p5c",
  "closing",
] as const;

function fieldsOk(v: unknown): boolean {
  return (
    Array.isArray(v) &&
    v.length > 0 &&
    v.every((f) => f && typeof f === "object" && typeof (f as { k?: unknown }).k === "string" && typeof (f as { label?: unknown }).label === "string")
  );
}

/**
 * Structural check, returning WHY it failed. A half-loaded paper is worse than
 * none: a candidate would sit an exam with a part missing and no way to know.
 *
 * Lives here, not in the loader, so `scripts/load-custodian-paper.ts` can
 * refuse a bad file using the very same rules the loader applies — no second
 * opinion about what counts as a valid paper.
 */
export function validatePaper(value: unknown): { paper: Paper; marking: Marking } | { bad: string } {
  if (!value || typeof value !== "object") return { bad: "not an object" };
  const p = value as Record<string, unknown>;

  const m = p.marking as Record<string, unknown> | undefined;
  if (!m || typeof m !== "object") return { bad: "no marking block" };

  if (!Array.isArray(m.parts) || m.parts.length === 0) return { bad: "no marking.parts" };
  const ids: string[] = [];
  for (const part of m.parts) {
    if (!part || typeof part !== "object") return { bad: "a part is not an object" };
    const q = part as Record<string, unknown>;
    if (typeof q.id !== "string" || !(PART_IDS as ReadonlyArray<string>).includes(q.id)) {
      return { bad: `part id ${JSON.stringify(q.id)} is not one of ${PART_IDS.join(", ")}` };
    }
    if (ids.includes(q.id)) return { bad: `part ${q.id} appears twice` };
    ids.push(q.id);
    if (typeof q.max !== "number" || !Number.isFinite(q.max) || q.max < 0) return { bad: `part ${q.id} has no numeric max` };
    if (typeof q.n !== "string" || typeof q.title !== "string") return { bad: `part ${q.id} has no name or title` };
  }

  if (!Array.isArray(m.hireBands) || m.hireBands.length === 0) return { bad: "no marking.hireBands" };
  let prev = Infinity;
  for (const b of m.hireBands) {
    const q = b as Record<string, unknown>;
    if (typeof q?.from !== "number" || typeof q?.label !== "string") return { bad: "a hire band has no numeric from and label" };
    // bandOf walks these top-down and takes the first hit, so order is load-bearing.
    if (q.from > prev) return { bad: "marking.hireBands must run from the highest threshold to the lowest" };
    prev = q.from;
  }

  const sections = p.sections as Record<string, unknown> | undefined;
  if (!sections || typeof sections !== "object") return { bad: "no sections" };
  for (const k of SECTION_KEYS) {
    if (typeof sections[k] !== "string" || !(sections[k] as string).trim()) return { bad: `section ${k} is empty` };
  }

  if (
    !Array.isArray(p.facts) ||
    p.facts.length === 0 ||
    !p.facts.every((f) => f && typeof (f as { k?: unknown }).k === "string" && typeof (f as { v?: unknown }).v === "string")
  ) {
    return { bad: "facts is empty or malformed" };
  }

  if (typeof p.p1FindingCount !== "number" || p.p1FindingCount < 1) return { bad: "p1FindingCount must be at least 1" };
  if (!fieldsOk(p.p1FieldTemplate)) return { bad: "p1FieldTemplate is empty or malformed" };
  for (const f of p.p1FieldTemplate as Array<{ k: string }>) {
    // Without {i} every finding would write to the same answer key.
    if (!f.k.includes("{i}")) return { bad: `p1FieldTemplate key ${f.k} has no {i}` };
  }

  if (!Array.isArray(p.tickets) || p.tickets.length === 0) return { bad: "no tickets" };
  const seen: string[] = [];
  for (const t of p.tickets) {
    const q = t as Record<string, unknown>;
    if (typeof q?.id !== "string" || !q.id) return { bad: "a ticket has no id" };
    if (seen.includes(q.id)) return { bad: `ticket ${q.id} appears twice` };
    seen.push(q.id);
    for (const s of ["pri", "from", "subject"] as const) {
      if (typeof q[s] !== "string") return { bad: `ticket ${q.id} has no ${s}` };
    }
    if (!Array.isArray(q.body) || q.body.length === 0 || !q.body.every((x) => typeof x === "string")) {
      return { bad: `ticket ${q.id} has no body paragraphs` };
    }
  }

  if (!fieldsOk(p.ticketFields)) return { bad: "ticketFields is empty or malformed" };
  if (!fieldsOk(p.part3Fields)) return { bad: "part3Fields is empty or malformed" };
  if (!fieldsOk(p.part5Fields)) return { bad: "part5Fields is empty or malformed" };

  // ── Projection, not a cast ─────────────────────────────────────────────
  //
  // `p as unknown as Paper` would narrow the TYPE and keep the VALUE, so the
  // whole parsed row — `marking` included — would travel to whatever renders
  // the paper. It did, the first time this was written: the hire bands turned
  // up in a candidate's page payload. So the Paper handed out is BUILT here,
  // field by field, and anything not named below cannot leave this function.
  const field = (f: PaperField): PaperField => {
    const out: PaperField = { k: f.k, label: f.label };
    if (typeof f.hint === "string") out.hint = f.hint;
    if (f.kind === "text" || f.kind === "textarea" || f.kind === "select") out.kind = f.kind;
    if (Array.isArray(f.opts)) out.opts = f.opts.map(String);
    if (f.tall) out.tall = true;
    return out;
  };
  const fields = (v: unknown) => (v as PaperField[]).map(field);

  const sectionsIn = sections as Record<string, string>;
  const paper: Paper = {
    ...(typeof p.revised === "string" ? { revised: p.revised } : {}),
    facts: (p.facts as Array<{ k: string; v: string }>).map((f) => ({ k: f.k, v: f.v })),
    sections: Object.fromEntries(SECTION_KEYS.map((k) => [k, sectionsIn[k]])) as unknown as PaperSections,
    p1FindingCount: p.p1FindingCount as number,
    p1FieldTemplate: fields(p.p1FieldTemplate),
    tickets: (p.tickets as Ticket[]).map((t) => ({
      id: t.id,
      pri: t.pri,
      from: t.from,
      subject: t.subject,
      body: t.body.map(String),
    })),
    ticketFields: fields(p.ticketFields),
    part3Fields: fields(p.part3Fields),
    part5Fields: fields(p.part5Fields),
  };

  const marking: Marking = {
    parts: (m.parts as PaperPart[]).map((x) => ({ id: x.id, n: x.n, title: x.title, max: x.max })),
    hireBands: (m.hireBands as HireBand[]).map((b) => ({ from: b.from, label: b.label })),
  };

  // Two fields sharing an answer key would silently share one box, and the
  // second would overwrite the first on save. Cheaper to catch here than in a
  // candidate's submission.
  const keys = allFieldKeys(paper);
  const dupe = keys.find((k, i) => keys.indexOf(k) !== i);
  if (dupe) return { bad: `two fields share the answer key ${dupe}` };

  return { paper, marking };
}
