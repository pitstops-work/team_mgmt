"use client";

import { useMemo, useState } from "react";
import { Loader2, Save } from "lucide-react";
import { SurfaceProvider } from "@/components/rbac/RbacProviders";
import { fetchJson, describeFetchError } from "@/lib/fetchJson";
import {
  partById,
  repeatFields,
  ticketFieldKey,
  ticketsBlockOf,
  totalMaxOf,
  type Marking,
  type Paper,
  type PartId,
} from "@/lib/assessment/paperTypes";
import { bandOf, clampPartScore, totalOf, type ScoreShape } from "@/lib/assessment/submissions";
import InlineMd from "../../InlineMd";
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

export type AutoView = {
  items: { k: string; part: PartId | null; got: string; accept: string[]; ok: boolean; marks: number }[];
  byPart: Partial<Record<PartId, { got: number; max: number; right: number; of: number }>>;
  got: number;
  max: number;
  blank: number;
};

export type PartKey = {
  id: PartId;
  frags: KeyFragment[];
  bands: { label: string; range: string; body: string }[];
  /** For the fixed-answer parts: the answer and why, keyed by answer key. */
  items: { id: string; answer: string; why: string }[];
  /** Only the part that carries the requests: the scheme entry per request. */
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

export default function ReviewClient({
  paper,
  marking,
  submissionId,
  candidate,
  email,
  status,
  submittedAt,
  answers,
  auto,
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
  /** Everything the application marked itself, computed server-side on read. */
  auto: AutoView;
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
                {ticketsBlockOf(partById(paper, p.id)) ? (
                  <div className="space-y-5">
                    {ticketsBlockOf(partById(paper, p.id))!.tickets.map((t) => {
                      const kt = k?.tickets?.find((x) => x.id === t.id);
                      return (
                        <div key={t.id}>
                          <p className="mb-1.5 text-[12px] font-semibold text-stone-600">
                            {t.id} — {kt?.title || t.subject}
                          </p>
                          <Split
                            answer={ticketsBlockOf(partById(paper, p.id))!.fields.map((f) => ({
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

                {(() => {
                  const mine = auto.items.filter((i) => i.part === p.id);
                  if (!mine.length) return null;
                  const tally = auto.byPart[p.id];
                  const why = new Map((k?.items ?? []).map((it) => [it.id, it]));
                  const whole = tally ? tally.max === p.max : false;
                  return (
                    <div className="mt-4 rounded-md border border-stone-300 bg-white">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 px-3 py-2">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">
                          Marked automatically
                        </p>
                        <div className="flex items-center gap-2">
                          <span className="text-[12px] font-semibold tabular-nums text-stone-700">
                            {tally?.got ?? 0}/{tally?.max ?? 0}
                            <span className="ml-1.5 font-normal text-stone-400">
                              ({tally?.right ?? 0} of {tally?.of ?? 0} right)
                            </span>
                          </span>
                          {canScore && whole && score[p.id] !== (tally?.got ?? 0) && (
                            <button
                              type="button"
                              onClick={() => setScore((v) => ({ ...v, [p.id]: tally?.got ?? 0 }))}
                              className="rounded border border-stone-300 px-2 py-0.5 text-[11px] text-stone-600 hover:bg-stone-50"
                            >
                              Use as the score
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="divide-y divide-stone-100">
                        {mine.map((i) => {
                          const reason = why.get(i.k);
                          return (
                            <div key={i.k} className="px-3 py-2">
                              <div className="flex flex-wrap items-baseline gap-2">
                                <span
                                  className={`shrink-0 text-[12px] font-semibold ${i.ok ? "text-emerald-700" : "text-red-700"}`}
                                  aria-label={i.ok ? "correct" : "incorrect"}
                                >
                                  {i.ok ? "✓" : "✗"}
                                </span>
                                <span className="font-mono text-[11.5px] text-stone-500">{i.k}</span>
                                <span className="text-[12.5px] text-stone-800">
                                  {i.got ? i.got : <em className="text-stone-400">nothing chosen</em>}
                                </span>
                                {!i.ok && (
                                  <span className="text-[12px] text-stone-500">
                                    → expected <span className="font-medium text-stone-700">{i.accept.join(" / ")}</span>
                                  </span>
                                )}
                              </div>
                              {reason && (
                                <p className="mt-1 text-[12px] leading-relaxed text-stone-500">
                                  <InlineMd>{reason.why}</InlineMd>
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}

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

/**
 * The candidate's answers for a part, in paper order, built from that part's own
 * blocks.
 *
 * Derived rather than enumerated: the earlier version had a branch per part id
 * ("p1 is five findings, p3 is a field table…"), which meant every revision of
 * the paper silently stopped rendering a part — it would fall through to the
 * default and the reviewer would see a placeholder where the answers should be.
 * Now a part the paper has never had before renders correctly on the first load.
 */
function answerRows(paper: Paper, id: PartId, a: Record<string, string>): { label: string; value?: string }[] {
  const part = partById(paper, id);
  if (!part) return [{ label: "This part is not in the loaded paper", value: "" }];

  const rows: { label: string; value?: string }[] = [];
  for (const b of part.blocks) {
    switch (b.kind) {
      case "statements":
        b.statements.forEach((st, i) => {
          // The statement itself is on the paper, which the reviewer can open;
          // here the key is what matters, because it joins to the scheme's
          // answer and to the automatic mark beside it.
          rows.push({ label: `${i + 1} · ${st.k}`, value: a[st.k] });
        });
        break;
      case "repeat":
        for (let i = 1; i <= b.count; i++) {
          const fs = repeatFields(b, i);
          if (!fs.some((f) => (a[f.k] ?? "").trim())) continue;
          fs.forEach((f, n) => {
            rows.push({ label: n === 0 ? `${b.itemLabel} ${i} · ${f.label}` : `· ${f.label}`, value: a[f.k] });
          });
        }
        break;
      case "fields":
        for (const f of b.fields) rows.push({ label: f.label, value: a[f.k] });
        break;
      case "tickets":
        // Rendered against the scheme request by request, above.
        break;
    }
  }
  return rows.length ? rows : [{ label: "Nothing answered", value: "" }];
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
