"use client";

import { useState } from "react";
import Link from "next/link";
import { Clock, Loader2, KeyRound, Play } from "lucide-react";
import { signOut } from "next-auth/react";
import { fetchJson, describeFetchError } from "@/lib/fetchJson";

/**
 * What a candidate sees before the clock starts.
 *
 * NOTE WHAT IS NOT HERE: the paper. The page does not pass it and does not load
 * it into this component's props, so until Start is pressed there is nothing in
 * the payload to read ahead — which is the point of a timed sitting. The paper
 * arrives on the next render, after the server has stamped the start time.
 *
 * Start is irreversible and the candidate is told so. They press it with the
 * invigilator beside them.
 */
export default function StartGate({
  windowMinutes,
  candidateName,
}: {
  windowMinutes: number;
  candidateName: string;
}) {
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    setStarting(true);
    setError(null);
    try {
      await fetchJson("/api/assessment/start", { method: "POST", json: {} });
      // The page is force-dynamic, so a reload is the simplest way to pick up
      // the paper and a clock the server has already started.
      window.location.reload();
    } catch (e) {
      setError(describeFetchError(e, "Could not start the assessment."));
      setStarting(false);
    }
  }

  return (
    <div className="min-h-screen bg-stone-50">
      <div className="mx-auto max-w-xl px-5 py-16">
        <p className="text-[11px] uppercase tracking-wide text-stone-400">Assessment exercise</p>
        <h1 className="mt-1 text-2xl font-semibold text-stone-900">
          Product Custodian, Central Management Information System
        </h1>
        <p className="mt-1 text-sm text-stone-500">Dignified Life Urban Programme</p>

        <div className="mt-8 rounded-lg border border-stone-300 bg-white p-5">
          <div className="flex items-center gap-2 text-stone-800">
            <Clock className="h-4 w-4 text-stone-400" />
            <h2 className="text-[15px] font-semibold">
              {windowMinutes} minutes, from the moment you press Start
            </h2>
          </div>
          <ul className="mt-3 space-y-2 text-[13.5px] leading-relaxed text-stone-600">
            <li>
              The paper appears when you press Start, and not before. Nothing you do here uses
              any of your time.
            </li>
            <li>
              Your answers save themselves as you type. If the time runs out, everything you
              have written goes to the panel — nothing is lost.
            </li>
            <li>
              <span className="font-medium text-stone-800">This cannot be restarted.</span> Press
              Start when the member of staff with you is ready, and not earlier.
            </li>
            <li>
              Use no other application and no AI assistant. Your screen is shared for the
              duration.
            </li>
          </ul>

          <button
            type="button"
            onClick={start}
            disabled={starting}
            className="mt-5 inline-flex items-center gap-2 rounded-md bg-stone-900 px-4 py-2 text-[13px] font-medium text-white hover:bg-stone-800 disabled:opacity-50"
          >
            {starting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            Start the assessment
          </button>
          {error && <p className="mt-3 text-[12px] text-red-700">{error}</p>}
        </div>

        <p className="mt-6 text-[12px] text-stone-500">
          {candidateName && (
            <>
              Signed in as <span className="font-medium text-stone-700">{candidateName}</span>.{" "}
            </>
          )}
          If that is not you, sign out and sign in again before starting.
        </p>
        <div className="mt-2 flex items-center gap-3 text-[11px] text-stone-400">
          <Link href="/settings" className="inline-flex items-center gap-1 hover:text-stone-600">
            <KeyRound className="h-3 w-3" />
            Change password
          </Link>
          <span className="text-stone-300">·</span>
          <button type="button" onClick={() => signOut({ callbackUrl: "/login" })} className="hover:text-stone-600">
            Sign out
          </button>
        </div>
      </div>
    </div>
  );
}
