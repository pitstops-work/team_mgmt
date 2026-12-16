"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Check, Loader2, Send, FileText, KeyRound, Clock } from "lucide-react";
import { signOut } from "next-auth/react";
import { SurfaceProvider } from "@/components/rbac/RbacProviders";
import { fetchJson, describeFetchError } from "@/lib/fetchJson";
import PaperMarkdown from "./PaperMarkdown";
import InlineMd from "./InlineMd";
import {
  OPENED_KEY,
  allFieldKeys,
  repeatFields,
  ticketFieldKey,
  type Paper,
  type PaperBlock,
  type PaperField,
  type PaperPart,
} from "@/lib/assessment/paperTypes";

/**
 * The candidate paper, and the only page an `assessment-candidate` can reach.
 *
 * NOTE WHAT IS NOT IMPORTED HERE. This component has no access to the marking
 * scheme — not the module, not a prop, not a fetch. `lib/assessment/scheme.ts`
 * is `server-only`, so importing it from this file would fail the build rather
 * than ship the answer key in a chunk. That is the whole reason the assessment
 * moved out of the artifact.
 *
 * The paper itself arrives as a prop. It is loaded server-side from a database
 * row (see lib/assessment/paper.ts) rather than imported, so a revision needs
 * no deploy — and the prop's type is `Paper`, which by construction carries no
 * weights, no hire bands and no objective answers, only what a candidate may
 * read. Two of the five parts are marked against a fixed answer; those answers
 * live in `Marking`, which this file cannot name.
 *
 * Each part renders from its own `blocks`, so the paper's SHAPE is data too: a
 * revision may turn nine requests into five, or an eight-point design question
 * into three boxes, without touching this component.
 *
 * Answers are held in component state, autosaved as a draft after 900ms of
 * quiet, and submitted explicitly or by the clock. The server resolves the
 * submission from the session: there is no submission id on the wire, so a
 * candidate cannot write to anyone else's paper — and the server, not this
 * countdown, is what actually closes the window.
 */

type Answers = Record<string, string>;

function mmss(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export default function PaperClient({
  paper,
  endsAt,
  initialAnswers,
  initialStatus,
  initialSubmittedAt,
  candidateName,
  readOnly = false,
}: {
  paper: Paper;
  /** When the server will stop accepting writes. Null in the panel's preview. */
  endsAt: string | null;
  initialAnswers: Answers;
  initialStatus: string;
  initialSubmittedAt: string | null;
  candidateName: string;
  /** Reviewer preview: renders the paper with the inputs disabled and no saving. */
  readOnly?: boolean;
}) {
  const [answers, setAnswers] = useState<Answers>(initialAnswers);
  const [status, setStatus] = useState(initialStatus);
  const [submittedAt, setSubmittedAt] = useState(initialSubmittedAt);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [opened, setOpened] = useState(() => Boolean(initialAnswers[OPENED_KEY]));

  const deadline = useMemo(() => (endsAt ? new Date(endsAt).getTime() : null), [endsAt]);
  const [left, setLeft] = useState<number | null>(() => (deadline ? deadline - Date.now() : null));
  const closed = left !== null && left <= 0;
  const locked = readOnly || closed;

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(answers);
  latest.current = answers;

  const save = useCallback(async () => {
    if (readOnly) return;
    setSaveState("saving");
    try {
      await fetchJson("/api/assessment/submission", { method: "PUT", json: { answers: latest.current } });
      setSaveState("saved");
      setError(null);
    } catch (e) {
      setSaveState("error");
      setError(describeFetchError(e, "Could not save your answers."));
    }
  }, [readOnly]);

  const queueSave = useCallback(() => {
    if (locked) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(save, 900);
  }, [save, locked]);

  const submit = useCallback(
    async (byClock = false) => {
      if (readOnly) return;
      setSubmitting(true);
      if (!byClock) setError(null);
      try {
        if (timer.current) clearTimeout(timer.current);
        const res = await fetchJson<{ status: string; submittedAt: string }>(
          "/api/assessment/submission",
          { method: "POST", json: { answers: latest.current } },
        );
        setStatus(res.status);
        setSubmittedAt(res.submittedAt);
        setSaveState("saved");
      } catch (e) {
        setError(describeFetchError(e, "Could not submit."));
      } finally {
        setSubmitting(false);
      }
    },
    [readOnly],
  );

  // The clock. The server refuses writes past the deadline whatever this says,
  // so this exists to tell the candidate where they are and to get their last
  // sentence in — not to enforce anything.
  const fired = useRef(false);
  useEffect(() => {
    if (deadline === null) return;
    const tick = () => {
      const remaining = deadline - Date.now();
      setLeft(remaining);
      if (remaining <= 0 && !fired.current) {
        fired.current = true;
        // One last submit, so a paper that ran out of time arrives as submitted
        // rather than as an abandoned draft. If it fails, the server has already
        // flipped it on its own.
        void submit(true);
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [deadline, submit]);

  // Warn on leaving with an unflushed edit. Deliberately NOT a sendBeacon:
  // sendBeacon can only POST, POST on this route means "submit to the panel",
  // and a tab close that silently submits an unfinished paper is far worse than
  // losing a half-typed sentence.
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (locked || !timer.current) return;
      e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [locked]);

  function set(k: string, v: string) {
    setAnswers((prev) => ({ ...prev, [k]: v }));
    queueSave();
  }

  function openGate(afterId: string) {
    setOpened(true);
    setAnswers((prev) => ({ ...prev, [OPENED_KEY]: "1" }));
    queueSave();
    requestAnimationFrame(() => document.getElementById(afterId)?.scrollIntoView({ behavior: "smooth" }));
  }

  const fieldKeys = useMemo(() => allFieldKeys(paper), [paper]);
  const filled = useMemo(
    () => fieldKeys.filter((k) => (answers[k] ?? "").trim().length > 0).length,
    [answers, fieldKeys],
  );
  const pct = fieldKeys.length ? Math.round((filled / fieldKeys.length) * 100) : 0;

  const field = (f: PaperField) => (
    <Field key={f.k} f={f} value={answers[f.k] ?? ""} onChange={(v) => set(f.k, v)} disabled={locked} />
  );

  const block = (b: PaperBlock, i: number) => {
    switch (b.kind) {
      case "statements":
        return (
          <div key={i} className="mt-4 space-y-2">
            {b.statements.map((s, n) => (
              <div
                key={s.k}
                className="rounded-lg border border-stone-200 bg-white p-4 sm:flex sm:items-start sm:gap-4"
              >
                <p className="flex-1 text-[13.5px] leading-relaxed text-stone-700">
                  <span className="mr-1.5 font-semibold text-stone-400">{n + 1}</span>
                  <InlineMd>{s.text}</InlineMd>
                </p>
                <select
                  id={s.k}
                  aria-label={`Answer for statement ${n + 1}`}
                  className="mt-2 w-full shrink-0 rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-[13px] text-stone-800 outline-none focus:border-stone-500 disabled:bg-stone-50 disabled:text-stone-500 sm:mt-0 sm:w-52"
                  value={answers[s.k] ?? ""}
                  onChange={(e) => set(s.k, e.target.value)}
                  disabled={locked}
                >
                  <option value="">— choose —</option>
                  {b.opts.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        );

      case "repeat":
        return (
          <div key={i} className="mt-4 space-y-4">
            {Array.from({ length: b.count }, (_, n) => n + 1).map((n) => (
              <div key={n} className="rounded-lg border border-stone-200 bg-white p-4">
                <p className="mb-3 text-[11px] font-semibold uppercase tracking-wide text-stone-400">
                  {b.itemLabel} {n}
                </p>
                <div className="space-y-3">{repeatFields(b, n).map(field)}</div>
              </div>
            ))}
          </div>
        );

      case "tickets":
        return (
          <div key={i} className="mt-4 space-y-5">
            {b.tickets.map((t) => (
              <div key={t.id} className="rounded-lg border border-stone-200 bg-white">
                <div className="flex flex-wrap items-center gap-2 border-b border-stone-200 px-4 py-2.5">
                  <span className="font-mono text-[12px] font-semibold text-stone-800">{t.id}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide ${
                      t.pri === "Urgent" ? "bg-red-50 text-red-700" : "bg-stone-100 text-stone-500"
                    }`}
                  >
                    {t.pri}
                  </span>
                </div>
                <div className="px-4 py-3">
                  <p className="text-[12px] text-stone-500">
                    <span className="font-semibold text-stone-600">From</span> {t.from}
                  </p>
                  <p className="mt-1 text-[14px] font-semibold text-stone-900">{t.subject}</p>
                  <div className="mt-2 border-l-[3px] border-stone-200 pl-3">
                    {t.body.map((para, n) => (
                      <p key={n} className="mb-2 text-[13.5px] leading-relaxed text-stone-700 last:mb-0">
                        {para}
                      </p>
                    ))}
                  </div>
                </div>
                <div className="border-t border-stone-200 bg-stone-50/60 px-4 py-3">
                  <p className="mb-3 text-[11px] font-semibold uppercase tracking-wide text-stone-400">
                    Response · {t.id}
                  </p>
                  <div className="space-y-3">
                    {b.fields.map((f) => field({ ...f, k: ticketFieldKey(t.id, f.k) }))}
                  </div>
                </div>
              </div>
            ))}
          </div>
        );

      case "fields":
        return (
          <div key={i} className="mt-4 space-y-3 rounded-lg border border-stone-200 bg-white p-4">
            {b.fields.map(field)}
          </div>
        );
    }
  };

  const part = (p: PaperPart) => (
    <section key={p.id} id={p.id} className="mt-10 border-t border-stone-200 pt-6">
      <PaperMarkdown>{p.intro}</PaperMarkdown>
      {p.blocks.map(block)}
    </section>
  );

  // A gated part, and everything after it, stays hidden until the candidate says
  // they have finished the part before — so the briefing is answered against the
  // briefing rather than against the requests.
  const gateAt = paper.parts.findIndex((p) => p.gate);
  const hideFrom = !opened && !readOnly && gateAt >= 0 ? gateAt : paper.parts.length;
  const gate = hideFrom < paper.parts.length ? paper.parts[hideFrom].gate : undefined;

  return (
    <SurfaceProvider id="assessment.paper">
      <div className="min-h-screen bg-stone-50">
        {/* Sticky status bar: clock, progress, save state, submit. */}
        <div className="sticky top-0 z-20 border-b border-stone-200 bg-white/95 backdrop-blur">
          <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-3 px-5 py-2.5">
            <FileText className="h-4 w-4 shrink-0 text-stone-400" />
            <p className="min-w-0 flex-1 truncate text-[13px] font-medium text-stone-800">
              Product Custodian — written assessment
            </p>
            {left !== null && (
              <span
                className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[12.5px] font-semibold tabular-nums ${
                  closed
                    ? "bg-stone-200 text-stone-600"
                    : left < 5 * 60_000
                      ? "bg-red-50 text-red-700"
                      : "bg-stone-100 text-stone-700"
                }`}
                title="Time remaining in this sitting"
              >
                <Clock className="h-3.5 w-3.5" />
                {closed ? "Time is up" : mmss(left)}
              </span>
            )}
            <div className="flex items-center gap-2">
              <div className="h-1.5 w-20 overflow-hidden rounded-full bg-stone-200">
                <div className="h-full rounded-full bg-stone-700 transition-all" style={{ width: `${pct}%` }} />
              </div>
              <span className="tabular-nums text-[11px] text-stone-500">
                {filled}/{fieldKeys.length}
              </span>
            </div>
            {!readOnly && (
              <>
                <span className="text-[11px] text-stone-400">
                  {saveState === "saving" && "Saving…"}
                  {saveState === "saved" && "Saved"}
                  {saveState === "error" && "Not saved"}
                </span>
                <button
                  type="button"
                  onClick={() => submit()}
                  disabled={submitting || closed}
                  className="inline-flex items-center gap-1.5 rounded-md bg-stone-900 px-3 py-1.5 text-[12px] font-medium text-white hover:bg-stone-800 disabled:opacity-50"
                >
                  {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                  {status === "submitted" ? "Submit again" : "Submit to the panel"}
                </button>
              </>
            )}
            {readOnly && (
              <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[11px] text-stone-500">preview</span>
            )}
          </div>
          {/* A candidate has no sidebar and no nav — this strip is the only way
              out of the page. Without it they cannot change the password the
              panel set them, and cannot sign out at all. */}
          {!readOnly && (
            <div className="mx-auto flex max-w-3xl items-center gap-3 px-5 pb-2 text-[11px] text-stone-400">
              <Link href="/settings" className="inline-flex items-center gap-1 hover:text-stone-600">
                <KeyRound className="h-3 w-3" />
                Change password
              </Link>
              <span className="text-stone-300">·</span>
              <button type="button" onClick={() => signOut({ callbackUrl: "/login" })} className="hover:text-stone-600">
                Sign out
              </button>
            </div>
          )}
          {error && <p className="mx-auto max-w-3xl px-5 pb-2 text-[12px] text-red-700">{error}</p>}
        </div>

        <div className="mx-auto max-w-3xl px-5 py-8">
          <header className="mb-8 border-b border-stone-200 pb-6">
            <p className="text-[11px] uppercase tracking-wide text-stone-400">Assessment exercise</p>
            <h1 className="mt-1 text-2xl font-semibold text-stone-900">
              Product Custodian, Central Management Information System
            </h1>
            <p className="mt-1 text-sm text-stone-500">Dignified Life Urban Programme</p>
            <dl className="mt-4 grid gap-x-6 gap-y-1 text-[13px] text-stone-600 sm:grid-cols-2">
              {paper.facts.map((f) => (
                <Row key={f.k} k={f.k} v={f.v} />
              ))}
            </dl>
            {candidateName && (
              <p className="mt-4 text-[12px] text-stone-500">
                Signed in as <span className="font-medium text-stone-700">{candidateName}</span>. Your answers save
                themselves as you type.
                {submittedAt && (
                  <>
                    {" "}
                    <span className="inline-flex items-center gap-1 text-emerald-700">
                      <Check className="h-3 w-3" />
                      Submitted {submittedAt.slice(0, 16).replace("T", " ")}
                    </span>
                    .
                  </>
                )}
              </p>
            )}
          </header>

          {closed && (
            <div className="mb-6 rounded-lg border border-stone-300 bg-white p-4">
              <h2 className="text-[15px] font-semibold text-stone-900">Time is up</h2>
              <p className="mt-1 text-[13px] leading-relaxed text-stone-600">
                The sitting is over and the paper is now closed. Everything you wrote was saved as you
                typed and has gone to the panel. You may close this tab.
              </p>
            </div>
          )}

          <PaperMarkdown>{paper.briefing}</PaperMarkdown>

          {paper.parts.slice(0, hideFrom).map(part)}

          {gate ? (
            <div className="mt-8 rounded-lg border border-stone-300 bg-white p-5">
              <h4 className="text-[15px] font-semibold text-stone-900">{gate.heading}</h4>
              <p className="mt-1 text-[13px] leading-relaxed text-stone-600">{gate.body}</p>
              <button
                type="button"
                onClick={() => openGate(paper.parts[hideFrom].id)}
                disabled={closed}
                className="mt-3 rounded-md bg-stone-900 px-3 py-1.5 text-[12px] font-medium text-white hover:bg-stone-800 disabled:opacity-50"
              >
                {gate.button}
              </button>
            </div>
          ) : (
            <>
              {paper.parts.slice(hideFrom).map(part)}

              <div className="mt-8 border-t border-stone-200 pt-6">
                <PaperMarkdown>{paper.closing}</PaperMarkdown>
              </div>

              {!readOnly && !closed && (
                <div className="mt-6 flex flex-wrap items-center gap-3 rounded-lg border border-stone-200 bg-white p-4">
                  <button
                    type="button"
                    onClick={() => submit()}
                    disabled={submitting}
                    className="inline-flex items-center gap-1.5 rounded-md bg-stone-900 px-4 py-2 text-[13px] font-medium text-white hover:bg-stone-800 disabled:opacity-50"
                  >
                    {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                    {status === "submitted" ? "Submit again" : "Submit to the panel"}
                  </button>
                  <p className="text-[12px] text-stone-500">
                    {status === "submitted"
                      ? "Already submitted. You may keep editing until the time runs out; submitting again replaces what the panel sees."
                      : "Press this when you are finished. If the time runs out first, what you have written is submitted for you."}
                  </p>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </SurfaceProvider>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex gap-2">
      <dt className="shrink-0 font-medium text-stone-500">{k}</dt>
      <dd>{v}</dd>
    </div>
  );
}

function Field({
  f,
  value,
  onChange,
  disabled,
}: {
  f: PaperField;
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  const base =
    "mt-1 w-full rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-[13.5px] text-stone-800 outline-none focus:border-stone-500 disabled:bg-stone-50 disabled:text-stone-500";
  return (
    <div>
      <label className="block text-[12.5px] font-medium text-stone-700" htmlFor={f.k}>
        {f.label}
        {f.hint && <span className="mt-0.5 block text-[11.5px] font-normal text-stone-400">{f.hint}</span>}
      </label>
      {f.kind === "select" ? (
        <select id={f.k} className={base} value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled}>
          <option value="">— choose —</option>
          {(f.opts ?? []).map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      ) : f.kind === "text" ? (
        <input
          id={f.k}
          type="text"
          className={base}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
        />
      ) : (
        <textarea
          id={f.k}
          className={`${base} resize-y leading-relaxed`}
          style={{ minHeight: f.tall ? "9rem" : "4.25rem" }}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
        />
      )}
    </div>
  );
}
