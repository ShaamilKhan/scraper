import { useMemo, useState } from 'react';
import type { Feed } from '../useFeed';
import type { Board } from '../sources/ats';
import { boardKey, detectBoard } from '../sources/registry';
import { Icon } from '../ui/Icon';
import { Avatar } from '../ui/Avatar';

const NAMES: Record<string, string> = { greenhouse: 'Greenhouse', lever: 'Lever', ashby: 'Ashby', smartrecruiters: 'SmartRecruiters' };
const titleCase = (s: string) => s.replace(/[-_.]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

export function StudiosPage({ feed, custom, onAdd, onRemove }: {
  feed: Feed; custom: Board[]; onAdd: (b: Board) => void; onRemove: (b: Board) => void;
}) {
  const [url, setUrl] = useState('');
  const [name, setName] = useState('');
  const [msg, setMsg] = useState('');
  const customKeys = useMemo(() => new Set(custom.map(boardKey)), [custom]);
  const known = useMemo(() => new Set(feed.boards.map(boardKey)), [feed.boards]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const hit = detectBoard(url);
    if (!hit) {
      setMsg('That link is not on a supported careers platform yet. Paste the link from the studio’s job listing (it usually contains greenhouse.io, lever.co, ashbyhq.com or smartrecruiters.com).');
      return;
    }
    if (known.has(boardKey(hit))) { setMsg('That company is already in the list.'); return; }
    onAdd({ ...hit, company: name.trim() || titleCase(hit.slug) });
    setUrl(''); setName(''); setMsg('');
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1 className="t-display">Company career pages</h1>
          <p>
            Many game and art studios post openings only on their own careers page, so LinkedIn and Indeed never show them.
            These boards are read directly from the studio&rsquo;s hiring system, every time you open the app.
          </p>
        </div>
      </div>

      <section className="stack" aria-labelledby="add-h">
        <h2 id="add-h" className="t-sub">Add a studio</h2>
        <form className="panel panel-pad stack" onSubmit={submit}>
          <div className="grid-2">
            <div className="field">
              <label htmlFor="careers-url">Link to any job on their careers page</label>
              <input id="careers-url" className="input" value={url} onChange={(e) => { setUrl(e.target.value); setMsg(''); }} placeholder="https://jobs.lever.co/studio-name/…" inputMode="url" autoComplete="off" spellCheck={false} />
            </div>
            <div className="field">
              <label htmlFor="studio-name">Studio name <span className="muted">(optional)</span></label>
              <input id="studio-name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Shown on each job" autoComplete="off" />
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <button className="btn btn-primary" type="submit" disabled={!url.trim()}><Icon name="plus" />Add studio</button>
            <span className="t-meta">Works with Greenhouse, Lever, Ashby and SmartRecruiters links. Saved in this browser.</span>
          </div>
          {msg && <p role="alert" style={{ color: 'var(--bad)', fontSize: '0.875rem', maxWidth: '64ch' }}>{msg}</p>}
        </form>
      </section>

      <section className="stack" aria-labelledby="list-h">
        <h2 id="list-h" className="t-sub">Watching {feed.boards.length} {feed.boards.length === 1 ? 'company' : 'companies'}</h2>
        <ul className="studio-list">
          {feed.boards.map((b) => {
            const r = feed.reports[`board:${boardKey(b)}`];
            const mine = customKeys.has(boardKey(b));
            return (
              <li key={boardKey(b)} className="studio">
                <Avatar name={b.company} size={40} />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700 }}>{b.company}</div>
                  <div className="t-meta">
                    {NAMES[b.provider]} · {r?.status === 'loading' || !r ? 'Reading…' : r.status === 'error' ? <span style={{ color: 'var(--bad)' }}>{r.message}</span> : <span className="num">{r.count} open</span>}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 4 }}>
                  {r?.status === 'error' && <button className="btn btn-sm btn-icon btn-quiet" aria-label={`Retry ${b.company}`} onClick={() => feed.retryBoard(b)}><Icon name="refresh" /></button>}
                  {mine && <button className="btn btn-sm btn-icon btn-quiet" aria-label={`Remove ${b.company}`} onClick={() => onRemove(b)}><Icon name="trash" /></button>}
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
