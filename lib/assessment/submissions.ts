/**
 * Shared helpers for reading and writing assessment submissions and scores.
 *
 * Prisma-free on purpose — `PaperClient` and `ReviewClient` both import the
 * scoring helpers, and per [[client_server_boundary_prisma]] a value imported
 * from a prisma-importing module into a `"use client"` file passes `tsc` and
 * then fails `next build` on `Can't resolve 'dns'`.
 *
 * Nothing here is content: no paper, no weights, no bands, no scheme. The
 * functions that need any of those take them as an argument, and a caller can
 * only get them by loading the paper or the scheme server-side.
 */

import { PART_IDS, isAllowedAnswerKey, type HireBand, type Marking, type PartId } from "./paperTypes";

export const ASSESSMENT_KEY = "custodian";

/**
 * One string per field, unknown keys dropped, each value length-capped.
 *
 * `allowed` comes from the loaded paper, so a save can only write fields the
 * paper currently defines — and widening that set means revising the paper,
 * not editing a route.
 */
export function sanitiseAnswers(
  raw: Record<string, unknown>,
  allowed: ReadonlySet<string>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (!isAllowedAnswerKey(allowed, k)) continue;
    if (typeof v !== "string") continue;
    out[k] = v.slice(0, 20_000);
  }
  return out;
}

export function readAnswers(json: unknown): Record<string, string> {
  if (!json || typeof json !== "object") return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(json as Record<string, unknown>)) {
    if (typeof v === "string") out[k] = v;
  }
  return out;
}

// ── Scores ──────────────────────────────────────────────────────────────────

export type ScoreShape = {
  p1: number | null;
  p2: number | null;
  p3: number | null;
  p4: number | null;
  p5: number | null;
  rejects: number[];
  overrides: number[];
  notes: Record<string, string>;
};

export const EMPTY_SCORE: ScoreShape = {
  p1: null,
  p2: null,
  p3: null,
  p4: null,
  p5: null,
  rejects: [],
  overrides: [],
  notes: {},
};

/** Null when no part has been marked — distinct from a genuine total of 0. */
export function totalOf(sc: ScoreShape | null | undefined): number | null {
  if (!sc) return null;
  let total = 0;
  let any = false;
  // The five score columns, not the paper's parts: a total must come out the
  // same whatever the current weights are.
  for (const id of PART_IDS) {
    const v = sc[id];
    if (typeof v === "number") {
      total += v;
      any = true;
    }
  }
  return any ? total : null;
}

export type Band = { label: string; tone: "hire" | "mid" | "no" | "reject" | "none" };

/**
 * An automatic reject overrides the total — that is the point of the six
 * rejects, and the review screen says so rather than quietly adding up to a
 * hire band.
 */
export function bandOf(sc: ScoreShape | null | undefined, bands: ReadonlyArray<HireBand>): Band {
  if (sc?.rejects?.length) return { label: "Automatic reject", tone: "reject" };
  const t = totalOf(sc);
  if (t === null) return { label: "Not scored", tone: "none" };
  if (!bands.length) return { label: "No bands loaded", tone: "none" };
  // Index, not a second copy of the thresholds: the loader has already checked
  // that the bands run from the highest threshold to the lowest, so position 0
  // is the top band and the last is the bottom one.
  const i = bands.findIndex((b) => t >= b.from);
  const hit = i >= 0 ? bands[i] : bands[bands.length - 1];
  const tone: Band["tone"] = i === 0 ? "hire" : i === bands.length - 1 ? "no" : "mid";
  return { label: hit.label, tone };
}

export function clampPartScore(marking: Marking, id: PartId, v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : parseInt(String(v), 10);
  if (!Number.isFinite(n)) return null;
  const max = marking.parts.find((p) => p.id === id)?.max ?? 0;
  return Math.max(0, Math.min(max, Math.round(n)));
}

// ── Automatic marking ───────────────────────────────────────────────────────

export type AutoItem = {
  k: string;
  /** Which of the five score columns this box belongs to, from the paper. */
  part: PartId | null;
  /** What the candidate chose. Empty string where they chose nothing. */
  got: string;
  accept: ReadonlyArray<string>;
  ok: boolean;
  marks: number;
};

export type AutoPart = { got: number; max: number; right: number; of: number };

export type AutoMark = {
  items: AutoItem[];
  /** Only the parts that have at least one automatic box. */
  byPart: Partial<Record<PartId, AutoPart>>;
  got: number;
  max: number;
  /** Boxes left blank — distinct from boxes answered wrongly. */
  blank: number;
};

/**
 * Mark everything the paper can mark without a human: the determinations in the
 * two fixed-answer parts, and the two dropdowns on each request.
 *
 * Why this exists at all: the interview happens the same day, directly after the
 * sitting, so a result that waits on a reviewer is a result that arrives too
 * late to be used. This runs on read — nothing is stored — so it always reflects
 * the key currently loaded rather than a number frozen at submission.
 *
 * Matching is exact after trimming. The stored values come from a `<select>`
 * built from the paper's own option strings, so anything else would be a stored
 * value the paper never offered; `validatePaper` has already refused an
 * `accept` naming a box that does not exist, and build-paper.py refuses one
 * naming an option the box does not offer.
 */
export function autoMark(
  paper: { parts: ReadonlyArray<{ id: PartId; blocks: ReadonlyArray<unknown> }> },
  marking: Marking,
  answers: Record<string, string>,
  keyPart: Map<string, PartId>,
): AutoMark {
  const items: AutoItem[] = [];
  const byPart: Partial<Record<PartId, AutoPart>> = {};
  let got = 0;
  let max = 0;
  let blank = 0;

  for (const a of marking.auto) {
    const raw = (answers[a.k] ?? "").trim();
    const ok = raw !== "" && a.accept.some((x) => x.trim() === raw);
    const part = keyPart.get(a.k) ?? null;
    if (raw === "") blank++;
    got += ok ? a.marks : 0;
    max += a.marks;
    items.push({ k: a.k, part, got: raw, accept: a.accept, ok, marks: a.marks });
    if (part) {
      const bucket = (byPart[part] ??= { got: 0, max: 0, right: 0, of: 0 });
      bucket.got += ok ? a.marks : 0;
      bucket.max += a.marks;
      bucket.right += ok ? 1 : 0;
      bucket.of += 1;
    }
  }

  return { items, byPart, got, max, blank };
}

// ── The window ──────────────────────────────────────────────────────────────

/**
 * When a sitting closes, and whether it has.
 *
 * The countdown in the candidate's browser is a courtesy; THIS is the rule. A
 * save or a submit arriving after the deadline is refused by the route, so a
 * candidate who pauses the clock, reloads, or leaves the tab open overnight
 * gains nothing. `startedAt` is set once, by the candidate pressing Start with
 * the invigilator beside them, and never moves.
 */
export function windowEndsAt(startedAt: Date | string | null, windowMinutes: number): Date | null {
  if (!startedAt) return null;
  const t = startedAt instanceof Date ? startedAt : new Date(startedAt);
  if (Number.isNaN(t.getTime())) return null;
  return new Date(t.getTime() + windowMinutes * 60_000);
}

export function windowClosed(
  startedAt: Date | string | null,
  windowMinutes: number,
  now: Date = new Date(),
): boolean {
  const end = windowEndsAt(startedAt, windowMinutes);
  return end !== null && now.getTime() >= end.getTime();
}

/**
 * What the panel should treat the paper as.
 *
 * A candidate whose hour ran out without pressing Submit has still sat the
 * paper, and their answers are all saved; treating that as a draft would hide
 * it from the review list on the one day it is needed. So the window closing
 * submits it, whatever the stored status says.
 */
export function effectiveStatus(
  status: string,
  startedAt: Date | string | null,
  windowMinutes: number,
  now: Date = new Date(),
): "draft" | "submitted" {
  if (status === "submitted") return "submitted";
  return windowClosed(startedAt, windowMinutes, now) ? "submitted" : "draft";
}
