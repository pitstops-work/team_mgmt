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
