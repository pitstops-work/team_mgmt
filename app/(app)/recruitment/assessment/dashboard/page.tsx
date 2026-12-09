import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { auth } from "@/lib/auth";
import { buildRbacContext, can } from "@/lib/rbac";
import prisma from "@/lib/prisma";
import { PARTS, TOTAL_MAX } from "@/lib/assessment/custodianPaper";
import { ASSESSMENT_KEY, HIRE_BANDS, bandOf, totalOf, type ScoreShape } from "@/lib/assessment/submissions";
import { BAND_TONE } from "../bandTone";

/**
 * Every candidate, per-part scores, the distribution against the hire bands,
 * the average by part, and who is still unmarked. Gated on `assessment.list`.
 *
 * No scheme content here, and `lib/assessment/scheme.ts` is not imported: the
 * hire-band thresholds and labels are in the paper's own weighting table, so
 * nothing on this page is secret. One fewer place the answer key is read.
 */

export const dynamic = "force-dynamic";

export default async function AssessmentDashboardPage() {
  const session = await auth();
  const ctx = await buildRbacContext(session, { surface: "assessment.dashboard" });
  if (!(await can(ctx, "assessment", "list"))) notFound();

  const subs = await prisma.assessmentSubmission.findMany({
    where: { assessment: ASSESSMENT_KEY },
    include: { candidate: { select: { name: true, email: true } }, score: true },
  });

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
      return { s, sc, total: totalOf(sc), band: bandOf(sc) };
    })
    .sort((a, b) => (b.total ?? -1) - (a.total ?? -1));

  const buckets = [
    { label: `Hire ${HIRE_BANDS[0].from}+`, n: 0, cls: "bg-emerald-500" },
    { label: `${HIRE_BANDS[1].from}–${HIRE_BANDS[0].from - 1}`, n: 0, cls: "bg-amber-500" },
    { label: `Under ${HIRE_BANDS[1].from}`, n: 0, cls: "bg-red-500" },
    { label: "Reject", n: 0, cls: "bg-stone-700" },
    { label: "Unscored", n: 0, cls: "bg-stone-300" },
  ];
  for (const r of rows) {
    if (r.sc?.rejects.length) buckets[3].n++;
    else if (r.total === null) buckets[4].n++;
    else if (r.total >= HIRE_BANDS[0].from) buckets[0].n++;
    else if (r.total >= HIRE_BANDS[1].from) buckets[1].n++;
    else buckets[2].n++;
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
                    {PARTS.map((p) => (
                      <th key={p.id} className="px-2 py-2 text-right font-semibold">
                        {p.n.replace("Part ", "P")}
                      </th>
                    ))}
                    <th className="px-3 py-2 text-right font-semibold">Total</th>
                    <th className="px-4 py-2 font-semibold">Band</th>
                    <th className="px-3 py-2 text-right font-semibold">Signals</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(({ s, sc, total, band }) => (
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
                      {PARTS.map((p) => (
                        <td key={p.id} className="px-2 py-2.5 text-right tabular-nums text-stone-600">
                          {typeof sc?.[p.id] === "number" ? sc[p.id] : "—"}
                        </td>
                      ))}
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
                Average by part · {scored.length} scored of {TOTAL_MAX === 100 ? rows.length : rows.length}
              </p>
              {PARTS.map((p) => {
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
