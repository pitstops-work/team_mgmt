import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, AlertTriangle } from "lucide-react";
import { auth } from "@/lib/auth";
import { buildRbacContext, can } from "@/lib/rbac";
import prisma from "@/lib/prisma";
import { loadScheme } from "@/lib/assessment/scheme";
import { autoMark, readAnswers } from "@/lib/assessment/submissions";
import { loadPaper } from "@/lib/assessment/paper";
import { PART_IDS, keyToPart, partById, ticketsBlockOf, type PartId } from "@/lib/assessment/paperTypes";
import type { Scheme } from "@/lib/assessment/schemeTypes";
import ReviewClient, { type KeyFragment, type PartKey, type SchemeView } from "./ReviewClient";

/**
 * One submission, the candidate's answers beside the marking scheme for that
 * exact part. Gated on `assessment.read`; saving is gated again on
 * `assessment.score` in the API route.
 *
 * THIS is the only page in the app that puts scheme content into a payload, and
 * it is only ever rendered for a user who holds `assessment.read` — a grant no
 * candidate role has, behind a middleware allowlist that does not include this
 * URL for the candidate role. The flattening below exists so the client
 * component receives labelled paragraphs rather than the scheme object: a
 * reviewer-only screen still has no business holding a shape it might reuse.
 */

export const dynamic = "force-dynamic";

/** Narrative fields of a part's scheme entry, in the order a reviewer reads them. */
function partFragments(id: PartId, scheme: Scheme): KeyFragment[] {
  const k = scheme.parts[id];
  if (!k) return [];
  const out: KeyFragment[] = [];
  const push = (label: string, text?: string) => {
    if (text) out.push({ label, text });
  };
  push("Note", k.note);
  push("Marking the written line", k.lineNote);
  push("Load-bearing fact", k.loadBearing);
  push("Ownership", k.ownership);
  push("This system's own history", k.history);
  (k.leakBullets ?? []).forEach((b, i) => push(`Marking adjustment ${i + 1}`, b));
  (k.gaps ?? []).forEach((g) =>
    push(`${g.id}${g.heaviest ? " ★ carries the most weight" : ""} · ${g.title}`, g.body),
  );
  (k.checks ?? []).forEach((c, i) => push(`Check ${i + 1}`, c));
  (k.signals ?? []).forEach((s) => push(s.signal, s.means));
  (k.sections ?? []).forEach((s) => {
    push(`${s.id} ${s.title} — strong`, s.strong);
    push(`${s.id} — weak`, s.weak);
  });
  push("Best possible answer", k.best);
  return out;
}

export default async function AssessmentReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  const ctx = await buildRbacContext(session, { surface: "assessment.review" });
  if (!(await can(ctx, "assessment", "read"))) notFound();
  const canScore = await can(ctx, "assessment", "score");

  const { id } = await params;
  const sub = await prisma.assessmentSubmission.findUnique({
    where: { id },
    include: {
      candidate: { select: { name: true, email: true } },
      score: { include: { reviewer: { select: { name: true, email: true } } } },
    },
  });
  if (!sub) notFound();

  const [loaded, loadedPaper] = await Promise.all([loadScheme(), loadPaper()]);

  if (!loadedPaper.ok) {
    // Without the paper there are no questions and no field labels, so there
    // is nothing to put beside the answers. Marking blind would be worse than
    // saying so.
    return (
      <div className="mx-auto max-w-2xl px-5 py-16">
        <Link href="/recruitment/assessment/review" className="text-[12px] text-stone-500 hover:text-stone-800">
          ← All submissions
        </Link>
        <div className="mt-4 flex gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-[12.5px] text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <div>
            <p className="font-medium">No paper is loaded, so this submission cannot be shown.</p>
            <p className="mt-1">
              The answers are stored and safe — the console needs the paper to know which question each
              one belongs to. Build it with{" "}
              <code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-[11.5px]">python3 tools/build-paper.py</code>{" "}
              and load it with{" "}
              <code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-[11.5px]">
                npx tsx scripts/load-custodian-paper.ts &lt;path&gt;
              </code>
              .
            </p>
            <p className="mt-1 text-amber-800">Tried: {loadedPaper.reason}</p>
          </div>
        </div>
      </div>
    );
  }

  const { paper, marking } = loadedPaper;

  let view: SchemeView | null = null;
  if (loaded.ok) {
    const scheme = loaded.scheme;
    // Whichever part carries the requests also carries their expected answers —
    // Part 2 in the take-home, Part 3 now. Found by shape, not by part id.
    const expected = new Map(
      PART_IDS.flatMap((id) => (scheme.parts[id]?.expected ?? []).map((e) => [e.id, e] as const)),
    );
    const parts: PartKey[] = marking.parts.map((p) => {
      const tickets = ticketsBlockOf(partById(paper, p.id))?.tickets;
      return {
      id: p.id,
      frags: partFragments(p.id, scheme),
      bands: scheme.parts[p.id]?.bands ?? [],
      items: (scheme.parts[p.id]?.items ?? []).map((it) => ({
        id: it.id,
        answer: it.answer,
        why: it.why,
      })),
      tickets:
        tickets
          ? tickets.map((t) => {
              const kt = scheme.tickets[t.id];
              const exp = expected.get(t.id);
              const frags: KeyFragment[] = [];
              if (exp) {
                frags.push({
                  label: "Expected",
                  text: [exp.category, exp.action].filter(Boolean).join(" · "),
                });
                if (exp.tests) frags.push({ label: "What it tests", text: exp.tests });
              }
              for (const b of kt?.blocks ?? []) frags.push({ label: b.label, text: b.text });
              return { id: t.id, title: kt?.title ?? "", frags };
            })
          : undefined,
      };
    });
    view = {
      preamble: scheme.preamble,
      rejects: scheme.rejects,
      overrides: scheme.overrides,
      overrideNote: scheme.overrideNote,
      parts,
      revised: scheme.revised,
      source: loaded.source,
      sourceSha: loaded.sourceSha,
    };
  }

  // Marked before the page renders, from the key currently loaded — so the
  // panel sees a result the moment the paper arrives, which is the whole reason
  // the interview can be the same day. Nothing is stored: re-marking a paper
  // after the key is corrected needs only a reload.
  const answers = readAnswers(sub.answersJson);
  const auto = autoMark(paper, marking, answers, keyToPart(paper));

  return (
    <div className="min-h-screen bg-stone-50">
      <div className="mx-auto max-w-6xl px-5 py-8">
        <Link
          href="/recruitment/assessment/review"
          className="inline-flex items-center gap-1 text-[12px] text-stone-500 hover:text-stone-800"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          All submissions
        </Link>

        {!view && (
          <div className="mt-4 flex gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-[12.5px] text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <div>
              <p className="font-medium">No marking scheme is loaded — you can still score, but with nothing beside the answers.</p>
              <p className="mt-1">
                Run{" "}
                <code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-[11.5px]">
                  pnpm tsx scripts/load-custodian-scheme.ts &lt;path/to/key.json&gt;
                </code>{" "}
                from a checkout of the private assessment repo. The scheme is deliberately not in this repository.
              </p>
            </div>
          </div>
        )}

        <ReviewClient
          paper={paper}
          marking={marking}
          submissionId={sub.id}
          candidate={sub.candidate.name ?? sub.candidate.email}
          email={sub.candidate.email}
          status={sub.status}
          submittedAt={sub.submittedAt?.toISOString() ?? null}
          answers={answers}
          auto={{
            items: auto.items.map((i) => ({
              k: i.k,
              part: i.part,
              got: i.got,
              accept: [...i.accept],
              ok: i.ok,
              marks: i.marks,
            })),
            byPart: auto.byPart,
            got: auto.got,
            max: auto.max,
            blank: auto.blank,
          }}
          initialScore={{
            p1: sub.score?.p1 ?? null,
            p2: sub.score?.p2 ?? null,
            p3: sub.score?.p3 ?? null,
            p4: sub.score?.p4 ?? null,
            p5: sub.score?.p5 ?? null,
            rejects: sub.score?.rejects ?? [],
            overrides: sub.score?.overrides ?? [],
            notes: (sub.score?.notesJson as Record<string, string>) ?? {},
          }}
          lastReviewer={sub.score?.reviewer?.name ?? sub.score?.reviewer?.email ?? null}
          lastSavedAt={sub.score?.updatedAt?.toISOString() ?? null}
          scheme={view}
          canScore={canScore}
        />
      </div>
    </div>
  );
}
