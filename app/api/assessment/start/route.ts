import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { buildRbacContext, can } from "@/lib/rbac";
import prisma from "@/lib/prisma";
import { ASSESSMENT_KEY, windowEndsAt } from "@/lib/assessment/submissions";
import { loadPaper } from "@/lib/assessment/paper";

/**
 * Begin the sitting: stamp `startedAt` once, and never again.
 *
 * This is the only thing that starts the clock. It is deliberately a separate
 * action from saving, and deliberately irreversible, because the candidate
 * presses it with the invigilator beside them and everything after it is
 * measured from that moment. A second call returns the first start rather than
 * restarting — so a reload, a dropped connection or a double click cannot buy
 * anybody another hour.
 *
 * It creates the row if there is none, which is why a candidate who has not
 * started yet has no submission at all: the paper is not fetched, the clock is
 * not running, and the panel's list shows nothing for them.
 */

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const session = await auth();
  const ctx = await buildRbacContext(session, { req });
  if (!ctx) return Response.json({ error: "Not found" }, { status: 404 });
  if (!(await can(ctx, "assessment", "take"))) {
    return Response.json({ error: "Not found" }, { status: 404 });
  }

  const loaded = await loadPaper();
  if (!loaded.ok) {
    console.error(`[assessment] start refused, paper not loaded: ${loaded.reason}`);
    return Response.json({ error: "The assessment is not open yet." }, { status: 503 });
  }

  const now = new Date();
  const where = {
    assessment_candidateId: { assessment: ASSESSMENT_KEY, candidateId: ctx.userId },
  };
  const existing = await prisma.assessmentSubmission.findUnique({ where });

  // Three cases, kept apart because an upsert cannot express them. A row whose
  // startedAt is already set must come back UNCHANGED — that is what stops a
  // reload or a double click buying another hour. A row that exists with a null
  // startedAt (a draft from before the sitting had a window) must be stamped,
  // or the candidate would be refused every save for ever. And no row at all is
  // simply a first start.
  const row = existing?.startedAt
    ? existing
    : existing
      ? await prisma.assessmentSubmission.update({
          where: { id: existing.id },
          data: { startedAt: now },
        })
      : await prisma.assessmentSubmission.create({
          data: {
            assessment: ASSESSMENT_KEY,
            candidateId: ctx.userId,
            answersJson: {} as never,
            status: "draft",
            startedAt: now,
          },
        });

  const startedAt = row.startedAt ?? now;
  return Response.json({
    startedAt: startedAt.toISOString(),
    endsAt: windowEndsAt(startedAt, loaded.paper.windowMinutes)?.toISOString() ?? null,
    windowMinutes: loaded.paper.windowMinutes,
    status: row.status,
  });
}
