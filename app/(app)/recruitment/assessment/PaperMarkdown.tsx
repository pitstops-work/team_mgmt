"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Components } from "react-markdown";

/**
 * Renders the assessment paper's Markdown.
 *
 * Every element is mapped explicitly rather than leaning on `prose` classes:
 * the Tailwind typography plugin is NOT installed in this app (the `prose`
 * classes elsewhere in the codebase are inert), and Tailwind's preflight
 * strips default heading/table styling, so an unmapped renderer produces a wall
 * of identical grey text. The briefing's tables (roles, change categories,
 * bands) carry real content — they have to read as tables.
 */

const components: Components = {
  h2: ({ children }) => (
    <h2 className="mt-8 mb-3 text-lg font-semibold text-stone-900 first:mt-0">{children}</h2>
  ),
  h3: ({ children }) => (
    <h3 className="mt-6 mb-2 text-[15px] font-semibold text-stone-800">{children}</h3>
  ),
  h4: ({ children }) => <h4 className="mt-4 mb-1 text-sm font-semibold text-stone-800">{children}</h4>,
  p: ({ children }) => <p className="mb-3 text-[14px] leading-relaxed text-stone-700">{children}</p>,
  strong: ({ children }) => <strong className="font-semibold text-stone-900">{children}</strong>,
  em: ({ children }) => <em className="italic">{children}</em>,
  ul: ({ children }) => (
    <ul className="mb-3 ml-5 list-disc space-y-1 text-[14px] leading-relaxed text-stone-700">{children}</ul>
  ),
  ol: ({ children }) => (
    <ol className="mb-3 ml-5 list-decimal space-y-1 text-[14px] leading-relaxed text-stone-700">{children}</ol>
  ),
  li: ({ children }) => <li className="pl-1">{children}</li>,
  code: ({ children }) => (
    <code className="rounded bg-stone-100 px-1 py-0.5 font-mono text-[12.5px] text-stone-800">{children}</code>
  ),
  pre: ({ children }) => (
    <pre className="mb-4 overflow-x-auto rounded-lg border border-stone-200 bg-stone-50 p-3 font-mono text-[12.5px] leading-relaxed text-stone-700">
      {children}
    </pre>
  ),
  blockquote: ({ children }) => (
    <blockquote className="mb-3 border-l-[3px] border-stone-300 bg-stone-50/70 py-2 pl-4 pr-3 text-[14px] leading-relaxed text-stone-700 italic">
      {children}
    </blockquote>
  ),
  hr: () => <hr className="my-6 border-stone-200" />,
  table: ({ children }) => (
    <div className="mb-4 overflow-x-auto">
      <table className="w-full border-collapse text-[13px]">{children}</table>
    </div>
  ),
  thead: ({ children }) => <thead className="bg-stone-50">{children}</thead>,
  th: ({ children }) => (
    <th className="border border-stone-200 px-2.5 py-1.5 text-left align-top font-semibold text-stone-800">
      {children}
    </th>
  ),
  td: ({ children }) => (
    <td className="border border-stone-200 px-2.5 py-1.5 align-top text-stone-700">{children}</td>
  ),
  a: ({ children, href }) => (
    <a href={href} className="text-stone-900 underline decoration-stone-300 underline-offset-2">
      {children}
    </a>
  ),
};

export default function PaperMarkdown({ children }: { children: string }) {
  return (
    <div>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {children}
      </ReactMarkdown>
    </div>
  );
}
