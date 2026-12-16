import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { auth } from "@/lib/auth";
import { buildRbacContext, can } from "@/lib/rbac";
import prisma from "@/lib/prisma";
import { loadPaper } from "@/lib/assessment/paper";
import { keyToPart, totalMaxOf } from "@/lib/assessment/paperTypes";
import {
  ASSESSMENT_KEY,
  autoMark,
  bandOf,
  readAnswers,
  totalOf,
  type ScoreShape,
} from "@/lib/assessment/submissions";
import { BAND_TONE } from "../bandTone";

/**
 * Every candidate, per-part scores, the distribution against the hire bands,
 * the average by part, and who is still unmarked. Gated on `assessment.list`.
 *
 * `lib/assessment/scheme.ts` is still not imported here: the weights and the
 * bands come from the paper's marking block, which is all this page needs. One
 * fewer place the answer key is read.
 *
 * The distribution is built from whatever bands the paper carries, however many
 * there are — three today — rather than from three hard-coded thresholds.
 *
 * The automatic column is the one to read on the day: it needs no reviewer, so
 * it is populated for every submitted paper, where Total stays blank until
 * somebody has read the written parts.
 */

export const dynamic = "force-dynamic";

export default async function AssessmentDashboardPage() {
  const session = await auth();
  const ctx = await buildRbacContext(session, { surface: "assessment.dashboard" });
  if (!(await can(ctx, "assessment", "list"))) notFound();

  const [subs, loadedPaper] = await Promise.all([
    prisma.assessmentSubmission.findMany({
      where: { assessment: ASSESSMENT_KEY },
      include: { candidate: { select: { name: true, email: true } }, score: true },
    }),
    loadPaper(),
  ]);

  const parts = loadedPaper.ok ? loadedPaper.marking.parts : [];
  const bands = loadedPaper.ok ? loadedPaper.marking.hireBands : [];
  const totalMax = loadedPaper.ok ? totalMaxOf(loadedPaper.marking) : 0;

  const rows = subs
    .map((s) => {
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
      const auto = loadedPaper.ok
        ? autoMark(
            loadedPaper.paper,
            loadedPaper.marking,
            readAnswers(s.answersJson),
            keyToPart(loadedPaper.paper),
          )
        : null;
      return { s, sc, total: totalOf(sc), band: bandOf(sc, bands), auto };
    })
    .sort((a, b) => (b.total ?? -1) - (a.total ?? -1));

  // One bucket per band, in the paper's order, then the two that are not
  // bands at all. The band a score falls in is the first whose threshold it
  // reaches, which is how bandOf reads them too.
  const buckets = bands.map((b, i) => ({
    label:
      i === 0
        ? `${b.label} ${b.from}+`
        : b.from === 0
          ? `Under ${bands[i - 1].from}`
          : `${b.from}–${bands[i - 1].from - 1}`,
    n: 0,
    cls: i === 0 ? "bg-emerald-500" : i === bands.length - 1 ? "bg-red-500" : "bg-amber-500",
  }));
  const rejectBucket = { label: "Reject", n: 0, cls: "bg-stone-700" };
  const unscoredBucket = { label: "Unscored", n: 0, cls: "bg-stone-300" };
  buckets.push(rejectBucket, unscoredBucket);
  for (const r of rows) {
    if (r.sc?.rejects.length) rejectBucket.n++;
    else if (r.total === null) unscoredBucket.n++;
    else {
      const i = bands.findIndex((b) => r.total! >= b.from);
      if (i >= 0) buckets[i].n++;
      else unscoredBucket.n++;
    }
  }
  const peak = Math.max(1, ...buckets.map((b) => b.n));
  const scored = rows.filter((r) => r.sc);

  return (
    <div className="min-h-screen bg-stone-50">
      <div className="mx-auto max-w-5xl px-5 py-8">
        <Link
          href="/recruitment/assessment/review"
          className="inline-flex items-center gap-1 text-[12px] text-stone-500 hover:text-stone-800"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          All submissions
        </Link>

        <h1 className="mt-3 text-xl font-semibold text-stone-900">Product Custodian — dashboard</h1>
        <p className="mt-0.5 text-[13px] text-stone-500">
          {rows.length} {rows.length === 1 ? "candidate" : "candidates"} · {scored.length} scored ·{" "}
          {rows.length - scored.length} awaiting review
        </p>

        {!loadedPaper.ok ? (
          <p className="mt-4 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900">
            No paper is loaded, so there are no weights and no bands: every total below reads as
            unscored. Load it with{" "}
            <code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-[11.5px]">
              npx tsx scripts/load-custodian-paper.ts &lt;path&gt;
            </code>
            .
          </p>
        ) : null}

        {rows.length === 0 ? (
          <div className="mt-6 rounded-lg border border-dashed border-stone-300 bg-white p-8 text-center text-[13px] text-stone-500">
            Nothing to show yet.
          </div>
        ) : (
          <>
            <div className="mt-6 rounded-lg border border-stone-200 bg-white p-4">
              <p className="mb-3 text-[11px] font-semibold uppercase tracking-wide text-stone-400">
                Distribution against the hire bands
              </p>
              <div className="flex items-end gap-5">
                {buckets.map((b) => (
                  <div key={b.label} className="flex flex-1 flex-col items-center gap-1">
                    <span className="tabular-nums text-[12px] font-medium text-stone-700">{b.n}</span>
                    <div
                      className={`w-full rounded-t ${b.cls}`}
                      style={{ height: `${Math.round((b.n / peak) * 72) + 2}px` }}
                    />
                    <span className="text-center text-[10.5px] text-stone-500">{b.label}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-4 overflow-x-auto rounded-lg border border-stone-200 bg-white">
              <table className="w-full text-[13px]">
                <thead className="bg-stone-50 text-left text-[11px] uppercase tracking-wide text-stone-400">
                  <tr>
                    <th className="px-4 py-2 font-semibold">Candidate</th>
                    {parts.map((p) => (
                      <th key={p.id} className="px-2 py-2 text-right font-semibold">
                        {p.n.replace("Part ", "P")}
                      </th>
                    ))}
                    <th className="px-3 py-2 text-right font-semibold">Auto</th>
                    <th className="px-3 py-2 text-right font-semibold">Total</th>
                    <th className="px-4 py-2 font-semibold">Band</th>
                    <th className="px-3 py-2 text-right font-semibold">Signals</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(({ s, sc, total, band, auto }) => (
                    <tr key={s.id} className="border-t border-stone-100 hover:bg-stone-50">
                      <td className="px-4 py-2.5">
                        <Link
                          href={`/recruitment/assessment/review/${s.id}`}
                          className="font-medium text-stone-900 hover:underline"
                        >
                          {s.candidate.name ?? s.candidate.email}
                        </Link>
                        {s.status !== "submitted" && (
                          <span className="ml-2 rounded-full bg-stone-100 px-1.5 py-0.5 text-[10px] text-stone-500">
                            draft
                          </span>
                        )}
                      </td>
                      {parts.map((p) => (
                        <td key={p.id} className="px-2 py-2.5 text-right tabular-nums text-stone-600">
                          {typeof sc?.[p.id] === "number" ? sc[p.id] : "—"}
                        </td>
                      ))}
                      <td className="px-3 py-2.5 text-right tabular-nums text-stone-600">
                        {auto ? (
                          <>
                            {auto.got}
                            <span className="text-stone-400">/{auto.max}</span>
                          </>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums font-medium text-stone-900">
                        {total === null ? "—" : total}
                      </td>
                      <td className="px-4 py-2.5">
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${BAND_TONE[band.tone]}`}>
                          {band.label}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-stone-600">
                        {sc?.overrides.length ? sc.overrides.length : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-4 rounded-lg border border-stone-200 bg-white p-4">
              <p className="mb-3 text-[11px] font-semibold uppercase tracking-wide text-stone-400">
                Average by part · {scored.length} scored of {rows.length} · out of {totalMax}
              </p>
              {(() => {
                const withAuto = rows.filter((r) => r.auto && r.auto.max > 0);
                if (!withAuto.length) return null;
                const mean =
                  withAuto.reduce((t, r) => t + r.auto!.got, 0) / withAuto.length;
                return (
                  <p className="mb-3 text-[12px] text-stone-500">
                    Automatic marks average {mean.toFixed(1)} of {withAuto[0].auto!.max}, across{" "}
                    {withAuto.length} {withAuto.length === 1 ? "paper" : "papers"} — available
                    without a reviewer.
                  </p>
                );
              })()}
              {parts.map((p) => {
                const vals = scored
                  .map((r) => r.sc?.[p.id])
                  .filter((v): v is number => typeof v === "number");
                const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
                return (
                  <div key={p.id} className="mb-2 flex items-center gap-3 last:mb-0">
                    <span className="w-14 shrink-0 text-[12px] text-stone-500">{p.n}</span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-stone-100">
                      <div
                        className="h-full rounded-full bg-stone-600"
                        style={{ width: `${p.max ? Math.round((avg / p.max) * 100) : 0}%` }}
                      />
                    </div>
                    <span className="w-16 shrink-0 text-right tabular-nums text-[12px] text-stone-600">
                      {vals.length ? avg.toFixed(1) : "—"} / {p.max}
                    </span>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
