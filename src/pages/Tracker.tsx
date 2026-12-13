import type { Dispatch, SetStateAction } from 'react';
import type { Job, Stage, TrackedJob } from '../types';
import { STAGES } from '../lib/labels';
import { safeUrl } from '../lib/text';
import { formatAge } from '../lib/search';
import { Icon } from '../ui/Icon';
import type { Page } from '../App';

export function TrackerPage({ tracked, setTracked, onRemove, onTailor, go }: {
  tracked: TrackedJob[]; setTracked: Dispatch<SetStateAction<TrackedJob[]>>; onRemove: (id: string) => void; onTailor: (j: Job) => void; go: (p: Page) => void;
}) {
  const update = (id: string, patch: Partial<TrackedJob>) =>
    setTracked((cur) => cur.map((t) => (t.job.id === id ? { ...t, ...patch, updatedAt: new Date().toISOString() } : t)));
  const remove = onRemove;

  if (tracked.length === 0) {
    return (
      <div className="page">
        <div className="empty">
          <h1 className="t-title">Nothing tracked yet</h1>
          <p>Save a job from the search page and move it through Applied, Interview and Offer here.</p>
          <button className="btn btn-primary" onClick={() => go('jobs')}>Find jobs</button>
        </div>
      </div>
    );
  }

  return (
    <div className="page wide">
      <div className="page-head">
        <div>
          <h1 className="t-display">Tracker</h1>
          <p>Stored only in this browser. Clear your site data and it is gone, so export if it matters.</p>
        </div>
        <button className="btn" onClick={() => download(tracked)}><Icon name="download" />Export CSV</button>
      </div>
      <div className="board">
        {STAGES.map((s) => {
          const items = tracked.filter((t) => t.stage === s.id);
          return (
            <section key={s.id} className="col" data-empty={items.length === 0} aria-label={s.label}>
              <div className="col-head"><span className="t-sub">{s.label}</span><span className="t-meta num">{items.length}</span></div>
              {items.map((t) => {
                const url = safeUrl(t.job.url);
                return (
                  <article key={t.job.id} className="card">
                    <div>
                      {url ? <a className="row-title" href={url} target="_blank" rel="noopener noreferrer">{t.job.title}</a> : <span className="row-title">{t.job.title}</span>}
                      <div className="t-meta">{t.job.company}{t.job.location ? ` · ${t.job.location}` : ''}</div>
                      <div className="t-meta">Updated {formatAge(t.updatedAt).toLowerCase()}</div>
                    </div>
                    <label className="sr-only" htmlFor={`stage-${t.job.id}`}>Stage for {t.job.title}</label>
                    <select id={`stage-${t.job.id}`} className="select" value={t.stage} onChange={(e) => update(t.job.id, { stage: e.target.value as Stage })}>
                      {STAGES.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
                    </select>
                    <label className="sr-only" htmlFor={`note-${t.job.id}`}>Notes for {t.job.title}</label>
                    <textarea id={`note-${t.job.id}`} className="textarea" placeholder="Notes, contacts, dates" value={t.note} onChange={(e) => update(t.job.id, { note: e.target.value })} />
                    <div className="card-actions">
                      <button className="btn btn-sm" onClick={() => onTailor(t.job)}>Tailor resume</button>
                      <button className="btn btn-sm btn-quiet" onClick={() => remove(t.job.id)} aria-label={`Remove ${t.job.title}`}><Icon name="trash" />Remove</button>
                    </div>
                  </article>
                );
              })}
            </section>
          );
        })}
      </div>
    </div>
  );
}

// Spreadsheet apps run a cell that starts with = + - @ as a formula. Prefix those so an
// imported job title can never execute in the user's spreadsheet.
const cell = (v: string) => {
  const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return `"${s.replace(/"/g, '""')}"`;
};

function download(tracked: TrackedJob[]) {
  const rows = [['Title', 'Company', 'Location', 'Stage', 'Link', 'Notes', 'Updated']].concat(
    tracked.map((t) => [t.job.title, t.job.company, t.job.location, t.stage, t.job.url, t.note, t.updatedAt]),
  );
  const csv = rows.map((r) => r.map(cell).join(',')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
  a.download = 'job-tracker.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
