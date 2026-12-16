import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, AlertTriangle, BarChart3, FileText, Printer } from "lucide-react";
import { auth } from "@/lib/auth";
import { buildRbacContext, can } from "@/lib/rbac";
import prisma from "@/lib/prisma";
import { loadScheme } from "@/lib/assessment/scheme";
import {
  ASSESSMENT_KEY,
  autoMark,
  bandOf,
  effectiveStatus,
  readAnswers,
  totalOf,
  type ScoreShape,
} from "@/lib/assessment/submissions";
import { BAND_TONE } from "../bandTone";
import { loadPaper } from "@/lib/assessment/paper";
import { OPENED_KEY, keyToPart } from "@/lib/assessment/paperTypes";
import PaperClient from "../PaperClient";

/**
 * The panel's submission list. Gated on `assessment.read`.
 *
 * `?paper=1` renders the candidate paper read-only, so a reviewer can refresh
 * their memory of what was actually asked without a second copy of the paper
 * existing anywhere.
 *
 * The scheme is loaded here only to report whether it loaded at all. Its
 * CONTENT is not rendered on this page and not passed to any client component
 * from here — the one place that happens is the single-submission screen.
 *
 * The paper is loaded for its marking block (the weights and the bands) and,
 * under `?paper=1`, to render. Both loads are reported in the status line
 * beneath the heading: which source, which revision, and whether the bands in
 * the paper and the bands in the scheme still agree.
 */

export const dynamic = "force-dynamic";

export default async function AssessmentReviewListPage({
  searchParams,
}: {
  searchParams: Promise<{ paper?: string }>;
}) {
  const session = await auth();
  const ctx = await buildRbacContext(session, { surface: "assessment.review" });
  if (!(await can(ctx, "assessment", "read"))) notFound();

  const { paper: wantsPaper } = await searchParams;
  const loadedPaper = await loadPaper();

  if (wantsPaper) {
    if (!loadedPaper.ok) {
      return (
        <div className="mx-auto max-w-2xl px-5 py-16">
          <p className="text-[13px] text-stone-600">
            No paper is loaded, so there is nothing to show. Build it with{" "}
            <code className="rounded bg-stone-100 px-1 py-0.5 font-mono text-[12px]">python3 tools/build-paper.py</code>{" "}
            in the private assessment repo and load it with{" "}
            <code className="rounded bg-stone-100 px-1 py-0.5 font-mono text-[12px]">
              npx tsx scripts/load-custodian-paper.ts &lt;path&gt;
            </code>
            .
          </p>
          <p className="mt-2 text-[12px] text-stone-400">Tried: {loadedPaper.reason}</p>
        </div>
      );
    }
    return (
      <div>
        <div className="border-b border-stone-200 bg-white px-4 py-2">
          <Link
            href="/recruitment/assessment/review"
            className="inline-flex items-center gap-1 text-[12px] text-stone-500 hover:text-stone-800"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            Back to submissions
          </Link>
        </div>
        <PaperClient
          paper={loadedPaper.paper}
          // No deadline in the preview: a reviewer reading the paper is not
          // sitting it, and a countdown here would be meaningless.
          endsAt={null}
          initialAnswers={{ [OPENED_KEY]: "1" }}
          initialStatus="draft"
          initialSubmittedAt={null}
          candidateName=""
          readOnly
        />
      </div>
    );
  }

  const [subs, scheme] = await Promise.all([
    prisma.assessmentSubmission.findMany({
      where: { assessment: ASSESSMENT_KEY },
      orderBy: [{ submittedAt: "desc" }, { updatedAt: "desc" }],
      include: {
        candidate: { select: { name: true, email: true } },
        score: true,
      },
    }),
    loadScheme(),
  ]);

  const bands = loadedPaper.ok ? loadedPaper.marking.hireBands : [];

  // The scheme carries its own copy of the thresholds. Say so when the two
  // have drifted rather than silently preferring the paper's.
  const schemeBands = scheme.ok ? scheme.scheme.hireBands : null;
  const asText = (b: ReadonlyArray<{ from: number }> | null | undefined) =>
    (b ?? []).map((x) => x.from).join("/");
  const bandDrift =
    loadedPaper.ok && schemeBands && asText(bands) !== asText(schemeBands)
      ? { paper: asText(bands), scheme: asText(schemeBands) }
      : null;

  const rows = subs.map((s) => {
    const sc: ScoreShape | null = s.score
      ? {
          p1: s.score.p1,
          p2: s.score.p2,
          p3: s.score.p3,
          p4: s.score.p4,
          p5: s.score.p5,
          rejects: s.score.rejects,
          overrides: s.score.overrides,
          notes: {},
        }
      : null;
    const answers = readAnswers(s.answersJson);
    const answered = Object.values(answers).filter((v) => v.trim()).length;
    // What the application already knows, before anybody reads a word. The
    // interview is the same day, so this column is the one that matters on the
    // day; the Score column stays empty until a panel member has read the prose.
    const auto = loadedPaper.ok
      ? autoMark(loadedPaper.paper, loadedPaper.marking, answers, keyToPart(loadedPaper.paper))
      : null;
    const state = loadedPaper.ok
      ? effectiveStatus(s.status, s.startedAt, loadedPaper.paper.windowMinutes)
      : s.status;
    return { s, sc, total: totalOf(sc), band: bandOf(sc, bands), answered, auto, state };
  });

  const unmarked = rows.filter((r) => r.total === null && !r.sc?.rejects.length).length;

  return (
    <div className="min-h-screen bg-stone-50">
      <div className="mx-auto max-w-5xl px-5 py-8">
        <Link
          href="/recruitment"
          className="inline-flex items-center gap-1 text-[12px] text-stone-500 hover:text-stone-800"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          Recruitment
        </Link>

        <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-stone-900">Product Custodian — submissions</h1>
            <p className="mt-0.5 text-[13px] text-stone-500">
              {subs.length} {subs.length === 1 ? "candidate" : "candidates"} · {unmarked} awaiting review
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/recruitment/assessment/review?paper=1"
              className="inline-flex items-center gap-1.5 rounded-md border border-stone-300 bg-white px-3 py-1.5 text-[12px] font-medium text-stone-700 hover:bg-stone-50"
            >
              <FileText className="h-3.5 w-3.5" />
              The paper
            </Link>
            <Link
              href="/recruitment/assessment/dashboard"
              className="inline-flex items-center gap-1.5 rounded-md bg-stone-900 px-3 py-1.5 text-[12px] font-medium text-white hover:bg-stone-800"
            >
              <BarChart3 className="h-3.5 w-3.5" />
              Dashboard
            </Link>
          </div>
        </div>

        {scheme.ok ? (
          <p className="mt-4 text-[11.5px] text-stone-400">
            Marking scheme loaded from {scheme.source === "db" ? "the database" : scheme.source === "env" ? "the environment" : "a local file"} · revised{" "}
            {scheme.revised}
            {scheme.sourceSha ? ` · ${scheme.sourceSha}` : ""}
            {loadedPaper.ok ? (
              <>
                {" · paper from "}
                {loadedPaper.source === "db" ? "the database" : loadedPaper.source === "env" ? "the environment" : "a local file"}
                {", revised "}
                {loadedPaper.revised}
                {loadedPaper.sourceSha ? ` · ${loadedPaper.sourceSha}` : ""}
                {" · out of "}
                {loadedPaper.marking.parts.reduce((t, x) => t + x.max, 0)}
              </>
            ) : null}
          </p>
        ) : (
          <div className="mt-4 flex gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <div className="text-[12.5px] leading-relaxed text-amber-900">
              <p className="font-medium">No marking scheme is loaded, so the review screen has nothing to mark against.</p>
              <p className="mt-1">
                The scheme is not committed to this repository. Load it with{" "}
                <code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-[11.5px]">
                  pnpm tsx scripts/load-custodian-scheme.ts &lt;path/to/key.json&gt;
                </code>{" "}
                from a checkout of the private assessment repo, or set{" "}
                <code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-[11.5px]">CUSTODIAN_SCHEME_JSON</code>.
              </p>
              <p className="mt-1 text-amber-800">Tried: {scheme.reason}</p>
            </div>
          </div>
        )}

        {bandDrift ? (
          <div className="mt-3 flex gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <div className="text-[12.5px] leading-relaxed text-amber-900">
              <p className="font-medium">The paper and the marking scheme disagree about the hire bands.</p>
              <p className="mt-1">
                The band shown against a submission comes from the paper ({bandDrift.paper}); the scheme says{" "}
                {bandDrift.scheme}. Rebuild the paper — <code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-[11.5px]">tools/build-paper.py</code>{" "}
                takes the bands from key.json — and load it again.
              </p>
            </div>
          </div>
        ) : null}

        {!loadedPaper.ok ? (
          <div className="mt-3 flex gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <div className="text-[12.5px] leading-relaxed text-amber-900">
              <p className="font-medium">No paper is loaded, so no candidate can sit the assessment.</p>
              <p className="mt-1">
                Build it with <code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-[11.5px]">python3 tools/build-paper.py</code>{" "}
                in the private assessment repo, then{" "}
                <code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-[11.5px]">
                  npx tsx scripts/load-custodian-paper.ts &lt;path/to/paper.json&gt;
                </code>
                . Totals and bands below read as unscored until it is there.
              </p>
              <p className="mt-1 text-amber-800">Tried: {loadedPaper.reason}</p>
            </div>
          </div>
        ) : null}

        {rows.length === 0 ? (
          <div className="mt-6 rounded-lg border border-dashed border-stone-300 bg-white p-8 text-center text-[13px] text-stone-500">
            No submissions yet. A candidate needs an account on the{" "}
            <code className="rounded bg-stone-100 px-1 py-0.5 font-mono text-[12px]">assessment-candidate</code> role;
            they then see the paper at /recruitment/assessment and nothing else.
          </div>
        ) : (
          <div className="mt-6 overflow-hidden rounded-lg border border-stone-200 bg-white">
            <table className="w-full text-[13px]">
              <thead className="bg-stone-50 text-left text-[11px] uppercase tracking-wide text-stone-400">
                <tr>
                  <th className="px-4 py-2 font-semibold">Candidate</th>
                  <th className="px-4 py-2 font-semibold">State</th>
                  <th className="px-4 py-2 font-semibold">Answered</th>
                  <th className="px-4 py-2 text-right font-semibold">Automatic</th>
                  <th className="px-4 py-2 text-right font-semibold">Score</th>
                  <th className="px-4 py-2 font-semibold">Band</th>
                  <th className="px-4 py-2 font-semibold"><span className="sr-only">Sheet</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ s, total, band, answered, auto, state }) => (
                  <tr key={s.id} className="border-t border-stone-100 hover:bg-stone-50">
                    <td className="px-4 py-2.5">
                      <Link
                        href={`/recruitment/assessment/review/${s.id}`}
                        className="font-medium text-stone-900 hover:underline"
                      >
                        {s.candidate.name ?? s.candidate.email}
                      </Link>
                      <span className="block text-[11.5px] text-stone-400">{s.candidate.email}</span>
                    </td>
                    <td className="px-4 py-2.5 text-stone-600">
                      {state === "submitted" ? (
                        <>
                          {s.status === "submitted" ? "Submitted" : "Time ran out"}
                          <span className="block text-[11.5px] text-stone-400">
                            {(s.submittedAt ?? s.startedAt)?.toISOString().slice(0, 10)}
                          </span>
                        </>
                      ) : s.startedAt ? (
                        <span className="text-amber-700">Sitting now</span>
                      ) : (
                        <span className="text-stone-400">Not started</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 tabular-nums text-stone-600">{answered}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-stone-800">
                      {auto ? (
                        <>
                          {auto.got}
                          <span className="text-stone-400">/{auto.max}</span>
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-stone-800">
                      {total === null ? "—" : total}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${BAND_TONE[band.tone]}`}>
                        {band.label}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <Link
                        href={`/recruitment/assessment/review/${s.id}/sheet`}
                        className="inline-flex items-center gap-1 text-[11.5px] text-stone-500 hover:text-stone-900"
                        title="One page for the interviewer"
                      >
                        <Printer className="h-3.5 w-3.5" />
                        Sheet
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
