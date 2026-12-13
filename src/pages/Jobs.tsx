import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import type { Job, JobType, SearchQuery, Seniority, WorkMode } from '../types';
import type { Feed } from '../useFeed';
import type { Profile } from '../resume/model';
import { hasContent } from '../resume/model';
import { scoreMatch } from '../resume/tailor';
import { DEFAULT_QUERY, EMPTY_QUERY, currencyFor, dedupe, filterJobs, formatAge, formatSalary, groupOf, rank } from '../lib/search';
import { GROUP_LABEL, LEVEL_LABEL, TYPE_LABEL, WORK_LABEL, siteLabel } from '../lib/labels';
import { COUNTRIES, countryById, placeLabel } from '../lib/places';
import { STREAMS, streamLabel, streamOf } from '../lib/streams';
import { loadDescription } from '../sources/describe';
import { safeUrl } from '../lib/text';
import { Icon } from '../ui/Icon';
import { Avatar } from '../ui/Avatar';
import { Highlight } from '../ui/Highlight';
import { useMedia } from '../lib/useMedia';
import { useBackLayer } from '../lib/useBackLayer';

const DIRECT = new Set(['greenhouse', 'lever', 'ashby', 'smartrecruiters']);

interface Props {
  feed: Feed;
  query: SearchQuery;
  setQuery: (f: (q: SearchQuery) => SearchQuery) => void;
  savedIds: Set<string>;
  onSave: (j: Job) => void;
  onTailor: (j: Job) => void;
  profile: Profile;
}

type Sort = 'relevance' | 'newest' | 'salary';
const WORK: WorkMode[] = ['remote', 'hybrid', 'onsite'];
const TYPES: JobType[] = ['fulltime', 'parttime', 'contract', 'internship'];
const LEVELS: Seniority[] = ['intern', 'junior', 'mid', 'senior', 'lead', 'director'];
const WINDOWS: { v: number | null; label: string }[] = [
  { v: null, label: 'Any time' }, { v: 1, label: 'Past 24 hours' }, { v: 7, label: 'Past week' }, { v: 30, label: 'Past month' },
];
const CURRENCY_SIGN: Record<string, string> = { INR: '₹', USD: '$', GBP: '£', EUR: '€', CAD: 'C$', AUD: 'A$', SGD: 'S$', AED: 'AED ', PLN: 'zł ' };

function toggle<T>(list: T[], v: T): T[] {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

export function JobsPage({ feed, query, setQuery, savedIds, onSave, onTailor, profile }: Props) {
  const [text, setText] = useState(query.text);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showDetail, setShowDetail] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [sort, setSort] = useState<Sort>('relevance');
  const [limit, setLimit] = useState(40);
  const filterBtn = useRef<HTMLButtonElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const drawerEl = useRef<HTMLElement>(null);

  // Typing updates the query after a short pause; the list never re-filters on every keystroke.
  useEffect(() => {
    const t = setTimeout(() => setQuery((q) => (q.text === text ? q : { ...q, text })), 220);
    return () => clearTimeout(t);
  }, [text, setQuery]);

  useEffect(() => { feed.refreshQuery(query.text); }, [query.text, feed]);
  useEffect(() => { setLimit(40); }, [query]);

  // The filters drawer is a modal: focus moves in when it opens, Tab and Shift+Tab wrap inside it,
  // Escape closes it, and focus returns to the Filters button. The page behind is inert meanwhile.
  useEffect(() => {
    if (!drawer) return;
    closeBtn.current?.focus();
    const focusable = () => [...(drawerEl.current?.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])') ?? [])]
      .filter((el) => !el.hasAttribute('disabled') && el.offsetParent !== null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setDrawer(false); filterBtn.current?.focus(); return; }
      if (e.key !== 'Tab') return;
      const items = focusable();
      const first = items[0], last = items[items.length - 1];
      if (!first || !last) return;
      const here = document.activeElement;
      if (!drawerEl.current?.contains(here)) { e.preventDefault(); first.focus(); }
      else if (e.shiftKey && here === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && here === last) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener('keydown', onKey);
    const behind = document.querySelectorAll<HTMLElement>('.header, .tabbar, .jobs-page > :not(.drawer):not(.scrim)');
    behind.forEach((el) => el.setAttribute('inert', ''));
    return () => {
      window.removeEventListener('keydown', onKey);
      behind.forEach((el) => el.removeAttribute('inert'));
      filterBtn.current?.focus(); // only possible once the page is no longer inert
    };
  }, [drawer]);

  // On a phone the filters are a bottom sheet: dragging its top edge down closes it, like any native sheet.
  const isSheet = useMedia('(max-width: 640px)');
  const drag = useRef<{ y: number; dy: number; t: number } | null>(null);
  const sheetDrag = {
    down: (e: React.PointerEvent) => {
      if (!isSheet || (e.target as HTMLElement).closest('button')) return;
      drag.current = { y: e.clientY, dy: 0, t: e.timeStamp };
      e.currentTarget.setPointerCapture(e.pointerId);
      if (drawerEl.current) drawerEl.current.style.transition = 'none';
    },
    move: (e: React.PointerEvent) => {
      const d = drag.current;
      if (!d || !drawerEl.current) return;
      d.dy = Math.max(0, e.clientY - d.y);
      drawerEl.current.style.translate = `0 ${d.dy}px`;
    },
    up: (e: React.PointerEvent) => {
      const d = drag.current; const el = drawerEl.current;
      drag.current = null;
      if (!d || !el) return;
      const fast = d.dy / Math.max(1, e.timeStamp - d.t) > 0.5; // px per ms
      el.style.transition = ''; el.style.translate = '';
      if (d.dy > 90 || (fast && d.dy > 24)) setDrawer(false);
    },
  };

  const deferred = useDeferredValue(query);
  const all = useMemo(() => dedupe(feed.jobs), [feed.jobs]);

  // Filter once without the stream choice, so each stream chip can show how many jobs it would give.
  const base = useMemo(() => filterJobs(all, { ...deferred, streams: [] }), [all, deferred]);
  const streamCounts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const j of base) { const s = streamOf(j); if (s) c[s] = (c[s] ?? 0) + 1; }
    return c;
  }, [base]);

  const results = useMemo(() => {
    const filtered = deferred.streams.length ? base.filter((j) => deferred.streams.includes(streamOf(j))) : base;
    if (sort === 'newest') return [...filtered].sort((a, b) => (b.postedAt ?? '').localeCompare(a.postedAt ?? ''));
    if (sort === 'salary') return [...filtered].sort((a, b) => (b.salaryMax ?? b.salaryMin ?? 0) - (a.salaryMax ?? a.salaryMin ?? 0));
    return rank(filtered, deferred);
  }, [base, deferred, sort]);

  // Until the user picks a job, the detail pane follows the top result. On phones nothing opens until a card is tapped.
  const wide = useMedia('(min-width: 1081px)');
  // On a phone the detail is a full screen and the Back gesture closes it, like any native app.
  useBackLayer(showDetail && !wide, () => setShowDetail(false));
  useBackLayer(drawer, () => setDrawer(false));
  const selected = useMemo(
    () => results.find((j) => j.id === selectedId) ?? (wide ? results[0] ?? null : null),
    [results, selectedId, wide],
  );

  // Where the current results come from, so a missing site is visible rather than silent.
  const origins = useMemo(() => {
    const c = new Map<string, number>();
    for (const j of results) {
      const k = DIRECT.has(j.source) ? 'Company pages' : siteLabel(j.source);
      c.set(k, (c.get(k) ?? 0) + 1);
    }
    return [...c].sort((a, b) => b[1] - a[1]);
  }, [results]);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const j of all) { const g = groupOf(j.source); c[g] = (c[g] ?? 0) + 1; }
    return c;
  }, [all]);

  const groups = useMemo(() => {
    const ids = new Set<string>(['boards', 'careers']);
    for (const r of Object.values(feed.reports)) if (!r.id.startsWith('board:') && r.id !== 'snapshot') ids.add(r.id);
    return [...ids];
  }, [feed.reports]);

  const loading = Object.values(feed.reports).some((r) => r.status === 'loading');
  const failed = Object.values(feed.reports).filter((r) => r.status === 'error' && r.id !== 'snapshot');
  const active = query.workModes.length + query.jobTypes.length + query.seniority.length + query.sources.length
    + (query.postedWithinDays ? 1 : 0) + (query.minSalary ? 1 : 0) + query.mustHave.length + query.exclude.length;
  const dirty = active > 0 || query.streams.length > 0 || text.trim() !== '';

  const country = countryById(query.place.country);
  const money = currencyFor(query.place.country);
  const sign = CURRENCY_SIGN[money] ?? '';

  const clearFilters = () => {
    setText('');
    setQuery((q) => ({ ...EMPTY_QUERY, place: q.place }));
  };
  const setPlace = (countryId: string, city = '') => setQuery((q) => ({ ...q, place: { country: countryId, city } }));
  const pick = (j: Job) => { setSelectedId(j.id); setShowDetail(true); };

  const snapshotMissing = feed.reports.snapshot?.status === 'error';
    const weak = feed.snapshot ? Object.entries(feed.snapshot.status).filter(([, st]) => st.state !== 'ok').map(([site, st]) => ({ site, ...st })) : [];

  return (
    <div className="jobs-page">
      <div className="hero">
        <h1>Find work you can actually apply to</h1>
        <p>
          Openings from Indeed, Glassdoor, LinkedIn, Naukri, company career pages and remote job feeds, in one list.
          <span className="hint"> Use <code>&quot;exact phrase&quot;</code> to match a phrase and <code>-word</code> to leave one out.</span>
        </p>
      </div>

      <form className="finder" role="search" onSubmit={(e) => e.preventDefault()}>
        <div className="fld">
          <label htmlFor="q">What</label>
          <input id="q" className="bare" value={text} onChange={(e) => setText(e.target.value)} placeholder="Job title, skill or company" autoComplete="off" />
        </div>
        <div className="fld">
          <label htmlFor="country">Country</label>
          <select id="country" className="bare" value={query.place.country} onChange={(e) => setPlace(e.target.value)}>
            <option value="">No preference</option>
            {COUNTRIES.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div className="fld">
          <label htmlFor="city">City</label>
          <select id="city" className="bare" value={query.place.city} disabled={!country} onChange={(e) => setPlace(query.place.country, e.target.value)}>
            <option value="">{country ? `Any city in ${country.name}` : 'No preference'}</option>
            {country?.cities.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
          </select>
        </div>
        <button type="submit" className="btn btn-primary go" aria-label="Search">
          <Icon name="search" /><span className="label">Search</span>
        </button>
      </form>

      <div className="streams" role="group" aria-label="Stream">
        <span className="t-label streams-label">Stream</span>
        <div className="chips">
          <button className="chip" aria-pressed={query.streams.length === 0} onClick={() => setQuery((q) => ({ ...q, streams: [] }))}>All streams</button>
          {STREAMS.map((s) => {
            const n = streamCounts[s.id] ?? 0;
            return (
              <button key={s.id} className="chip" title={s.hint} data-empty={n === 0 && !query.streams.includes(s.id)}
                aria-pressed={query.streams.includes(s.id)} onClick={() => setQuery((q) => ({ ...q, streams: toggle(q.streams, s.id) }))}>
                {s.label}<span className="n">{n.toLocaleString()}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="toolbar">
        <div className="toolbar-main">
          <span className="count-big num" aria-live="polite">
            {loading && results.length === 0 ? 'Searching…' : `${results.length.toLocaleString()} ${results.length === 1 ? 'job' : 'jobs'}`}
          </span>
          <span className="t-meta">
            {country ? `in ${placeLabel(query.place)}` : 'anywhere'}
            {query.streams.length > 0 && ` · ${query.streams.map(streamLabel).join(', ')}`}
            {loading && results.length > 0 && ' · still loading more'}
          </span>
        </div>
        <div className="toolbar-end">
          <label className="sr-only" htmlFor="sort">Sort by</label>
          <select id="sort" className="select" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
            <option value="relevance">Best match</option><option value="newest">Newest</option><option value="salary">Highest pay</option>
          </select>
          <button ref={filterBtn} type="button" className="btn filters-btn" onClick={() => setDrawer(true)} aria-haspopup="dialog">
            <Icon name="filter" />Filters{active > 0 && <span className="badge num">{active}</span>}
          </button>
        </div>
      </div>

      {origins.length > 0 && (
        <div className="sources" aria-label="Where these results come from">
          <span className="t-meta">From</span>
          {origins.slice(0, 7).map(([name, n]) => <span key={name} className="tag num">{name} · {n.toLocaleString()}</span>)}
          {feed.snapshot?.generatedAt && <span className="t-meta">Boards updated {formatAge(feed.snapshot.generatedAt).toLowerCase()}</span>}
        </div>
      )}
      {snapshotMissing && (
        <p className="src-note">LinkedIn, Indeed and Glassdoor are read by a scheduled job, and it has not produced a snapshot yet. Run <code>npm run scrape</code> on your computer or trigger the GitHub workflow, then they appear here. The README has the steps.</p>
      )}
      {!snapshotMissing && weak.length > 0 && (
        <p className="src-note">
          {weak.map((w) => `${siteLabel(w.site)} ${w.state === 'blocked' ? 'was blocked' : `answered ${w.searched} of ${w.of} searches`}`).join('; ')} in the last scrape, so its list may be short or older.
          {weak.some((w) => w.site === 'linkedin') ? ' LinkedIn blocks cloud servers; see the README, “Making LinkedIn work”.' : ''}
        </p>
      )}
      {failed.length > 0 && (
        <p className="t-meta">{failed.length} {failed.length === 1 ? 'source' : 'sources'} could not load ({failed.slice(0, 2).map((f) => f.label).join(', ')}{failed.length > 2 ? '…' : ''}). The rest are shown.</p>
      )}

      <div className="workspace">
        <section className="list-col" aria-label="Results">
          {results.length === 0 ? (
            loading ? <div className="empty" role="status"><p>Reading career pages and job feeds…</p></div> : (
              <div className="empty">
                <h2 className="t-title">No jobs match yet</h2>
                <p>
                  {country
                    ? `Nothing in ${placeLabel(query.place)} fits these filters. Widen the place, or drop a filter.`
                    : 'Try fewer words, or clear a filter.'}
                </p>
                <div className="actions">
                  {query.place.city && <button className="btn" onClick={() => setPlace(query.place.country)}>Any city in {country?.name}</button>}
                  {country && <button className="btn" onClick={() => setPlace('')}>No preference</button>}
                  {dirty && <button className="btn" onClick={clearFilters}>Clear filters</button>}
                </div>
              </div>
            )
          ) : (
            <>
              <ul className="stack" style={{ gap: '0.625rem' }}>
                {results.slice(0, limit).map((j) => (
                  <li key={j.id}><JobCard job={j} current={j.id === selected?.id} saved={savedIds.has(j.id)} onPick={() => pick(j)} /></li>
                ))}
              </ul>
              {results.length > limit && (
                <button className="btn" onClick={() => setLimit((l) => l + 40)}>Show more ({(results.length - limit).toLocaleString()} left)</button>
              )}
            </>
          )}
        </section>

        <section className="detail-col" data-open={showDetail} aria-label="Job detail">
          {selected ? (
            <Detail job={selected} saved={savedIds.has(selected.id)} onSave={() => onSave(selected)} onTailor={() => onTailor(selected)} onBack={() => setShowDetail(false)} profile={profile} />
          ) : (
            <div className="empty"><h2 className="t-title">Pick a job</h2><p>Its description, pay and how well your resume matches show here.</p></div>
          )}
        </section>
      </div>

      {drawer && <div className="scrim" onClick={() => setDrawer(false)} />}
      <aside ref={drawerEl} className="drawer" data-open={drawer} role="dialog" aria-label="Filters" aria-modal="true" aria-hidden={!drawer}>
        <div className="drawer-head" onPointerDown={sheetDrag.down} onPointerMove={sheetDrag.move} onPointerUp={sheetDrag.up} onPointerCancel={sheetDrag.up}>
          <h2 className="t-sub">Filters</h2>
          <button ref={closeBtn} className="btn btn-quiet btn-icon" aria-label="Close filters" onClick={() => { setDrawer(false); filterBtn.current?.focus(); }}><Icon name="close" /></button>
        </div>
        <div className="drawer-body">
          <section>
            <div className="t-label">Work mode</div>
            <div className="chips">
              {WORK.map((w) => <button key={w} className="chip" aria-pressed={query.workModes.includes(w)} onClick={() => setQuery((q) => ({ ...q, workModes: toggle(q.workModes, w) }))}>{WORK_LABEL[w]}</button>)}
            </div>
          </section>
          <section>
            <div className="t-label">Experience level</div>
            <div className="chips">
              {LEVELS.map((l) => <button key={l} className="chip" aria-pressed={query.seniority.includes(l)} onClick={() => setQuery((q) => ({ ...q, seniority: toggle(q.seniority, l) }))}>{LEVEL_LABEL[l]}</button>)}
            </div>
          </section>
          <section>
            <div className="t-label">Job type</div>
            <div className="chips">
              {TYPES.map((t) => <button key={t} className="chip" aria-pressed={query.jobTypes.includes(t)} onClick={() => setQuery((q) => ({ ...q, jobTypes: toggle(q.jobTypes, t) }))}>{TYPE_LABEL[t]}</button>)}
            </div>
          </section>
          <section className="field">
            <label htmlFor="posted">Posted</label>
            <select id="posted" className="select" value={query.postedWithinDays ?? ''} onChange={(e) => setQuery((q) => ({ ...q, postedWithinDays: e.target.value ? Number(e.target.value) : null }))}>
              {WINDOWS.map((w) => <option key={w.label} value={w.v ?? ''}>{w.label}</option>)}
            </select>
          </section>
          <section className="field">
            <label htmlFor="sal">Minimum pay per year ({sign.trim() || money})</label>
            <input id="sal" className="input num" inputMode="numeric" placeholder={money === 'INR' ? 'e.g. 600000' : 'e.g. 90000'} value={query.minSalary ?? ''}
              onChange={(e) => { const n = Number(e.target.value.replace(/\D/g, '')); setQuery((q) => ({ ...q, minSalary: n > 0 ? n : null })); }} />
            <span className="t-meta">
              {money === 'INR' && query.minSalary ? `${(query.minSalary / 100000).toLocaleString('en-IN', { maximumFractionDigits: 1 })} LPA. ` : ''}
              Jobs that do not list pay stay in.
            </span>
          </section>
          <section className="field">
            <label htmlFor="must">Must mention</label>
            <input id="must" className="input" placeholder="figma, excel, tally" value={query.mustHave.join(', ')} onChange={(e) => setQuery((q) => ({ ...q, mustHave: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) }))} />
          </section>
          <section className="field">
            <label htmlFor="excl">Hide if it mentions</label>
            <input id="excl" className="input" placeholder="unpaid, night shift" value={query.exclude.join(', ')} onChange={(e) => setQuery((q) => ({ ...q, exclude: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) }))} />
          </section>
          <section>
            <div className="t-label">Sources</div>
            <div className="chips">
              {groups.map((g) => {
                const on = query.sources.length === 0 || query.sources.includes(g);
                const r = feed.reports[g] ?? (g === 'boards' ? feed.reports.snapshot : undefined);
                const careersLoading = g === 'careers' && Object.values(feed.reports).some((x) => x.id.startsWith('board:') && x.status === 'loading');
                const status = careersLoading ? '…' : r?.status === 'error' ? (g === 'boards' ? 'not run' : 'down') : (counts[g] ?? 0).toLocaleString();
                return (
                  <button key={g} className="chip" aria-pressed={on} onClick={() => setQuery((q) => {
                    const cur = q.sources.length ? q.sources : groups;
                    const next = cur.includes(g) ? cur.filter((x) => x !== g) : [...cur, g];
                    return { ...q, sources: next.length === groups.length ? [] : next };
                  })}>{GROUP_LABEL[g] ?? g}<span className="n">{status}</span></button>
                );
              })}
            </div>
          </section>
        </div>
        <div className="drawer-foot">
          {(active > 0 || query.streams.length > 0) && <button className="btn" onClick={clearFilters}>Clear</button>}
          <button className="btn btn-primary" onClick={() => { setDrawer(false); filterBtn.current?.focus(); }}>Show {results.length.toLocaleString()} {results.length === 1 ? 'job' : 'jobs'}</button>
        </div>
      </aside>
    </div>
  );
}

function JobCard({ job, current, saved, onPick }: { job: Job; current: boolean; saved: boolean; onPick: () => void }) {
  const sal = formatSalary(job);
  const age = formatAge(job.postedAt);
  const stream = streamLabel(streamOf(job));
  return (
    <button className="job" aria-current={current} onClick={onPick}>
      <Avatar name={job.company} />
      <span className="job-body">
        <span className="job-title">{job.title}</span>
        <span className="job-sub">
          <span className="co">{job.company}</span>
          {job.location && (<><span className="dot" aria-hidden="true" /><span>{job.location}</span></>)}
        </span>
        <span className="job-tags">
          {WORK_LABEL[job.workMode] && <span className="tag">{WORK_LABEL[job.workMode]}</span>}
          {stream && <span className="tag">{stream}</span>}
          {sal && <span className="tag pay num">{sal}</span>}
          <span className="tag mono" title={DIRECT.has(job.source) ? 'From the company’s own careers page' : undefined}>{DIRECT.has(job.source) ? 'Careers page' : siteLabel(job.source)}</span>
          {age && <span className="job-age">{age}</span>}
        </span>
      </span>
      {saved && <span className="saved" role="img" aria-label="Saved"><Icon name="bookmark" filled /></span>}
    </button>
  );
}

/** A job's text: from the list when it carries it, otherwise fetched from its source when opened. */
function useDescription(job: Job): { text: string; loading: boolean; failed: boolean } {
  const pending = useMemo(() => loadDescription(job), [job]);
  const [state, setState] = useState<{ id: string; text: string; failed: boolean } | null>(null);
  useEffect(() => {
    if (!pending) return;
    let live = true;
    pending.then((text) => live && setState({ id: job.id, text, failed: false }))
      .catch(() => live && setState({ id: job.id, text: '', failed: true }));
    return () => { live = false; };
  }, [pending, job.id]);
  if (!pending) return { text: job.description, loading: false, failed: false };
  if (state?.id === job.id) return { text: state.text, loading: false, failed: state.failed };
  return { text: '', loading: true, failed: false };
}

function Detail({ job, saved, onSave, onTailor, onBack, profile }: {
  job: Job; saved: boolean; onSave: () => void; onTailor: () => void; onBack: () => void; profile: Profile;
}) {
  const desc = useDescription(job);
  // Match against the full text once it has loaded, not the empty list entry.
  const full = useMemo(() => (desc.text === job.description ? job : { ...job, description: desc.text }), [job, desc.text]);
  const match = useMemo(() => (hasContent(profile) ? scoreMatch(profile, full) : null), [profile, full]);
  const url = safeUrl(job.url);
  const sal = formatSalary(job);
  const stream = streamLabel(streamOf(job));
  const circ = 2 * Math.PI * 20;
  return (
    <article className="detail" key={job.id}>
      <button className="btn btn-quiet btn-sm back" onClick={onBack}><Icon name="back" />Results</button>
      <header className="detail-head">
        <Avatar name={job.company} size={56} />
        <div style={{ display: 'grid', gap: 2, minWidth: 0 }}>
          <h2 className="t-title">{job.title}</h2>
          <div className="muted">{job.company}{job.location ? ` · ${job.location}` : ''}</div>
          <div className="t-meta">{DIRECT.has(job.source) ? 'Company careers page' : job.origin}{job.department ? ` · ${job.department}` : ''}</div>
        </div>
      </header>
      <div className="detail-actions dock">
        {url && (
          <a className="btn btn-primary" href={url} target="_blank" rel="noopener noreferrer" aria-label={`Apply on ${DIRECT.has(job.source) ? 'company site' : job.origin || 'site'}`}>
            Apply<span className="lbl-long"> on {DIRECT.has(job.source) ? 'company site' : job.origin || 'site'}</span><Icon name="external" />
          </a>
        )}
        <button className="btn save" onClick={onSave} aria-pressed={saved}><Icon name="bookmark" filled={saved} /><span className="lbl-save">{saved ? 'Saved' : 'Save'}</span></button>
        <button className="btn" onClick={onTailor} aria-label="Tailor my resume">Tailor<span className="lbl-long"> my resume</span></button>
      </div>
      <dl className="facts">
        {WORK_LABEL[job.workMode] && <div className="fact"><dt>Work mode</dt><dd>{WORK_LABEL[job.workMode]}</dd></div>}
        {TYPE_LABEL[job.jobType] && <div className="fact"><dt>Type</dt><dd>{TYPE_LABEL[job.jobType]}</dd></div>}
        {LEVEL_LABEL[job.seniority] && <div className="fact"><dt>Level</dt><dd>{LEVEL_LABEL[job.seniority]}</dd></div>}
        {stream && <div className="fact"><dt>Stream</dt><dd>{stream}</dd></div>}
        {sal && <div className="fact"><dt>Pay</dt><dd className="num">{sal}</dd></div>}
        {job.postedAt && <div className="fact"><dt>Posted</dt><dd>{formatAge(job.postedAt)}</dd></div>}
        {match && (
          <div className="fact">
            <dt>Your match</dt>
            <dd style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span className="score num" role="img" aria-label={`${match.score} percent match`}>
                <svg viewBox="0 0 44 44" width="44" height="44" aria-hidden="true">
                  <circle className="track" cx="22" cy="22" r="20" fill="none" strokeWidth="3" />
                  <circle className="arc" cx="22" cy="22" r="20" fill="none" strokeWidth="3" strokeDasharray={circ} strokeDashoffset={circ * (1 - match.score / 100)} />
                </svg>
                {match.score}
              </span>
              <span className="t-meta">{match.missingRequired.length ? `Missing ${match.missingRequired.slice(0, 2).join(', ')}` : 'Covers the requirements'}</span>
            </dd>
          </div>
        )}
      </dl>
      {match && desc.text && (match.matched.length > 0 || match.missingRequired.length > 0) && (
        <p className="t-meta legend">
          <span><mark className="mk">highlighted</mark> is on your resume</span>
          <span><mark className="mk-miss">underlined</mark> is asked for and missing</span>
        </p>
      )}
      {desc.loading ? (
        <p className="muted" role="status">Loading the full description…</p>
      ) : desc.text ? (
        <div className="desc">
          {match ? <Highlight text={desc.text} have={match.matched} missing={match.missingRequired} /> : desc.text}
        </div>
      ) : (
        <p className="muted">{desc.failed ? 'The description could not be loaded. ' : 'This source does not include the description in its listing. '}Open the posting to read it.</p>
      )}
      {!match && <p className="t-meta">Add your experience on the Resume page and this description will highlight what you already cover.</p>}
    </article>
  );
}

export { DEFAULT_QUERY };
