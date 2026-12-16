import { notFound, redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { buildRbacContext, can } from "@/lib/rbac";
import prisma from "@/lib/prisma";
import { ASSESSMENT_KEY, readAnswers } from "@/lib/assessment/submissions";
import { loadPaper } from "@/lib/assessment/paper";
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
 * PaperClient would fail the build; and of what this page does pass into the
 * client component — the answers, the status, a name, and the loaded paper —
 * none can carry the marking scheme. `loadPaper()` returns the paper and the
 * marking block separately, and only the paper is passed on — and the paper it
 * returns is BUILT field by field in validatePaper, not cast, so the marking
 * block is not merely untyped here but absent. The first version did cast it,
 * and the hire bands duly turned up in this page's payload.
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

  const loaded = await loadPaper();
  if (!loaded.ok) {
    // No paper row. Say so plainly and tell them nothing about why: the
    // reason names env vars and database rows, and belongs on the panel's
    // screen, which prints it in full.
    console.error(`[assessment] paper not loaded: ${loaded.reason}`);
    return (
      <div className="mx-auto max-w-xl px-5 py-20 text-center">
        <h1 className="text-lg font-semibold text-stone-800">The assessment is not open yet</h1>
        <p className="mt-3 text-[13px] leading-relaxed text-stone-500">
          The paper has not been published to this site. Nothing is wrong with your account, and
          nothing you have written has been lost. Please tell the person who invited you.
        </p>
      </div>
    );
  }

  const row = await prisma.assessmentSubmission.findUnique({
    where: { assessment_candidateId: { assessment: ASSESSMENT_KEY, candidateId: ctx.userId } },
  });

  const me = await prisma.user.findUnique({
    where: { id: ctx.userId },
    select: { name: true, email: true },
  });

  return (
    <PaperClient
      paper={loaded.paper}
      initialAnswers={readAnswers(row?.answersJson)}
      initialStatus={row?.status ?? "draft"}
      initialSubmittedAt={row?.submittedAt?.toISOString() ?? null}
      candidateName={me?.name ?? me?.email ?? ""}
    />
  );
}
