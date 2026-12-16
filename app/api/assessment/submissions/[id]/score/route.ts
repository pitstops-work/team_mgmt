import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { buildRbacContext, can } from "@/lib/rbac";
import prisma from "@/lib/prisma";
import { clampPartScore } from "@/lib/assessment/submissions";
import { loadPaper } from "@/lib/assessment/paper";

/**
 * Save the panel's marking of one submission. Gated on `assessment.score`,
 * which no candidate role holds — and the `assessment-candidate` middleware
 * allowlist does not include this path either, so a candidate's request never
 * reaches the handler.
 *
 * `rejects` and `overrides` are INDICES into the scheme's arrays, validated
 * only for being non-negative integers: the route deliberately does not load
 * the scheme to range-check them, because a route a reviewer hits should not be
 * a second place the answer key gets read. The review page, which does hold the
 * scheme, only ever offers indices that exist.
 */

export const runtime = "nodejs";

const MAX_NOTE = 10_000;

function indices(v: unknown): number[] {
  if (!Array.isArray(v)) return [];
  const out = new Set<number>();
  for (const x of v) {
    const n = typeof x === "number" ? x : parseInt(String(x), 10);
    if (Number.isInteger(n) && n >= 0 && n < 100) out.add(n);
  }
  return [...out].sort((a, b) => a - b);
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  const ctx = await buildRbacContext(session, { req });
  if (!(await can(ctx, "assessment", "score"))) return Response.json({ error: "Not found" }, { status: 404 });

  const { id } = await params;
  const submission = await prisma.assessmentSubmission.findUnique({ where: { id }, select: { id: true } });
  if (!submission) return Response.json({ error: "Not found" }, { status: 404 });

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return Response.json({ error: "Bad body" }, { status: 400 });
  }

  // Each part's ceiling is the paper's current weight, so a reweighted paper
  // clamps the next save without a deploy. A score already stored above a
  // lowered ceiling is left alone — it was valid when it was given.
  const loaded = await loadPaper();
  if (!loaded.ok) {
    console.error(`[assessment] score refused, paper not loaded: ${loaded.reason}`);
    return Response.json({ error: "The paper is not available, so a mark cannot be bounded." }, { status: 503 });
  }
  const marking = loaded.marking;

  const parts: Record<string, number | null> = {};
  for (const p of marking.parts) parts[p.id] = clampPartScore(marking, p.id, (body as Record<string, unknown>)[p.id]);

  const notesIn = (body as { notes?: unknown }).notes;
  const notes: Record<string, string> = {};
  if (notesIn && typeof notesIn === "object") {
    for (const p of marking.parts) {
      const v = (notesIn as Record<string, unknown>)[p.id];
      if (typeof v === "string" && v.trim()) notes[p.id] = v.slice(0, MAX_NOTE);
    }
  }

  const data = {
    ...parts,
    rejects: indices((body as { rejects?: unknown }).rejects),
    overrides: indices((body as { overrides?: unknown }).overrides),
    notesJson: notes as never,
    reviewerId: ctx!.userId,
  };

  const row = await prisma.assessmentScore.upsert({
    where: { submissionId: id },
    create: { submissionId: id, ...data },
    update: data,
  });

  return Response.json({ savedAt: row.updatedAt.toISOString() });
}
