import type { Job, SearchQuery } from '../types';
import { annualSalary, dedupeKey, normalizeWords } from './text';
import { locationKey, matchesPlace, placeFit } from './places';
import { streamOf } from './streams';

const CAREER_SOURCES = new Set(['greenhouse', 'lever', 'ashby', 'smartrecruiters']);
const BOARD_SOURCES = new Set(['linkedin', 'indeed', 'glassdoor', 'zip_recruiter', 'google', 'naukri', 'bayt', 'seek', 'bdjobs', 'hellowork']);

/** The filter group a posting belongs to: employer career pages, big job boards, or its own feed. */
export function groupOf(source: string): string {
  if (CAREER_SOURCES.has(source)) return 'careers';
  if (BOARD_SOURCES.has(source)) return 'boards';
  return source;
}

export const EMPTY_QUERY: SearchQuery = {
  text: '', place: { country: '', city: '' }, streams: [], workModes: [], jobTypes: [], seniority: [],
  postedWithinDays: null, minSalary: null, mustHave: [], exclude: [], sources: [],
};

/** What a visitor sees on their first visit: India, any city. Everything else is one dropdown away. */
export const DEFAULT_QUERY: SearchQuery = { ...EMPTY_QUERY, place: { country: 'in', city: '' } };

/** The currency the salary filter speaks, taken from the chosen country. */
export function currencyFor(country: string): string {
  return ({ in: 'INR', gb: 'GBP', de: 'EUR', fr: 'EUR', nl: 'EUR', ie: 'EUR', pl: 'PLN', ca: 'CAD', au: 'AUD', sg: 'SGD', ae: 'AED' } as Record<string, string>)[country] ?? 'USD';
}

/** Split `"unreal engine" -intern senior` style text into required phrases and exclusions. */
export function parseQueryText(text: string): { include: string[]; exclude: string[] } {
  const include: string[] = [];
  const exclude: string[] = [];
  for (const m of text.matchAll(/(-?)"([^"]+)"|(-?)(\S+)/g)) {
    const neg = (m[1] ?? m[3]) === '-';
    const term = (m[2] ?? m[4] ?? '').toLowerCase();
    if (!term) continue;
    (neg ? exclude : include).push(term);
  }
  return { include, exclude };
}

function matchesText(job: Job, include: string[], exclude: string[], mustHave: string[], banned: string[]): boolean {
  const title = job.title.toLowerCase();
  const haystack = `${title} ${job.company.toLowerCase()} ${job.department?.toLowerCase() ?? ''} ${job.tags.join(' ')} ${job.description.toLowerCase()}`;
  const titleHit = (t: string) => title.includes(t);
  // Every include term must appear somewhere; terms in the title are scored higher in rank().
  if (!include.every((t) => haystack.includes(t) || titleHit(t))) return false;
  if (exclude.some((t) => haystack.includes(t))) return false;
  if (mustHave.length && !mustHave.every((t) => haystack.includes(t.toLowerCase()))) return false;
  if (banned.length && banned.some((t) => haystack.includes(t.toLowerCase()))) return false;
  return true;
}

export function filterJobs(jobs: Job[], q: SearchQuery, now = Date.now()): Job[] {
  const { include, exclude } = parseQueryText(q.text);
  const money = currencyFor(q.place.country);
  const cutoff = q.postedWithinDays ? now - q.postedWithinDays * 86_400_000 : null;

  return jobs.filter((j) => {
    if (q.sources.length && !q.sources.includes(groupOf(j.source))) return false;
    if (q.workModes.length && !q.workModes.includes(j.workMode)) return false;
    if (q.jobTypes.length && !q.jobTypes.includes(j.jobType)) return false;
    if (q.seniority.length && !q.seniority.includes(j.seniority)) return false;
    if (q.streams.length && !q.streams.includes(streamOf(j))) return false;
    if (!matchesPlace(j.location, j.workMode === 'remote', q.place)) return false;
    if (cutoff !== null) {
      // An undated posting is kept: dropping it would hide real openings from sources that omit dates.
      if (j.postedAt && new Date(j.postedAt).getTime() < cutoff) return false;
    }
    if (q.minSalary) {
      // Only a salary in the filter's own currency can be compared. No salary, or one in another
      // currency, means "unknown", not "too low", so the posting stays in the results.
      if ((j.currency ?? 'USD') === money) {
        const top = annualSalary(j.salaryMax ?? j.salaryMin, j.salaryInterval);
        if (top !== undefined && top < q.minSalary) return false;
      }
    }
    return matchesText(j, include, exclude, q.mustHave, q.exclude);
  });
}

/** Title hits outrank description hits; newer outranks older. */
export function rank(jobs: Job[], q: SearchQuery, now = Date.now()): Job[] {
  const { include } = parseQueryText(q.text);
  const score = (j: Job) => {
    const title = j.title.toLowerCase();
    // A job in the chosen city beats one in the country, which beats a remote role open to anyone.
    let s = placeFit(j.location, q.place) * 3;
    for (const t of include) {
      if (title === t) s += 8;
      else if (title.includes(t)) s += 5;
      else if (j.department?.toLowerCase().includes(t)) s += 2;
    }
    if (j.postedAt) {
      const days = (now - new Date(j.postedAt).getTime()) / 86_400_000;
      s += Math.max(0, 3 - days / 10);
    }
    return s;
  };
  return [...jobs].sort((a, b) => score(b) - score(a));
}

/**
 * Collapse the same role seen on several sources. The employer's own board wins over an
 * aggregator copy, because it is the original and its link goes straight to the apply form.
 */
const SOURCE_PRIORITY: Record<string, number> = {
  greenhouse: 0, lever: 0, ashby: 0, smartrecruiters: 0,
  linkedin: 2, indeed: 2, glassdoor: 2, naukri: 2, zip_recruiter: 2, google: 2,
};

export function dedupe(jobs: Job[]): Job[] {
  const best = new Map<string, Job>();
  for (const j of jobs) {
    // A remote role listed once per country list is one opening, so location is not part of its key.
    const k = dedupeKey(j.title, j.company, j.workMode === 'remote' ? '' : locationKey(j.location));
    const cur = best.get(k);
    if (!cur) { best.set(k, j); continue; }
    const pj = SOURCE_PRIORITY[j.source] ?? 1;
    const pc = SOURCE_PRIORITY[cur.source] ?? 1;
    if (pj < pc || (pj === pc && j.description.length > cur.description.length)) best.set(k, j);
  }
  return [...best.values()];
}

export function daysAgo(iso: string | null, now = Date.now()): number | null {
  if (!iso) return null;
  return Math.max(0, Math.floor((now - new Date(iso).getTime()) / 86_400_000));
}

export function formatAge(iso: string | null, now = Date.now()): string {
  const d = daysAgo(iso, now);
  if (d === null) return '';
  if (d === 0) return 'Today';
  if (d === 1) return 'Yesterday';
  if (d < 14) return `${d} days ago`;
  if (d < 60) return `${Math.floor(d / 7)} weeks ago`;
  return `${Math.floor(d / 30)} months ago`;
}

export function formatSalary(j: Job): string {
  if (j.salaryMin === undefined && j.salaryMax === undefined) return '';
  const lo = j.salaryMin, hi = j.salaryMax;
  const top = (hi ?? lo) as number;
  if (!top) return '';
  const per = j.salaryInterval === 'hour' ? '/hr' : j.salaryInterval === 'month' ? '/mo' : '';
  if (j.currency === 'INR') {
    // Indian pay is quoted in lakhs a year (LPA) and thousands a month.
    const fmt = (n: number) => {
      if (j.salaryInterval === 'month' || n < 100_000) return n >= 1000 ? `${Math.round(n / 1000)}k` : String(n);
      const l = n / 100_000;
      return `${Number.isInteger(l) ? l : l.toFixed(1)}`;
    };
    const unit = per || (top >= 100_000 ? ' LPA' : '/yr');
    return lo && hi && lo !== hi ? `₹${fmt(lo)} – ${fmt(hi)}${unit}` : `₹${fmt(top)}${unit}`;
  }
  const cur = j.currency === 'EUR' ? '€' : j.currency === 'GBP' ? '£' : j.currency && j.currency !== 'USD' ? `${j.currency} ` : '$';
  const short = (n: number) => (n >= 1000 ? `${Math.round(n / 1000)}k` : String(n));
  if (lo && hi && lo !== hi) return `${cur}${short(lo)} – ${short(hi)}${per}`;
  return `${cur}${short(top)}${per}`;
}

export { normalizeWords };
