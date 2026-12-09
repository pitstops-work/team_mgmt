import { notFound, redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { buildRbacContext, can } from "@/lib/rbac";
import prisma from "@/lib/prisma";
import { ASSESSMENT_KEY, readAnswers } from "@/lib/assessment/submissions";
import PaperClient from "./PaperClient";

/**
 * The candidate's entry point: the paper, for whoever holds `assessment.take`.
 *
 * A panel member landing here is sent to the review list instead — they hold
 * both grants (super-admin holds every grant), and the thing they came for is
 * the console, not the paper. The paper is still readable to them at
 * /recruitment/assessment/review?paper=1.
 *
 * What is NOT on this page: `lib/assessment/scheme.ts` is never imported here,
 * directly or transitively. It is `server-only`, so an accidental import from
 * PaperClient would fail the build; and because this page passes only
 * `answers`, `status` and a name into the client component, there is no prop
 * through which the marking scheme could travel.
 */

export const dynamic = "force-dynamic";

export default async function AssessmentPaperPage() {
  const session = await auth();
  const ctx = await buildRbacContext(session, { surface: "assessment.paper" });
  if (!ctx) notFound();

  const [canTake, canReview] = await Promise.all([
    can(ctx, "assessment", "take"),
    can(ctx, "assessment", "read"),
  ]);

  if (canReview) redirect("/recruitment/assessment/review");
  if (!canTake) notFound();

  const row = await prisma.assessmentSubmission.findUnique({
    where: { assessment_candidateId: { assessment: ASSESSMENT_KEY, candidateId: ctx.userId } },
  });

  const me = await prisma.user.findUnique({
    where: { id: ctx.userId },
    select: { name: true, email: true },
  });

  return (
    <PaperClient
      initialAnswers={readAnswers(row?.answersJson)}
      initialStatus={row?.status ?? "draft"}
      initialSubmittedAt={row?.submittedAt?.toISOString() ?? null}
      candidateName={me?.name ?? me?.email ?? ""}
    />
  );
}
