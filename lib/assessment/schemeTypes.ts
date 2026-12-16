/**
 * Shape of the Product Custodian marking scheme.
 *
 * TYPES ONLY — no scheme content lives here, and none ever may. The content is
 * authored once in `key/key.json` in the private assessment repo
 * (kotlerster-sudo/urban-mis-hiring) and loaded at runtime by
 * `lib/assessment/scheme.ts`. This repo is public.
 *
 * Every string field may carry inline Markdown: `**bold**`, `*italic*`,
 * `` `code` ``. Render it with `<InlineMd>` (escape first, then the three
 * replacements) — never with dangerouslySetInnerHTML on raw scheme text.
 */

import type { PartId } from "./paperTypes";

export type SchemeBand = {
  label: string;
  /** "8–10", "28–35", or "—" for the reject band. Display only. */
  range: string;
  body: string;
};

export type SchemeGap = {
  id: string;
  title: string;
  body: string;
  /** Marked in the key as the gap carrying the most weight. */
  heaviest?: boolean;
};

/** One labelled paragraph of a ticket's scheme entry (cause / trap / strong /
 *  adequate / weak / best / bonus / also / reject — the set varies per ticket,
 *  which is why they are an ordered list and not fixed keys). */
export type SchemeTicketBlock = {
  field: string;
  label: string;
  text: string;
};

export type SchemeTicket = {
  title: string;
  heading: string;
  blocks: SchemeTicketBlock[];
};

/**
 * One determination the application marks itself, with the reason — which is
 * the part a reviewer actually needs, since the mark is already decided.
 * `id` is the answer key, so it joins to the stored answer and to `marking.auto`.
 */
export type SchemeItem = { id: string; answer: string; why: string };

/**
 * Every content field is optional because WHICH part carries which shape is the
 * paper's business, not this type's. In the December 2026 revision: p1 and p4
 * carry `items`, p2 the gaps, p3 the requests, p5 the single decision. An
 * earlier revision had them in other slots and a later one may move them again,
 * so the review screen renders whatever a part happens to have rather than
 * assuming a part id means a shape.
 */
export type SchemePart = {
  title: string;
  weight: number;
  note?: string;
  /** Fixed-answer determinations, with why each is the answer. */
  items?: SchemeItem[];
  /** How to mark the written line that accompanies a set of determinations. */
  lineNote?: string;
  /** The planted gaps in the briefing. */
  gaps?: SchemeGap[];
  /** Marking adjustments where a finding also appears in a request. */
  leakBullets?: string[];
  ownership?: string;
  /** Expected lane/action per request. */
  expected?: { id: string; category: string; action: string; tests: string }[];
  /** The single-decision part. */
  loadBearing?: string;
  history?: string;
  best?: string;
  /** Retired with the take-home's practical, kept so old notes still render. */
  signals?: { signal: string; means: string }[];
  checks?: string[];
  sections?: { id: string; ref: string; title: string; strong: string; weak: string }[];
  bands: SchemeBand[];
};

export type Scheme = {
  schemaVersion: number;
  revised: string;
  weights: Record<PartId, number>;
  hireBands: { from: number; label: string }[];
  /** Read before marking. Shown at the top of the review screen. */
  preamble: string;
  /** The six automatic rejects, as reviewer checkboxes. Index is the stored value. */
  rejects: string[];
  /** The five positive override signals, as reviewer checkboxes. */
  overrides: string[];
  overrideNote: string;
  parts: Record<PartId, SchemePart>;
  /** Keyed by ticket id ("T-101" …). */
  tickets: Record<string, SchemeTicket>;
};

/** Where the live scheme came from — shown to reviewers so a missing or stale
 *  scheme is visible rather than silently rendering an empty console. */
export type SchemeSource = "db" | "env" | "file";

export type SchemeLoad =
  | { ok: true; scheme: Scheme; source: SchemeSource; revised: string; sourceSha: string | null }
  | { ok: false; reason: string };
