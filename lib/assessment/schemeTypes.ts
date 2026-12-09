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

import type { PartId } from "./custodianPaper";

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

export type SchemePart = {
  title: string;
  weight: number;
  note?: string;
  /** p1 */
  gaps?: SchemeGap[];
  /** p1 — marking adjustments where a Part 1 finding also appears in a ticket. */
  leakBullets?: string[];
  ownership?: string;
  /** p2 — expected lane/action per ticket. */
  expected?: { id: string; category: string; action: string; tests: string }[];
  /** p3 */
  loadBearing?: string;
  history?: string;
  best?: string;
  /** p4 */
  signals?: { signal: string; means: string }[];
  checks?: string[];
  /** p5 */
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
