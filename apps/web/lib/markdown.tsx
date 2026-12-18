import type { ReactNode } from 'react';

/** Small, safe markdown renderer for CMS content: headings, lists, bold/italic, links, paragraphs. No raw HTML. */
function inline(text: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\([^)\s]+\))/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const tok = m[0];
    if (tok.startsWith('**')) out.push(<strong key={`${key}-${i++}`}>{tok.slice(2, -2)}</strong>);
    else if (tok.startsWith('*')) out.push(<em key={`${key}-${i++}`}>{tok.slice(1, -1)}</em>);
    else {
      const [, label, href] = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(tok)!;
      const safe = /^(https?:\/\/|\/|mailto:)/.test(href) ? href : '#';
      out.push(<a key={`${key}-${i++}`} href={safe} className="text-brand-700 underline" rel={safe.startsWith('http') ? 'noopener noreferrer' : undefined}>{label}</a>);
    }
    last = m.index + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function Markdown({ source }: { source: string }) {
  const blocks = source.replace(/\r/g, '').split(/\n{2,}/);
  return (
    <div className="space-y-4 leading-relaxed text-slate-700">
      {blocks.map((b, bi) => {
        const lines = b.split('\n');
        if (/^#{1,3} /.test(b)) {
          const level = b.match(/^#+/)![0].length;
          const text = b.replace(/^#+ /, '');
          const cls = level === 1 ? 'text-2xl font-bold text-ink' : level === 2 ? 'text-xl font-semibold text-ink' : 'text-lg font-semibold text-ink';
          return level === 1 ? <h2 key={bi} className={cls}>{inline(text, `h${bi}`)}</h2> : <h3 key={bi} className={cls}>{inline(text, `h${bi}`)}</h3>;
        }
        if (lines.every((l) => /^[-*] /.test(l))) return <ul key={bi} className="list-disc space-y-1 pl-6">{lines.map((l, li) => <li key={li}>{inline(l.slice(2), `${bi}-${li}`)}</li>)}</ul>;
        if (lines.every((l) => /^\d+\. /.test(l))) return <ol key={bi} className="list-decimal space-y-1 pl-6">{lines.map((l, li) => <li key={li}>{inline(l.replace(/^\d+\. /, ''), `${bi}-${li}`)}</li>)}</ol>;
        return <p key={bi}>{lines.flatMap((l, li) => [...(li ? [<br key={`br${li}`} />] : []), ...inline(l, `${bi}-${li}`)])}</p>;
      })}
    </div>
  );
}
