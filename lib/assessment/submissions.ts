/**
 * Shared helpers for reading and writing assessment submissions and scores.
 *
 * Prisma-free on purpose — `PaperClient` and `ReviewClient` both import the
 * scoring helpers, and per [[client_server_boundary_prisma]] a value imported
 * from a prisma-importing module into a `"use client"` file passes `tsc` and
 * then fails `next build` on `Can't resolve 'dns'`.
 *
 * No marking-scheme content here either: band LABELS and thresholds are
 * candidate-blind (they are printed in the paper's own weighting table), while
 * the band BODIES — what a strong answer contains — live only in the scheme.
 */

import { PARTS, TOTAL_MAX, isAllowedAnswerKey, type PartId } from "./custodianPaper";

/**
 * The hire bands, mirroring `hireBands` in the marking scheme.
 *
 * They live HERE rather than in custodianPaper.ts because the candidate paper
 * imports that module and would ship the thresholds in its bundle. Nothing
 * imports this file from the candidate page — the reviewer screens and the
 * dashboard do. Mild as "75 is a hire" is, it is the scheme's figure, and the
 * claim worth being able to make is that NOTHING scheme-derived reaches a
 * candidate.
 */
export const HIRE_BANDS: ReadonlyArray<{ from: number; label: string }> = [
  { from: 75, label: "Hire" },
  { from: 60, label: "Interview further" },
  { from: 0, label: "No" },
];

export const ASSESSMENT_KEY = "custodian";

/** One string per field, unknown keys dropped, each value length-capped. */
export function sanitiseAnswers(raw: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (!isAllowedAnswerKey(k)) continue;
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
  for (const p of PARTS) {
    const v = sc[p.id];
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
export function bandOf(sc: ScoreShape | null | undefined): Band {
  if (sc?.rejects?.length) return { label: "Automatic reject", tone: "reject" };
  const t = totalOf(sc);
  if (t === null) return { label: "Not scored", tone: "none" };
  // Index, not a second copy of the thresholds: HIRE_BANDS is ordered high to
  // low, so position 0 is the top band and the last is the bottom one.
  const i = HIRE_BANDS.findIndex((b) => t >= b.from);
  const hit = i >= 0 ? HIRE_BANDS[i] : HIRE_BANDS[HIRE_BANDS.length - 1];
  const tone: Band["tone"] = i === 0 ? "hire" : i === HIRE_BANDS.length - 1 ? "no" : "mid";
  return { label: hit.label, tone };
}

export function clampPartScore(id: PartId, v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : parseInt(String(v), 10);
  if (!Number.isFinite(n)) return null;
  const max = PARTS.find((p) => p.id === id)?.max ?? 0;
  return Math.max(0, Math.min(max, Math.round(n)));
}

export { TOTAL_MAX };
