import { Fragment, useMemo, type ReactNode } from 'react';
import { skillPattern } from '../resume/skills';

/**
 * Renders posting text with the user's matched skills highlighted and the skills they lack
 * underlined. Plain text in, React nodes out, so nothing from a feed is ever injected as HTML.
 */
export function Highlight({ text, have, missing }: { text: string; have: string[]; missing: string[] }) {
  const nodes = useMemo<ReactNode[]>(() => {
    const tagged = [
      ...have.map((name) => ({ name, kind: 'have' as const })),
      ...missing.map((name) => ({ name, kind: 'miss' as const })),
    ];
    const hits: { start: number; end: number; kind: 'have' | 'miss' }[] = [];
    for (const t of tagged) {
      const re = skillPattern(t.name);
      if (!re) continue;
      for (const m of text.matchAll(re)) {
        const start = m.index ?? 0;
        hits.push({ start, end: start + m[0].length, kind: t.kind });
      }
    }
    hits.sort((a, b) => a.start - b.start || b.end - a.end);
    const out: ReactNode[] = [];
    let at = 0;
    hits.forEach((h, i) => {
      if (h.start < at) return; // overlaps a longer match already taken
      if (h.start > at) out.push(<Fragment key={`t${i}`}>{text.slice(at, h.start)}</Fragment>);
      out.push(<mark key={`m${i}`} className={h.kind === 'have' ? 'mk' : 'mk-miss'}>{text.slice(h.start, h.end)}</mark>);
      at = h.end;
    });
    if (at < text.length) out.push(<Fragment key="end">{text.slice(at)}</Fragment>);
    return out;
  }, [text, have, missing]);
  return <>{nodes}</>;
}
