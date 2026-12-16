import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { auth } from "@/lib/auth";
import { buildRbacContext, can } from "@/lib/rbac";
import prisma from "@/lib/prisma";
import { loadScheme } from "@/lib/assessment/scheme";
import { autoMark, effectiveStatus, readAnswers } from "@/lib/assessment/submissions";
import { loadPaper } from "@/lib/assessment/paper";
import {
  keyToPart,
  repeatFields,
  ticketFieldKey,
  type Paper,
} from "@/lib/assessment/paperTypes";

/**
 * One page for the interviewer, to read in the four minutes before they walk in.
 *
 * The interview is the same day, immediately after the sitting, which is the
 * constraint the whole assessment is built around. A console with a scheme
 * beside every answer is the right tool for marking and the wrong one for that
 * four minutes — so this is deliberately not the console: the automatic result
 * first, then only what the candidate got WRONG with the key's reason, then
 * their own sentences, then the questions to ask.
 *
 * Gated on `assessment.read`, like the console, and it carries scheme text for
 * the same reason the console does. Print styles are included because the
 * expected use is a sheet of paper carried into a room.
 */

export const dynamic = "force-dynamic";

export default async function InterviewerSheetPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  const ctx = await buildRbacContext(session, { surface: "assessment.review" });
  if (!(await can(ctx, "assessment", "read"))) notFound();

  const { id } = await params;
  const [sub, loadedPaper, loadedScheme] = await Promise.all([
    prisma.assessmentSubmission.findUnique({
      where: { id },
      include: { candidate: { select: { name: true, email: true } }, score: true },
    }),
    loadPaper(),
    loadScheme(),
  ]);
  if (!sub) notFound();

  if (!loadedPaper.ok) {
    return (
      <Shell>
        <p className="text-[13px] text-stone-600">
          No paper is loaded, so there is nothing to mark this paper against. Load one and reload.
        </p>
      </Shell>
    );
  }

  const { paper, marking } = loadedPaper;
  const answers = readAnswers(sub.answersJson);
  const auto = autoMark(paper, marking, answers, keyToPart(paper));
  const scheme = loadedScheme.ok ? loadedScheme.scheme : null;
  const state = effectiveStatus(sub.status, sub.startedAt, paper.windowMinutes);

  // The key's reason for each fixed answer, keyed by the answer key, so a wrong
  // determination can be shown with why it is wrong rather than only that it is.
  const why = new Map<string, { answer: string; why: string }>();
  for (const p of marking.parts) {
    for (const it of scheme?.parts[p.id]?.items ?? []) why.set(it.id, { answer: it.answer, why: it.why });
  }

  const wrong = auto.items.filter((i) => !i.ok);
  const written = writtenAnswers(paper, answers);

  return (
    <Shell>
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-stone-300 pb-3">
        <div>
          <h1 className="text-xl font-semibold text-stone-900">
            {sub.candidate.name ?? sub.candidate.email}
          </h1>
          <p className="text-[12px] text-stone-500">
            {sub.candidate.email}
            {" · "}
            {state === "submitted"
              ? `${sub.status === "submitted" ? "submitted" : "time ran out"} ${(sub.submittedAt ?? sub.startedAt)?.toISOString().slice(0, 16).replace("T", " ")}`
              : sub.startedAt
                ? "still sitting the paper"
                : "has not started"}
          </p>
        </div>
        <div className="text-right">
          <p className="text-2xl font-semibold tabular-nums text-stone-900">
            {auto.got}
            <span className="text-base font-normal text-stone-400">/{auto.max}</span>
          </p>
          <p className="text-[11px] uppercase tracking-wide text-stone-400">
            marked automatically, of {marking.parts.reduce((t, p) => t + p.max, 0)}
          </p>
        </div>
      </div>

      {state !== "submitted" && (
        <p className="mt-3 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900">
          This paper is not finished. Anything below is a snapshot of a sitting still in progress.
        </p>
      )}

      {/* ── 1. What they got wrong ─────────────────────────────────────── */}
      <Section n="1" title="What they got wrong">
        {wrong.length === 0 ? (
          <p className="text-[13px] text-stone-600">
            Nothing. Every determination the paper marks itself is right — {auto.max} of {auto.max}.
          </p>
        ) : (
          <div className="space-y-2.5">
            {wrong.map((i) => {
              const reason = why.get(i.k);
              return (
                <div key={i.k} className="border-l-[3px] border-red-300 pl-3">
                  <p className="text-[13px] text-stone-800">
                    <span className="font-mono text-[11.5px] text-stone-500">{i.k}</span>{" "}
                    <span className="font-medium">
                      {i.got ? `said “${i.got}”` : "left blank"}
                    </span>
                    {" · expected "}
                    <span className="font-medium">{i.accept.join(" / ")}</span>
                  </p>
                  {reason && <p className="mt-0.5 text-[12px] leading-relaxed text-stone-600">{reason.why}</p>}
                </div>
              );
            })}
          </div>
        )}
        {auto.blank > 0 && (
          <p className="mt-2 text-[12px] text-stone-500">
            {auto.blank} of {auto.items.length} left blank — ran out of time, or would not commit.
          </p>
        )}
      </Section>

      {/* ── 2. What they wrote ─────────────────────────────────────────── */}
      <Section n="2" title="What they wrote">
        {written.length === 0 ? (
          <p className="text-[13px] text-stone-500">Nothing written yet.</p>
        ) : (
          <div className="space-y-4">
            {written.map((group) => (
              <div key={group.title}>
                <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-stone-400">
                  {group.title}
                </p>
                <div className="space-y-1.5">
                  {group.rows.map((r, n) => (
                    <div key={n} className="text-[13px] leading-relaxed">
                      <span className="text-stone-500">{r.label}: </span>
                      {r.value.trim() ? (
                        <span className="text-stone-800">{r.value}</span>
                      ) : (
                        <span className="text-stone-300">—</span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </Section>

      {/* ── 3. Ask them ────────────────────────────────────────────────── */}
      <Section n="3" title="Ask them">
        <ol className="ml-4 list-decimal space-y-1.5 text-[13px] leading-relaxed text-stone-700">
          {wrong.slice(0, 3).map((i) => (
            <li key={i.k}>
              <span className="font-mono text-[11.5px] text-stone-500">{i.k}</span> — they{" "}
              {i.got ? `chose “${i.got}”` : "left it blank"}. Talk me through it.
            </li>
          ))}
          {written
            .flatMap((g) => g.rows.filter((r) => !r.value.trim()).map((r) => ({ g: g.title, r })))
            .slice(0, 2)
            .map((x, n) => (
              <li key={`blank-${n}`}>
                {x.g} — “{x.r.label}” is empty. What would you have written?
              </li>
            ))}
          <li>
            Which of these requests would you do first on Monday morning, and which would you leave
            until Friday?
          </li>
        </ol>
        <p className="mt-3 text-[12px] text-stone-500">
          Run the live exercise before these questions, while they are fresh — twenty minutes, their
          own AI account, the household extract. The brief and its answers are in the private
          assessment repo at <span className="font-mono text-[11.5px]">docs/live-exercise.md</span>.
        </p>
      </Section>

      <p className="mt-6 border-t border-stone-200 pt-3 text-[11px] text-stone-400">
        Paper revised {loadedPaper.revised}
        {loadedPaper.sourceSha ? ` · ${loadedPaper.sourceSha}` : ""}
        {scheme ? ` · scheme revised ${loadedScheme.ok ? loadedScheme.revised : "—"}` : " · no marking scheme loaded"}
        {" · the written parts are not marked here — use the console."}
      </p>

      <div className="mt-4 print:hidden">
        <Link
          href={`/recruitment/assessment/review/${sub.id}`}
          className="text-[12px] text-stone-500 hover:text-stone-900"
        >
          Open the full console to mark Parts 2, 3 and 5 →
        </Link>
      </div>
    </Shell>
  );
}

/** Every written (non-automatic) answer, grouped by the part it belongs to. */
function writtenAnswers(
  paper: Paper,
  a: Record<string, string>,
): { title: string; rows: { label: string; value: string }[] }[] {
  const out: { title: string; rows: { label: string; value: string }[] }[] = [];
  for (const part of paper.parts) {
    const rows: { label: string; value: string }[] = [];
    for (const b of part.blocks) {
      if (b.kind === "repeat") {
        for (let i = 1; i <= b.count; i++) {
          for (const f of repeatFields(b, i)) rows.push({ label: `${b.itemLabel} ${i} · ${f.label}`, value: a[f.k] ?? "" });
        }
      } else if (b.kind === "fields") {
        for (const f of b.fields) rows.push({ label: f.label, value: a[f.k] ?? "" });
      } else if (b.kind === "tickets") {
        // The dropdowns are marked above; only the lines a human must read.
        const prose = b.fields.filter((f) => f.kind !== "select");
        for (const t of b.tickets) {
          for (const f of prose) rows.push({ label: `${t.id} · ${f.label}`, value: a[ticketFieldKey(t.id, f.k)] ?? "" });
        }
      }
    }
    if (rows.length) out.push({ title: `${part.n} — ${part.title}`, rows });
  }
  return out;
}

function Section({ n, title, children }: { n: string; title: string; children: React.ReactNode }) {
  return (
    <section className="mt-5 break-inside-avoid">
      <h2 className="mb-2 text-[14px] font-semibold text-stone-900">
        <span className="mr-1.5 text-stone-400">{n}</span>
        {title}
      </h2>
      {children}
    </section>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-white">
      <div className="mx-auto max-w-3xl px-6 py-8 print:px-0 print:py-0">
        <Link
          href="/recruitment/assessment/review"
          className="mb-4 inline-flex items-center gap-1 text-[12px] text-stone-500 hover:text-stone-800 print:hidden"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          All submissions
        </Link>
        {children}
      </div>
    </div>
  );
}
