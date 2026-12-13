import { useCallback, useEffect, useMemo, useState } from 'react';
import { DEFAULT_QUERY } from './lib/search';
import type { Job, SearchQuery, Stage, TrackedJob } from './types';
import { EMPTY_PROFILE, type Profile } from './resume/model';
import type { Board } from './sources/ats';
import { boardKey } from './sources/registry';
import { useStored } from './store';
import { Icon } from './ui/Icon';
import { useFeed } from './useFeed';
import { JobsPage } from './pages/Jobs';
import { StudiosPage } from './pages/Studios';
import { TrackerPage } from './pages/Tracker';
import { ResumePage } from './pages/Resume';

export type Page = 'jobs' | 'studios' | 'tracker' | 'resume';
const PAGES: { id: Page; label: string }[] = [
  { id: 'jobs', label: 'Jobs' }, { id: 'studios', label: 'Studios' }, { id: 'tracker', label: 'Tracker' }, { id: 'resume', label: 'Resume' },
];

const fromHash = (): Page => {
  const h = location.hash.replace(/^#\/?/, '');
  return (PAGES.find((p) => p.id === h)?.id) ?? 'jobs';
};

export function App() {
  const [page, setPage] = useState<Page>(fromHash);
  const [stored, setQuery] = useStored<SearchQuery>('query', DEFAULT_QUERY);
  // A query saved by an older version has no place or streams; fill the gaps rather than crash on them.
  const query = useMemo<SearchQuery>(() => {
    const q = { ...DEFAULT_QUERY, ...stored };
    const place = q.place && typeof q.place.country === 'string' ? { country: q.place.country, city: String(q.place.city ?? '') } : DEFAULT_QUERY.place;
    return { ...q, place, streams: Array.isArray(q.streams) ? q.streams : [] };
  }, [stored]);
  const [tracked, setTracked] = useStored<TrackedJob[]>('tracked', []);
  const [profile, setProfile] = useStored<Profile>('profile', EMPTY_PROFILE);
  const [custom, setCustom] = useStored<Board[]>('boards', []);
  const [tailorJob, setTailorJob] = useState<Job | null>(null);
  const [toast, setToastState] = useState<{ text: string; undo?: () => void } | null>(null);
  const feed = useFeed(custom);
  const setToast = useCallback((text: string, undo?: () => void) => setToastState(text ? { text, undo } : null), []);

  useEffect(() => {
    const on = () => setPage(fromHash());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);

  // Messages carry a Dismiss button, so the timer is only a fallback and is deliberately long.
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToastState(null), toast.undo ? 9000 : 6000);
    return () => clearTimeout(t);
  }, [toast]);

  const go = useCallback((p: Page) => { location.hash = `/${p}`; window.scrollTo({ top: 0 }); }, []);

  const savedIds = useMemo(() => new Set(tracked.map((t) => t.job.id)), [tracked]);
  // Removing is forgivable: every removal offers Undo and restores the entry exactly as it was.
  const removeTracked = useCallback((id: string) => {
    const gone = tracked.find((t) => t.job.id === id);
    if (!gone) return;
    setTracked((cur) => cur.filter((t) => t.job.id !== id));
    setToast('Removed from tracker', () => setTracked((cur) => (cur.some((t) => t.job.id === id) ? cur : [gone, ...cur])));
  }, [tracked, setTracked, setToast]);

  const toggleSave = useCallback((job: Job) => {
    if (tracked.some((t) => t.job.id === job.id)) { removeTracked(job.id); return; }
    setTracked((cur) => [{ job, stage: 'saved' as Stage, note: '', updatedAt: new Date().toISOString() }, ...cur]);
    setToast('Saved to tracker');
  }, [tracked, removeTracked, setTracked, setToast]);

  const tailorFor = useCallback((job: Job) => { setTailorJob(job); go('resume'); }, [go]);

  const addBoard = useCallback((b: Board) => {
    setCustom((cur) => (cur.some((x) => boardKey(x) === boardKey(b)) ? cur : [...cur, b]));
    setToast(`Added ${b.company}`);
  }, [setCustom, setToast]);
  const removeBoard = useCallback((b: Board) => setCustom((cur) => cur.filter((x) => boardKey(x) !== boardKey(b))), [setCustom]);

  return (
    <div className="shell">
      <header className="header">
        <a className="brand" href="#/jobs" aria-label="Scraper, home"><span className="brand-mark"><Icon name="search" /></span><span className="brand-name">Scraper</span></a>
        <nav className="nav" aria-label="Main">
          {PAGES.map((p) => (
            <button key={p.id} aria-current={page === p.id ? 'page' : undefined} onClick={() => go(p.id)}>
              {p.label}
              {p.id === 'tracker' && tracked.length > 0 && <span className="count num">{tracked.length}</span>}
            </button>
          ))}
        </nav>
        <div className="header-end">
          <span className="t-meta num">
            {feed.jobs.length ? `${feed.jobs.length.toLocaleString()} postings loaded` : 'Loading sources…'}
          </span>
        </div>
      </header>
      <main id="main">
        {page === 'jobs' && (
          <JobsPage feed={feed} query={query} setQuery={setQuery} savedIds={savedIds} onSave={toggleSave} onTailor={tailorFor} profile={profile} />
        )}
        {page === 'studios' && <StudiosPage feed={feed} custom={custom} onAdd={addBoard} onRemove={removeBoard} />}
        {page === 'tracker' && <TrackerPage tracked={tracked} setTracked={setTracked} onRemove={removeTracked} onTailor={tailorFor} go={go} />}
        {page === 'resume' && <ResumePage profile={profile} setProfile={setProfile} tracked={tracked} job={tailorJob} setJob={setTailorJob} notify={(m) => setToast(m)} />}
      </main>
      {toast && (
        <div className="toast" role="status">
          <span>{toast.text}</span>
          {toast.undo && <button className="toast-btn" onClick={() => { toast.undo?.(); setToastState(null); }}>Undo</button>}
          <button className="toast-btn icon-only" aria-label="Dismiss" onClick={() => setToastState(null)}>✕</button>
        </div>
      )}
    </div>
  );
}
