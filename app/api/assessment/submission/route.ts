import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { buildRbacContext, can } from "@/lib/rbac";
import prisma from "@/lib/prisma";
import { ASSESSMENT_KEY, readAnswers, sanitiseAnswers } from "@/lib/assessment/submissions";
import { loadPaper } from "@/lib/assessment/paper";
import { fieldKeySet } from "@/lib/assessment/paperTypes";

/**
 * The candidate's own paper. GET reads it, PUT saves a draft, POST submits.
 *
 * There is no submission id on the wire in either direction: the row is
 * resolved from the session, so a candidate cannot read or write another
 * candidate's paper by guessing. Gated on `assessment.take`, which only the
 * `assessment-candidate` role and super-admin hold.
 *
 * It does load the PAPER, for one reason: which answer keys a save may carry
 * is the paper's business, not this route's. A field the current paper does not
 * define is dropped rather than stored. (It never touches
 * lib/assessment/scheme.ts — nothing it returns could carry the marking scheme
 * even by accident.)
 */

export const runtime = "nodejs";

/** Answers are prose, not files — a generous cap that still bounds a bad actor. */
const MAX_CHARS = 200_000;

async function candidate(req: NextRequest) {
  const session = await auth();
  const ctx = await buildRbacContext(session, { req });
  if (!ctx) return null;
  if (!(await can(ctx, "assessment", "take"))) return null;
  return ctx.userId;
}

export async function GET(req: NextRequest) {
  const userId = await candidate(req);
  if (!userId) return Response.json({ error: "Not found" }, { status: 404 });

  const row = await prisma.assessmentSubmission.findUnique({
    where: { assessment_candidateId: { assessment: ASSESSMENT_KEY, candidateId: userId } },
  });

  return Response.json({
    answers: readAnswers(row?.answersJson),
    status: row?.status ?? "draft",
    submittedAt: row?.submittedAt?.toISOString() ?? null,
  });
}

async function upsert(userId: string, answers: Record<string, string>, submit: boolean) {
  const now = new Date();
  const row = await prisma.assessmentSubmission.upsert({
    where: { assessment_candidateId: { assessment: ASSESSMENT_KEY, candidateId: userId } },
    create: {
      assessment: ASSESSMENT_KEY,
      candidateId: userId,
      answersJson: answers as never,
      status: submit ? "submitted" : "draft",
      submittedAt: submit ? now : null,
    },
    // A re-submit is allowed (the artifact allowed it too) and moves the
    // timestamp. A draft save on an already-submitted paper does NOT demote it
    // back to draft — the panel would lose track of what it had been sent.
    update: {
      answersJson: answers as never,
      ...(submit ? { status: "submitted", submittedAt: now } : {}),
    },
  });
  return row;
}

export async function PUT(req: NextRequest) {
  const userId = await candidate(req);
  if (!userId) return Response.json({ error: "Not found" }, { status: 404 });

  const parsed = await parseBody(req);
  if ("error" in parsed) return parsed.error;

  const row = await upsert(userId, parsed.answers, false);
  return Response.json({ status: row.status, savedAt: row.updatedAt.toISOString() });
}

export async function POST(req: NextRequest) {
  const userId = await candidate(req);
  if (!userId) return Response.json({ error: "Not found" }, { status: 404 });

  const parsed = await parseBody(req);
  if ("error" in parsed) return parsed.error;

  const row = await upsert(userId, parsed.answers, true);
  return Response.json({
    status: row.status,
    submittedAt: (row.submittedAt ?? row.updatedAt).toISOString(),
  });
}

async function parseBody(
  req: NextRequest,
): Promise<{ answers: Record<string, string> } | { error: Response }> {
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || typeof body.answers !== "object" || body.answers === null) {
    return { error: Response.json({ error: "Bad body — expected { answers: object }" }, { status: 400 }) };
  }
  const loaded = await loadPaper();
  if (!loaded.ok) {
    // Refuse rather than accept a save we cannot validate: with no paper there
    // is no field list, and storing whatever was sent would put keys in the
    // row that no revision ever defined.
    console.error(`[assessment] save refused, paper not loaded: ${loaded.reason}`);
    return { error: Response.json({ error: "The paper is not available. Nothing was saved." }, { status: 503 }) };
  }
  const answers = sanitiseAnswers(body.answers as Record<string, unknown>, fieldKeySet(loaded.paper));
  const size = Object.values(answers).reduce((n, v) => n + v.length, 0);
  if (size > MAX_CHARS) {
    return { error: Response.json({ error: "That is longer than the paper allows." }, { status: 413 }) };
  }
  return { answers };
}
