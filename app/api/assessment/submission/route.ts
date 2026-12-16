import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { buildRbacContext, can } from "@/lib/rbac";
import prisma from "@/lib/prisma";
import {
  ASSESSMENT_KEY,
  readAnswers,
  sanitiseAnswers,
  windowClosed,
  windowEndsAt,
} from "@/lib/assessment/submissions";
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
 * It does load the PAPER, for two reasons: which answer keys a save may carry is
 * the paper's business, not this route's — a field the current paper does not
 * define is dropped rather than stored — and the paper publishes the length of
 * the sitting, which this route enforces.
 *
 * THE WINDOW IS ENFORCED HERE, not in the browser. The countdown a candidate
 * sees is a courtesy; this is the rule. A write arriving after `startedAt` plus
 * the paper's window is refused, whatever the tab has been doing — paused,
 * reloaded, reopened the next morning. (It never touches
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

function find(userId: string) {
  return prisma.assessmentSubmission.findUnique({
    where: { assessment_candidateId: { assessment: ASSESSMENT_KEY, candidateId: userId } },
  });
}

export async function GET(req: NextRequest) {
  const userId = await candidate(req);
  if (!userId) return Response.json({ error: "Not found" }, { status: 404 });

  const [row, loaded] = await Promise.all([find(userId), loadPaper()]);
  const minutes = loaded.ok ? loaded.paper.windowMinutes : 0;

  return Response.json({
    answers: readAnswers(row?.answersJson),
    status: row?.status ?? "draft",
    startedAt: row?.startedAt?.toISOString() ?? null,
    endsAt: windowEndsAt(row?.startedAt ?? null, minutes)?.toISOString() ?? null,
    submittedAt: row?.submittedAt?.toISOString() ?? null,
  });
}

export async function PUT(req: NextRequest) {
  return write(req, false);
}

export async function POST(req: NextRequest) {
  return write(req, true);
}

async function write(req: NextRequest, submit: boolean) {
  const userId = await candidate(req);
  if (!userId) return Response.json({ error: "Not found" }, { status: 404 });

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || typeof body.answers !== "object" || body.answers === null) {
    return Response.json({ error: "Bad body — expected { answers: object }" }, { status: 400 });
  }

  const loaded = await loadPaper();
  if (!loaded.ok) {
    // Refuse rather than accept a save we cannot validate: with no paper there
    // is no field list, and storing whatever was sent would put keys in the row
    // that no revision ever defined.
    console.error(`[assessment] save refused, paper not loaded: ${loaded.reason}`);
    return Response.json({ error: "The paper is not available. Nothing was saved." }, { status: 503 });
  }

  const row = await find(userId);
  if (!row?.startedAt) {
    return Response.json(
      { error: "The assessment has not been started.", notStarted: true },
      { status: 409 },
    );
  }

  const minutes = loaded.paper.windowMinutes;
  const endsAt = windowEndsAt(row.startedAt, minutes);
  if (windowClosed(row.startedAt, minutes)) {
    // The hour is over. Everything typed up to the close is already stored by
    // the autosave, so there is nothing to rescue here — but a paper that ran
    // out of time still has to reach the panel, so make sure it reads as
    // submitted rather than sitting in the list as an abandoned draft.
    const closed =
      row.status === "submitted"
        ? row
        : await prisma.assessmentSubmission.update({
            where: { id: row.id },
            data: { status: "submitted", submittedAt: endsAt ?? new Date() },
          });
    return Response.json(
      {
        error: `The ${minutes} minutes are over. Your answers were saved as you typed and have gone to the panel.`,
        closed: true,
        status: closed.status,
        endsAt: endsAt?.toISOString() ?? null,
        submittedAt: closed.submittedAt?.toISOString() ?? null,
      },
      { status: 410 },
    );
  }

  const answers = sanitiseAnswers(body.answers as Record<string, unknown>, fieldKeySet(loaded.paper));
  const size = Object.values(answers).reduce((n, v) => n + v.length, 0);
  if (size > MAX_CHARS) {
    return Response.json({ error: "That is longer than the paper allows." }, { status: 413 });
  }

  const now = new Date();
  const saved = await prisma.assessmentSubmission.update({
    where: { id: row.id },
    data: {
      answersJson: answers as never,
      // A re-submit inside the window is allowed and moves the timestamp. A
      // draft save on an already-submitted paper does NOT demote it back to
      // draft — the panel would lose track of what it had been sent.
      ...(submit ? { status: "submitted", submittedAt: now } : {}),
    },
  });

  return Response.json({
    status: saved.status,
    savedAt: saved.updatedAt.toISOString(),
    endsAt: endsAt?.toISOString() ?? null,
    submittedAt: saved.submittedAt?.toISOString() ?? null,
  });
}
