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
 *
 * A part's shape is DATA, not code. Each part carries its own intro and a list
 * of blocks, so a revision that replaces an eight-point design question with
 * three boxes, or a nine-request queue with five, is a row edit. The earlier
 * version named each part's shape in the type (`p1FindingCount`, `part3Fields`)
 * and so needed a deploy to change the paper's structure — which defeated the
 * point of loading it at runtime.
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

/** One proposition the candidate rules on, from the same list of options. */
export type Statement = { k: string; text: Markdown };

/**
 * The four shapes a part's answer area can take. A revision may reorder them,
 * drop one, or give a part several; nothing here is tied to a part id.
 */
export type PaperBlock =
  /** Rule on each proposition, all from one set of options. Parts 1 and 4. */
  | { kind: "statements"; statements: ReadonlyArray<Statement>; opts: ReadonlyArray<string> }
  /** The same boxes `count` times — findings 1…n. `{i}` in each key. */
  | { kind: "repeat"; count: number; itemLabel: string; template: ReadonlyArray<PaperField> }
  /** A request, then the response table, for each of several requests. */
  | { kind: "tickets"; tickets: ReadonlyArray<Ticket>; fields: ReadonlyArray<PaperField> }
  /** A plain table of boxes. */
  | { kind: "fields"; fields: ReadonlyArray<PaperField> };

/** Held back until the candidate confirms the part before it. */
export type PaperGate = { heading: string; body: string; button: string };

export type PaperPart = {
  id: PartId;
  /** "Part 3". */
  n: string;
  title: string;
  intro: Markdown;
  blocks: ReadonlyArray<PaperBlock>;
  gate?: PaperGate;
};

/**
 * The five slots are fixed because AssessmentScore stores them as five columns
 * (p1…p5). WHICH parts occupy them, their weights, titles and shapes are the
 * paper's to change; a sixth part is a migration, not a content edit.
 */
export type PartId = "p1" | "p2" | "p3" | "p4" | "p5";
export const PART_IDS: ReadonlyArray<PartId> = ["p1", "p2", "p3", "p4", "p5"];

export type MarkingPart = { id: PartId; n: string; title: string; max: number };
export type HireBand = { from: number; label: string };

/** An answer the application marks itself. Panel-only: these are answers. */
export type AutoKey = { k: string; accept: ReadonlyArray<string>; marks: number };

/**
 * What a candidate may see. This is the object handed to the client component
 * that renders the paper, so nothing the panel keeps to itself belongs in it —
 * which is why the weights, the hire bands and the objective answers are in
 * `Marking` instead, and why the candidate page cannot pass them by accident:
 * PaperClient's prop is typed `Paper`.
 */
export type Paper = {
  /** Free text, shown to the panel so they can tell which revision they mark. */
  revised?: string;
  /** How long the sitting runs. Published in the paper; enforced server-side. */
  windowMinutes: number;
  /**
   * The facts table at the head of the paper. Derived by the build script from
   * the paper's own indicative times and its section 9, so it cannot contradict
   * the text beneath it.
   */
  facts: ReadonlyArray<{ k: string; v: string }>;
  /** Sections 1 and 2 — the pre-reading, kept on screen for reference. */
  briefing: Markdown;
  parts: ReadonlyArray<PaperPart>;
  /** Sections 8 and 9: weighting and conduct. */
  closing: Markdown;
};

/**
 * What the panel marks with: the weight of each part, the hire bands, and the
 * answers to everything the application marks itself.
 *
 * Section 8 of the paper publishes the weights, so they are not a secret — but
 * the band thresholds are not published anywhere a candidate reads, and `auto`
 * is literally the answer key to two of the five parts. The marking scheme
 * carries its own `hireBands`; the review screen compares the two and says so
 * if they have drifted, rather than quietly preferring one.
 */
export type Marking = {
  parts: ReadonlyArray<MarkingPart>;
  hireBands: ReadonlyArray<HireBand>;
  auto: ReadonlyArray<AutoKey>;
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
 * reveals the gated part. Stored alongside the answers so the gate stays open
 * across reloads. Allowed through save validation; ignored wherever a score is
 * computed.
 */
export const OPENED_KEY = "__opened";

export function ticketFieldKey(ticketId: string, k: string) {
  return `${ticketId}-${k}`;
}

/** The boxes of repeat item `i` (1-based), with `{i}` resolved. */
export function repeatFields(block: Extract<PaperBlock, { kind: "repeat" }>, i: number): PaperField[] {
  return block.template.map((f) => ({ ...f, k: f.k.replace(/\{i\}/g, String(i)) }));
}

export function totalMaxOf(marking: Marking): number {
  return marking.parts.reduce((t, p) => t + p.max, 0);
}

export function partOf(marking: Marking, id: PartId): MarkingPart | undefined {
  return marking.parts.find((p) => p.id === id);
}

/** Every answer key a block generates, in the order the candidate meets them. */
export function blockFieldKeys(b: PaperBlock): string[] {
  switch (b.kind) {
    case "statements":
      return b.statements.map((s) => s.k);
    case "fields":
      return b.fields.map((f) => f.k);
    case "repeat":
      return Array.from({ length: b.count }, (_, i) => repeatFields(b, i + 1).map((f) => f.k)).flat();
    case "tickets":
      return b.tickets.flatMap((t) => b.fields.map((f) => ticketFieldKey(t.id, f.k)));
  }
}

export function partById(paper: Paper, id: PartId): PaperPart | undefined {
  return paper.parts.find((p) => p.id === id);
}

/**
 * The requests in a part, if it has any.
 *
 * The review screen pairs each request with its own scheme entry, which no
 * other block needs — so it asks the part whether it HAS requests rather than
 * testing a part id. The requests were Part 2 in the take-home and are Part 3
 * now; a screen that hard-codes either is wrong the next time the paper moves.
 */
export function ticketsBlockOf(
  part: PaperPart | undefined,
): Extract<PaperBlock, { kind: "tickets" }> | undefined {
  return part?.blocks.find((b): b is Extract<PaperBlock, { kind: "tickets" }> => b.kind === "tickets");
}

export function partFieldKeys(part: PaperPart): string[] {
  return part.blocks.flatMap(blockFieldKeys);
}

/** Every answer key, in paper order. Sizes the progress bar; rejects unknown keys on save. */
export function allFieldKeys(paper: Paper): string[] {
  return paper.parts.flatMap(partFieldKeys);
}

export function fieldKeySet(paper: Paper): ReadonlySet<string> {
  return new Set(allFieldKeys(paper));
}

/** Answer key → the part it belongs to, for attributing automatic marks. */
export function keyToPart(paper: Paper): Map<string, PartId> {
  const m = new Map<string, PartId>();
  for (const part of paper.parts) for (const k of partFieldKeys(part)) m.set(k, part.id);
  return m;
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

function str(v: unknown): v is string {
  return typeof v === "string";
}

function fieldsOk(v: unknown): boolean {
  return (
    Array.isArray(v) &&
    v.length > 0 &&
    v.every((f) => f && typeof f === "object" && str((f as PaperField).k) && str((f as PaperField).label))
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
    if (!str(q.id) || !(PART_IDS as ReadonlyArray<string>).includes(q.id)) {
      return { bad: `part id ${JSON.stringify(q.id)} is not one of ${PART_IDS.join(", ")}` };
    }
    if (ids.includes(q.id)) return { bad: `part ${q.id} appears twice` };
    ids.push(q.id);
    if (typeof q.max !== "number" || !Number.isFinite(q.max) || q.max < 0) return { bad: `part ${q.id} has no numeric max` };
    if (!str(q.n) || !str(q.title)) return { bad: `part ${q.id} has no name or title` };
  }

  if (!Array.isArray(m.hireBands) || m.hireBands.length === 0) return { bad: "no marking.hireBands" };
  let prev = Infinity;
  for (const b of m.hireBands) {
    const q = b as Record<string, unknown>;
    if (typeof q?.from !== "number" || !str(q?.label)) return { bad: "a hire band has no numeric from and label" };
    // bandOf walks these top-down and takes the first hit, so order is load-bearing.
    if (q.from > prev) return { bad: "marking.hireBands must run from the highest threshold to the lowest" };
    prev = q.from;
  }

  if (!str(p.briefing) || !p.briefing.trim()) return { bad: "briefing is empty" };
  if (!str(p.closing) || !p.closing.trim()) return { bad: "closing is empty" };

  if (typeof p.windowMinutes !== "number" || !Number.isFinite(p.windowMinutes) || p.windowMinutes <= 0) {
    return { bad: "windowMinutes must be a positive number of minutes" };
  }

  if (
    !Array.isArray(p.facts) ||
    p.facts.length === 0 ||
    !p.facts.every((f) => f && str((f as { k?: unknown }).k) && str((f as { v?: unknown }).v))
  ) {
    return { bad: "facts is empty or malformed" };
  }

  if (!Array.isArray(p.parts) || p.parts.length === 0) return { bad: "no parts" };
  const seenParts: string[] = [];
  for (const raw of p.parts) {
    if (!raw || typeof raw !== "object") return { bad: "a paper part is not an object" };
    const q = raw as Record<string, unknown>;
    if (!str(q.id) || !(PART_IDS as ReadonlyArray<string>).includes(q.id)) {
      return { bad: `paper part id ${JSON.stringify(q.id)} is not one of ${PART_IDS.join(", ")}` };
    }
    if (seenParts.includes(q.id)) return { bad: `paper part ${q.id} appears twice` };
    seenParts.push(q.id);
    if (!str(q.n) || !str(q.title)) return { bad: `paper part ${q.id} has no name or title` };
    if (!str(q.intro) || !q.intro.trim()) return { bad: `paper part ${q.id} has an empty intro` };
    if (!Array.isArray(q.blocks) || q.blocks.length === 0) return { bad: `paper part ${q.id} has no blocks` };
    for (const rawB of q.blocks) {
      const b = rawB as Record<string, unknown>;
      switch (b?.kind) {
        case "statements": {
          if (!Array.isArray(b.statements) || b.statements.length === 0) return { bad: `${q.id}: a statements block is empty` };
          if (!b.statements.every((s) => s && str((s as Statement).k) && str((s as Statement).text))) {
            return { bad: `${q.id}: a statement has no key or text` };
          }
          if (!Array.isArray(b.opts) || b.opts.length < 2 || !b.opts.every(str)) {
            return { bad: `${q.id}: a statements block needs at least two options` };
          }
          break;
        }
        case "repeat": {
          if (typeof b.count !== "number" || b.count < 1) return { bad: `${q.id}: a repeat block has no count` };
          if (!fieldsOk(b.template)) return { bad: `${q.id}: a repeat block has no template` };
          for (const f of b.template as PaperField[]) {
            // Without {i} every item would write to the same answer key.
            if (!f.k.includes("{i}")) return { bad: `${q.id}: repeat key ${f.k} has no {i}` };
          }
          if (!str(b.itemLabel)) return { bad: `${q.id}: a repeat block has no itemLabel` };
          break;
        }
        case "tickets": {
          if (!Array.isArray(b.tickets) || b.tickets.length === 0) return { bad: `${q.id}: no tickets` };
          const seen: string[] = [];
          for (const t of b.tickets) {
            const z = t as Record<string, unknown>;
            if (!str(z?.id) || !z.id) return { bad: `${q.id}: a ticket has no id` };
            if (seen.includes(z.id)) return { bad: `ticket ${z.id} appears twice` };
            seen.push(z.id);
            for (const s of ["pri", "from", "subject"] as const) {
              if (!str(z[s])) return { bad: `ticket ${z.id} has no ${s}` };
            }
            if (!Array.isArray(z.body) || z.body.length === 0 || !z.body.every(str)) {
              return { bad: `ticket ${z.id} has no body paragraphs` };
            }
          }
          if (!fieldsOk(b.fields)) return { bad: `${q.id}: a tickets block has no response fields` };
          break;
        }
        case "fields": {
          if (!fieldsOk(b.fields)) return { bad: `${q.id}: a fields block is empty or malformed` };
          break;
        }
        default:
          return { bad: `${q.id}: block kind ${JSON.stringify(b?.kind)} is not one of statements, repeat, tickets, fields` };
      }
    }
    if (q.gate !== undefined) {
      const g = q.gate as Record<string, unknown>;
      if (!g || !str(g.heading) || !str(g.body) || !str(g.button)) {
        return { bad: `paper part ${q.id} has a malformed gate` };
      }
    }
  }

  // ── Projection, not a cast ─────────────────────────────────────────────
  //
  // `p as unknown as Paper` would narrow the TYPE and keep the VALUE, so the
  // whole parsed row — `marking` included — would travel to whatever renders
  // the paper. It did, the first time this was written: the hire bands turned
  // up in a candidate's page payload, and `marking.auto` would now take the
  // answer key with them. So the Paper handed out is BUILT here, field by
  // field, and anything not named below cannot leave this function.
  const field = (f: PaperField): PaperField => {
    const out: PaperField = { k: f.k, label: f.label };
    if (str(f.hint)) out.hint = f.hint;
    if (f.kind === "text" || f.kind === "textarea" || f.kind === "select") out.kind = f.kind;
    if (Array.isArray(f.opts)) out.opts = f.opts.map(String);
    if (f.tall) out.tall = true;
    return out;
  };
  const fields = (v: unknown) => (v as PaperField[]).map(field);

  const block = (b: PaperBlock): PaperBlock => {
    switch (b.kind) {
      case "statements":
        return {
          kind: "statements",
          statements: b.statements.map((s) => ({ k: s.k, text: s.text })),
          opts: b.opts.map(String),
        };
      case "repeat":
        return { kind: "repeat", count: b.count, itemLabel: b.itemLabel, template: fields(b.template) };
      case "tickets":
        return {
          kind: "tickets",
          tickets: b.tickets.map((t) => ({
            id: t.id,
            pri: t.pri,
            from: t.from,
            subject: t.subject,
            body: t.body.map(String),
          })),
          fields: fields(b.fields),
        };
      case "fields":
        return { kind: "fields", fields: fields(b.fields) };
    }
  };

  const paper: Paper = {
    ...(str(p.revised) ? { revised: p.revised } : {}),
    windowMinutes: p.windowMinutes as number,
    facts: (p.facts as Array<{ k: string; v: string }>).map((f) => ({ k: f.k, v: f.v })),
    briefing: p.briefing as string,
    parts: (p.parts as PaperPart[]).map((part) => ({
      id: part.id,
      n: part.n,
      title: part.title,
      intro: part.intro,
      blocks: part.blocks.map(block),
      ...(part.gate
        ? { gate: { heading: part.gate.heading, body: part.gate.body, button: part.gate.button } }
        : {}),
    })),
    closing: p.closing as string,
  };

  // Two fields sharing an answer key would silently share one box, and the
  // second would overwrite the first on save. Cheaper to catch here than in a
  // candidate's submission.
  const keys = allFieldKeys(paper);
  const dupe = keys.find((k, i) => keys.indexOf(k) !== i);
  if (dupe) return { bad: `two fields share the answer key ${dupe}` };

  // ── The objective answers ──────────────────────────────────────────────
  if (!Array.isArray(m.auto) || m.auto.length === 0) return { bad: "no marking.auto" };
  const known = new Set(keys);
  const auto: AutoKey[] = [];
  for (const raw of m.auto) {
    const a = raw as Record<string, unknown>;
    if (!str(a?.k)) return { bad: "an auto entry has no key" };
    if (!Array.isArray(a.accept) || a.accept.length === 0 || !a.accept.every(str)) {
      return { bad: `auto ${a.k} has no list of accepted answers` };
    }
    if (typeof a.marks !== "number" || !Number.isFinite(a.marks) || a.marks <= 0) {
      return { bad: `auto ${a.k} has no positive marks` };
    }
    // An auto key with no box can never be answered, so it would mark every
    // candidate zero for it and nothing would say why.
    if (!known.has(a.k)) return { bad: `auto ${a.k} is not a box this paper has` };
    auto.push({ k: a.k, accept: a.accept.map(String), marks: a.marks });
  }

  const marking: Marking = {
    parts: (m.parts as MarkingPart[]).map((x) => ({ id: x.id, n: x.n, title: x.title, max: x.max })),
    hireBands: (m.hireBands as HireBand[]).map((b) => ({ from: b.from, label: b.label })),
    auto,
  };

  return { paper, marking };
}
