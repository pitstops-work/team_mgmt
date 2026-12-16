"use client";

import { useMemo, useState } from "react";
import { Loader2, Save } from "lucide-react";
import { SurfaceProvider } from "@/components/rbac/RbacProviders";
import { fetchJson, describeFetchError } from "@/lib/fetchJson";
import {
  p1Fields,
  ticketFieldKey,
  totalMaxOf,
  type Marking,
  type Paper,
  type PartId,
} from "@/lib/assessment/paperTypes";
import { bandOf, clampPartScore, totalOf, type ScoreShape } from "@/lib/assessment/submissions";
import { BAND_TONE } from "../../bandTone";

/**
 * The reviewer console: one submission, the candidate's answers on the left and
 * the marking scheme for that exact part on the right, a score box per part,
 * the six automatic rejects and five positive signals as checkboxes, and a live
 * total and band.
 *
 * The scheme arrives as already-flattened labelled paragraphs (see the server
 * page). It only ever renders for a user holding `assessment.read`; `scheme` is
 * null when none is loaded, and the console still works so a panel member is
 * never blocked from recording a mark.
 *
 * `paper` supplies the questions and field labels, `marking` the weights and
 * the bands — both loaded server-side, so a reweighted or reworded paper
 * changes this screen without a deploy. Unlike the candidate's view, this one
 * is given `marking`: a reviewer is meant to see the weights.
 */

export type KeyFragment = { label: string; text: string };

export type PartKey = {
  id: PartId;
  frags: KeyFragment[];
  bands: { label: string; range: string; body: string }[];
  /** p2 only: the scheme entry per request. */
  tickets?: { id: string; title: string; frags: KeyFragment[] }[];
};

export type SchemeView = {
  preamble: string;
  rejects: string[];
  overrides: string[];
  overrideNote: string;
  parts: PartKey[];
  revised: string;
  source: string;
  sourceSha: string | null;
};

/**
 * The scheme's strings carry inline Markdown — `**bold**`, `*italic*`,
 * `` `code` ``. Rendered by splitting on the markers and emitting elements, so
 * no scheme string is ever fed to dangerouslySetInnerHTML. Candidate answers do
 * NOT go through this: they are plain text and stay plain text.
 */
function InlineMd({ children }: { children: string }) {
  const parts = useMemo(() => {
    const out: React.ReactNode[] = [];
    const re = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
    let last = 0;
    let m: RegExpExecArray | null;
    let i = 0;
    while ((m = re.exec(children))) {
      if (m.index > last) out.push(children.slice(last, m.index));
      const tok = m[0];
      if (tok.startsWith("**")) out.push(<strong key={i++} className="font-semibold text-stone-900">{tok.slice(2, -2)}</strong>);
      else if (tok.startsWith("`")) out.push(<code key={i++} className="rounded bg-stone-200/70 px-1 font-mono text-[11.5px]">{tok.slice(1, -1)}</code>);
      else out.push(<em key={i++} className="italic">{tok.slice(1, -1)}</em>);
      last = m.index + tok.length;
    }
    if (last < children.length) out.push(children.slice(last));
    return out;
  }, [children]);
  return <>{parts}</>;
}

export default function ReviewClient({
  paper,
  marking,
  submissionId,
  candidate,
  email,
  status,
  submittedAt,
  answers,
  initialScore,
  lastReviewer,
  lastSavedAt,
  scheme,
  canScore,
}: {
  paper: Paper;
  marking: Marking;
  submissionId: string;
  candidate: string;
  email: string;
  status: string;
  submittedAt: string | null;
  answers: Record<string, string>;
  initialScore: ScoreShape;
  lastReviewer: string | null;
  lastSavedAt: string | null;
  scheme: SchemeView | null;
  canScore: boolean;
}) {
  const [score, setScore] = useState<ScoreShape>(initialScore);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState(lastSavedAt);
  const [error, setError] = useState<string | null>(null);

  const total = totalOf(score);
  const band = bandOf(score, marking.hireBands);
  const totalMax = totalMaxOf(marking);
  const byId = useMemo(
    () => new Map((scheme?.parts ?? []).map((p) => [p.id, p])),
    [scheme],
  );

  function setPart(id: PartId, raw: string) {
    setScore((s) => ({ ...s, [id]: clampPartScore(marking, id, raw) }));
  }
  function setNote(id: PartId, v: string) {
    setScore((s) => ({ ...s, notes: { ...s.notes, [id]: v } }));
  }
  function toggle(list: "rejects" | "overrides", i: number) {
    setScore((s) => {
      const has = s[list].includes(i);
      return { ...s, [list]: has ? s[list].filter((x) => x !== i) : [...s[list], i].sort((a, b) => a - b) };
    });
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const res = await fetchJson<{ savedAt: string }>(`/api/assessment/submissions/${submissionId}/score`, {
        method: "PUT",
        json: {
          p1: score.p1,
          p2: score.p2,
          p3: score.p3,
          p4: score.p4,
          p5: score.p5,
          rejects: score.rejects,
          overrides: score.overrides,
          notes: score.notes,
        },
      });
      setSavedAt(res.savedAt);
    } catch (e) {
      setError(describeFetchError(e, "Could not save the score."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <SurfaceProvider id="assessment.review">
      <div className="mt-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-stone-900">{candidate}</h1>
            <p className="mt-0.5 text-[12.5px] text-stone-500">
              {email} ·{" "}
              {status === "submitted"
                ? `submitted ${submittedAt?.slice(0, 10) ?? "—"}`
                : "still a draft — the candidate has not pressed Submit"}
              {lastReviewer && ` · last marked by ${lastReviewer}`}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div className="text-right">
              <p className="text-[11px] uppercase tracking-wide text-stone-400">Total</p>
              <p className="tabular-nums text-xl font-semibold text-stone-900">
                {total === null ? "—" : total} <span className="text-[13px] font-normal text-stone-400">/ {totalMax}</span>
              </p>
            </div>
            <span className={`rounded-full px-2.5 py-1 text-[12px] font-medium ${BAND_TONE[band.tone]}`}>
              {band.label}
            </span>
            {canScore && (
              <button
                type="button"
                onClick={save}
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-md bg-stone-900 px-3 py-1.5 text-[12px] font-medium text-white hover:bg-stone-800 disabled:opacity-50"
              >
                {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                Save score
              </button>
            )}
          </div>
        </div>
        {error && <p className="mt-2 text-[12px] text-red-700">{error}</p>}
        {savedAt && !error && (
          <p className="mt-1 text-[11.5px] text-stone-400">Saved {savedAt.slice(0, 16).replace("T", " ")}</p>
        )}
        {score.rejects.length > 0 && (
          <p className="mt-3 rounded-md bg-stone-800 px-3 py-2 text-[12.5px] text-white">
            An automatic reject is ticked. The total does not apply.
          </p>
        )}

        {scheme && (
          <>
            <Card title="Before you mark">
              <p className="text-[13px] leading-relaxed text-stone-700">
                <InlineMd>{scheme.preamble}</InlineMd>
              </p>
              <p className="mt-2 text-[11px] text-stone-400">
                Scheme revised {scheme.revised} · loaded from {scheme.source}
                {scheme.sourceSha ? ` · ${scheme.sourceSha}` : ""}
              </p>
            </Card>

            <Card title="Automatic rejects — tick any that apply">
              <div className="space-y-1.5">
                {scheme.rejects.map((txt, i) => (
                  <Tick
                    key={i}
                    checked={score.rejects.includes(i)}
                    onChange={() => toggle("rejects", i)}
                    disabled={!canScore}
                  >
                    <InlineMd>{txt}</InlineMd>
                  </Tick>
                ))}
              </div>
            </Card>

            <Card title="Positive signals">
              <p className="mb-2 text-[12px] text-stone-500">
                <InlineMd>{scheme.overrideNote}</InlineMd>
              </p>
              <div className="space-y-1.5">
                {scheme.overrides.map((txt, i) => (
                  <Tick
                    key={i}
                    checked={score.overrides.includes(i)}
                    onChange={() => toggle("overrides", i)}
                    disabled={!canScore}
                  >
                    <InlineMd>{txt}</InlineMd>
                  </Tick>
                ))}
              </div>
            </Card>
          </>
        )}

        {marking.parts.map((p) => {
          const k = byId.get(p.id);
          return (
            <section key={p.id} className="mt-6 rounded-lg border border-stone-200 bg-white">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 px-4 py-2.5">
                <h2 className="text-[15px] font-semibold text-stone-900">
                  {p.n} — {p.title}
                </h2>
                <span className="text-[11px] text-stone-400">weight {p.max}</span>
              </div>

              <div className="px-4 py-4">
                {p.id === "p2" ? (
                  <div className="space-y-5">
                    {paper.tickets.map((t) => {
                      const kt = k?.tickets?.find((x) => x.id === t.id);
                      return (
                        <div key={t.id}>
                          <p className="mb-1.5 text-[12px] font-semibold text-stone-600">
                            {t.id} — {kt?.title || t.subject}
                          </p>
                          <Split
                            answer={paper.ticketFields.map((f) => ({
                              label: f.label,
                              value: answers[ticketFieldKey(t.id, f.k)],
                            }))}
                            frags={kt?.frags ?? []}
                          />
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <Split answer={answerRows(paper, p.id, answers)} frags={k?.frags ?? []} />
                )}

                {k && k.bands.length > 0 && (
                  <div className="mt-4 rounded-md border border-stone-200 bg-stone-50 p-3">
                    <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-stone-400">Bands</p>
                    {k.bands.map((b) => (
                      <div key={b.label} className="mb-2 last:mb-0">
                        <p className="text-[12.5px] font-semibold text-stone-800">
                          {b.label} ({b.range})
                        </p>
                        <p className="text-[12.5px] leading-relaxed text-stone-600">
                          <InlineMd>{b.body}</InlineMd>
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                <div className="mt-4 flex flex-wrap items-start gap-3 border-t border-stone-200 pt-3">
                  <label className="flex items-center gap-2 text-[12px] font-medium text-stone-700">
                    Score
                    <input
                      type="number"
                      min={0}
                      max={p.max}
                      step={1}
                      value={score[p.id] ?? ""}
                      disabled={!canScore}
                      onChange={(e) => setPart(p.id, e.target.value)}
                      className="w-16 rounded-md border border-stone-300 px-2 py-1 text-right tabular-nums outline-none focus:border-stone-500 disabled:bg-stone-50"
                    />
                    <span className="text-stone-400">/ {p.max}</span>
                  </label>
                  <textarea
                    placeholder={
                      p.id === "p4"
                        ? "Part 4 is conducted live with the panel — this note is the only record of it."
                        : "Note for the panel"
                    }
                    value={score.notes[p.id] ?? ""}
                    disabled={!canScore}
                    onChange={(e) => setNote(p.id, e.target.value)}
                    className="min-h-[3.5rem] flex-1 resize-y rounded-md border border-stone-300 px-2.5 py-1.5 text-[12.5px] outline-none focus:border-stone-500 disabled:bg-stone-50"
                  />
                </div>
              </div>
            </section>
          );
        })}

        {canScore && (
          <div className="mt-6 flex items-center gap-3">
            <button
              type="button"
              onClick={save}
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-md bg-stone-900 px-4 py-2 text-[13px] font-medium text-white hover:bg-stone-800 disabled:opacity-50"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Save score
            </button>
            <span className="text-[12px] text-stone-500">
              Total {total === null ? "—" : total} / {totalMax} · {band.label}
            </span>
          </div>
        )}
      </div>
    </SurfaceProvider>
  );
}

/** The candidate's answers for a non-Part-2 part, in paper order. */
function answerRows(paper: Paper, id: PartId, a: Record<string, string>): { label: string; value?: string }[] {
  if (id === "p1") {
    const rows: { label: string; value?: string }[] = [];
    for (let i = 1; i <= paper.p1FindingCount; i++) {
      const fs = p1Fields(paper, i);
      if (!fs.some((f) => (a[f.k] ?? "").trim())) continue;
      rows.push({ label: `Finding ${i} · what is unsettled`, value: a[fs[0].k] });
      rows.push({ label: "· who would answer it", value: a[fs[1].k] });
      rows.push({ label: "· risk to Delhi", value: a[fs[2].k] });
    }
    return rows.length ? rows : [{ label: "Findings", value: "" }];
  }
  if (id === "p3") return paper.part3Fields.map((f) => ({ label: f.label, value: a[f.k] }));
  if (id === "p5") return paper.part5Fields.map((f) => ({ label: f.label, value: a[f.k] }));
  return [
    {
      label: "Transcript and ten-line test note",
      value: "Conducted live with the panel — nothing is submitted here.",
    },
  ];
}

function Split({
  answer,
  frags,
}: {
  answer: { label: string; value?: string }[];
  frags: KeyFragment[];
}) {
  const anything = answer.some((r) => (r.value ?? "").trim());
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <div className="rounded-md border border-stone-200 p-3">
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-stone-400">Candidate</p>
        {answer.map((r, i) => (
          <div key={i} className="mb-2 last:mb-0">
            <p className="text-[11.5px] font-medium text-stone-500">{r.label}</p>
            {(r.value ?? "").trim() ? (
              <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-stone-800">{r.value}</p>
            ) : (
              <p className="text-[12.5px] italic text-stone-400">— left blank</p>
            )}
          </div>
        ))}
        {!anything && <p className="mt-1 text-[12.5px] italic text-stone-400">Nothing submitted for this part.</p>}
      </div>
      <div className="rounded-md border border-stone-200 bg-stone-50 p-3">
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-stone-400">Marking scheme</p>
        {frags.length === 0 ? (
          <p className="text-[12.5px] italic text-stone-400">Not loaded.</p>
        ) : (
          frags.map((f, i) => (
            <div key={i} className="mb-2 last:mb-0">
              <p className="text-[12px] font-semibold text-stone-800">
                <InlineMd>{f.label}</InlineMd>
              </p>
              <p className="text-[12.5px] leading-relaxed text-stone-600">
                <InlineMd>{f.text}</InlineMd>
              </p>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mt-4 rounded-lg border border-stone-200 bg-white p-4">
      <h3 className="mb-2 text-[13px] font-semibold text-stone-900">{title}</h3>
      {children}
    </div>
  );
}

function Tick({
  checked,
  onChange,
  disabled,
  children,
}: {
  checked: boolean;
  onChange: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-2 text-[12.5px] leading-relaxed text-stone-700">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={onChange}
        className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-stone-800"
      />
      <span>{children}</span>
    </label>
  );
}
