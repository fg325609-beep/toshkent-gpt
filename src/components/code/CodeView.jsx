'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import hljs from 'highlight.js/lib/core';
import xml from 'highlight.js/lib/languages/xml';
import javascript from 'highlight.js/lib/languages/javascript';
import css from 'highlight.js/lib/languages/css';
import { Copy, Check } from 'lucide-react';

hljs.registerLanguage('xml', xml);
hljs.registerLanguage('javascript', javascript);
hljs.registerLanguage('css', css);

// ============================================================
// v2.9.0: Code — "Kod" yorlig'i. AI yozayotgan paytda matn jonli oqib
// keladi (pastga o'zi tushadi); tugagach rangli (syntax highlight) bo'ladi.
// ============================================================
export default function CodeView({ code = '', streaming = false }) {
  const boxRef = useRef(null);
  const stickRef = useRef(true);
  const [copied, setCopied] = useState(false);
  const lines = useMemo(() => (code ? code.split('\n').length : 0), [code]);
  const highlighted = useMemo(() => {
    if (streaming || !code || code.length > 300_000) return null;
    try {
      return hljs.highlight(code, { language: 'xml' }).value;
    } catch {
      return null;
    }
  }, [code, streaming]);

  useEffect(() => {
    const el = boxRef.current;
    if (el && streaming && stickRef.current) el.scrollTop = el.scrollHeight;
  }, [code, streaming]);

  function onScroll() {
    const el = boxRef.current;
    if (!el) return;
    stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {}
  }

  return (
    <div className="relative flex h-full min-h-0 flex-col overflow-hidden rounded-[18px] border border-[var(--tg-border)] bg-[#0b0d12]">
      <div className="flex items-center justify-between gap-2 border-b border-white/5 px-4 py-2 text-[12px] text-white/55">
        <span className="tabular-nums">
          index.html · {lines} qator{streaming ? ' · yozilyapti…' : ''}
        </span>
        {code && !streaming && (
          <button type="button" onClick={copy} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-white/70 transition hover:bg-white/5 hover:text-white">
            {copied ? <Check size={13} /> : <Copy size={13} />}
            {copied ? 'Nusxalandi' : 'Nusxalash'}
          </button>
        )}
      </div>
      <pre ref={boxRef} onScroll={onScroll} className="tg-scroll m-0 min-h-0 flex-1 overflow-auto p-4 text-[12px] leading-[1.6] text-[#d7dde8]" data-testid="code-view">
        {highlighted ? (
          <code className="hljs !bg-transparent !p-0" dangerouslySetInnerHTML={{ __html: highlighted }} />
        ) : (
          <code>
            {code}
            {streaming && <span className="tg-code-caret" aria-hidden="true" />}
          </code>
        )}
      </pre>
    </div>
  );
}
