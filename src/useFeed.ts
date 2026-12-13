import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Job, SourceReport } from './types';
import { fetchBoard, type AtsProvider, type Board } from './sources/ats';
import { arbeitnow, jobicy, remoteok, remotive } from './sources/aggregators';
import { ALL_BOARDS, boardKey } from './sources/registry';
import { safeUrl } from './lib/text';
import { parseQueryText } from './lib/search';

const PROVIDERS = new Set<AtsProvider>(['greenhouse', 'lever', 'ashby', 'smartrecruiters']);
const SLUG = /^[A-Za-z0-9._-]{1,80}$/;
const data = (p: string) => `${import.meta.env.BASE_URL}data/${p}`;

export interface SiteStatus { state: 'ok' | 'partial' | 'blocked'; searched: number; of: number }
export interface SnapshotInfo { generatedAt: string; searches: string[]; count: number; bySite: Record<string, number>; status: Record<string, SiteStatus> }

function cleanBoards(raw: unknown): Board[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((b): Board[] => {
    const r = b as Partial<Board>;
    return r && PROVIDERS.has(r.provider as AtsProvider) && typeof r.slug === 'string' && SLUG.test(r.slug) && typeof r.company === 'string'
      ? [{ provider: r.provider as AtsProvider, slug: r.slug, company: r.company.slice(0, 80) }]
      : [];
  });
}

function cleanJobs(raw: unknown): Job[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((j): Job[] => {
    const r = j as Partial<Job>;
    const url = safeUrl(r.url);
    if (!r || typeof r.id !== 'string' || typeof r.title !== 'string' || typeof r.company !== 'string' || !url) return [];
    return [{
      id: r.id, source: String(r.source ?? 'indeed'), origin: String(r.origin ?? r.source ?? ''), title: r.title, company: r.company,
      location: String(r.location ?? ''), workMode: r.workMode ?? 'unknown', jobType: r.jobType ?? 'unknown',
      seniority: r.seniority ?? 'unknown', postedAt: r.postedAt ?? null, url, description: String(r.description ?? ''),
      salaryMin: r.salaryMin, salaryMax: r.salaryMax, currency: r.currency, salaryInterval: r.salaryInterval,
      department: r.department, tags: Array.isArray(r.tags) ? r.tags.map(String) : [],
    }];
  });
}

export function useFeed(customBoards: Board[]) {
  const [jobsBySource, setJobsBySource] = useState<Record<string, Job[]>>({});
  const [reports, setReports] = useState<Record<string, SourceReport>>({});
  const [snapshot, setSnapshot] = useState<SnapshotInfo | null>(null);
  const [catalog, setCatalog] = useState<Board[]>([]);
  const started = useRef(new Set<string>());
  const seq = useRef<Record<string, number>>({});
  const lastQuery = useRef('');

  const run = useCallback(async (id: string, label: string, fn: () => Promise<Job[]>) => {
    const mine = (seq.current[id] = (seq.current[id] ?? 0) + 1);
    setReports((r) => ({ ...r, [id]: { id, label, status: 'loading', count: r[id]?.count ?? 0 } }));
    try {
      const jobs = await fn();
      if (seq.current[id] !== mine) return; // a newer request for this source superseded us
      setJobsBySource((d) => ({ ...d, [id]: jobs }));
      setReports((r) => ({ ...r, [id]: { id, label, status: 'ok', count: jobs.length } }));
    } catch (e) {
      if (seq.current[id] !== mine) return;
      setReports((r) => ({ ...r, [id]: { id, label, status: 'error', count: 0, message: e instanceof Error ? e.message : 'Failed' } }));
    }
  }, []);

  // One-time: the board snapshot, the studio catalogue, and the aggregators that need no query.
  useEffect(() => {
    if (started.current.has('init')) return;
    started.current.add('init');

    void run('snapshot', 'Job boards snapshot', async () => {
      const res = await fetch(data('jobs.json'));
      if (!res.ok) throw new Error('No snapshot published yet');
      const body = (await res.json().catch(() => null)) as { generatedAt?: string; searches?: string[]; bySite?: Record<string, number>; status?: Record<string, Partial<SiteStatus>>; jobs?: unknown } | null;
      if (!body || !Array.isArray(body.jobs)) throw new Error('No snapshot published yet');
      const jobs = cleanJobs(body.jobs);
      const bySite: Record<string, number> = {};
      for (const j of jobs) bySite[j.source] = (bySite[j.source] ?? 0) + 1;
      const status: Record<string, SiteStatus> = {};
      for (const [site, st] of Object.entries(body.status ?? {})) {
        if (st && (st.state === 'ok' || st.state === 'partial' || st.state === 'blocked')) status[site] = { state: st.state, searched: Number(st.searched) || 0, of: Number(st.of) || 0 };
      }
      setSnapshot({ generatedAt: String(body.generatedAt ?? ''), searches: (body.searches ?? []).map(String), count: jobs.length, bySite, status });
      return jobs;
    });

    void fetch(data('studios.json'))
      .then((r) => (r.ok ? r.json() : []))
      .then((raw) => setCatalog(cleanBoards(raw)))
      .catch(() => setCatalog([]));

    void run('arbeitnow', 'Arbeitnow', arbeitnow);
    void run('remoteok', 'Remote OK', remoteok);
    void run('remotive', 'Remotive', () => remotive(''));
    void run('jobicy', 'Jobicy', () => jobicy(''));
  }, [run]);

  const boards = useMemo(() => {
    const seen = new Map<string, Board>();
    for (const b of [...ALL_BOARDS, ...catalog, ...customBoards]) if (!seen.has(boardKey(b))) seen.set(boardKey(b), b);
    return [...seen.values()];
  }, [catalog, customBoards]);

  useEffect(() => {
    for (const b of boards) {
      const id = `board:${boardKey(b)}`;
      if (started.current.has(id)) continue;
      started.current.add(id);
      void run(id, b.company, () => fetchBoard(b));
    }
  }, [boards, run]);

  /** Aggregators that filter server-side get the user's own keywords, so we see more than their default page. */
  const refreshQuery = useCallback((text: string) => {
    const q = parseQueryText(text).include.join(' ').trim();
    if (q === lastQuery.current) return;
    lastQuery.current = q;
    void run('remotive', 'Remotive', () => remotive(q));
    void run('jobicy', 'Jobicy', () => jobicy(q.split(' ')[0] ?? ''));
  }, [run]);

  const retryBoard = useCallback((b: Board) => {
    void run(`board:${boardKey(b)}`, b.company, () => fetchBoard(b));
  }, [run]);

  const jobs = useMemo(() => Object.values(jobsBySource).flat(), [jobsBySource]);
  return { jobs, reports, snapshot, boards, refreshQuery, retryBoard };
}

export type Feed = ReturnType<typeof useFeed>;
