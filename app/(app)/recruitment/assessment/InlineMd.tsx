"use client";

import { useMemo } from "react";

/**
 * Inline Markdown — `**bold**`, `*italic*`, `` `code` `` — rendered by splitting
 * on the markers and emitting elements, so no string is ever fed to
 * dangerouslySetInnerHTML.
 *
 * Used for two kinds of text, both of them ours: the marking scheme's strings on
 * the review screens, and the paper's own statement text on the candidate's.
 * Candidate ANSWERS do not go through this — they are plain text and stay plain
 * text wherever they are shown.
 */
export default function InlineMd({ children }: { children: string }) {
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
