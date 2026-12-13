// Direct-from-employer adapters. These read the public JSON API behind a company's own
// careers page (Greenhouse, Lever, Ashby, SmartRecruiters). Every one answers with
// `access-control-allow-origin: *`, so they run in the browser with no proxy.
// This is how we reach postings that never reach LinkedIn or Indeed.

import type { Job } from '../types';
import { inferJobType, inferSeniority, inferWorkMode } from '../lib/classify';
import { htmlToText } from '../lib/text';
import { getJson } from './http';

export type AtsProvider = 'greenhouse' | 'lever' | 'ashby' | 'smartrecruiters';

export interface Board {
  provider: AtsProvider;
  /** The board slug the ATS uses in its API URL. */
  slug: string;
  /** Display name of the employer. */
  company: string;
}

const iso = (v: string | number | null | undefined): string | null => {
  if (v === null || v === undefined || v === '') return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

// ---------- Greenhouse ----------
interface GhJob {
  id: number;
  title: string;
  absolute_url: string;
  updated_at?: string;
  first_published?: string;
  location?: { name?: string };
  content?: string;
  departments?: { name: string }[];
  metadata?: { name: string; value: unknown }[] | null;
}

async function greenhouse(b: Board): Promise<Job[]> {
  // The list without ?content=true is about a tenth the size. A job's text is fetched when it is opened.
  const data = await getJson<{ jobs: GhJob[] }>(`https://boards-api.greenhouse.io/v1/boards/${b.slug}/jobs`);
  return data.jobs.map((j) => {
    const loc = j.location?.name ?? '';
    const meta = Object.fromEntries((j.metadata ?? []).map((m) => [m.name, m.value]));
    const employment = String(meta['Employment Type'] ?? meta['Time Type'] ?? '');
    return {
      id: `greenhouse:${b.slug}:${j.id}`,
      source: 'greenhouse',
      origin: b.company,
      title: j.title,
      company: b.company,
      location: loc,
      workMode: inferWorkMode(loc, j.title),
      jobType: inferJobType(employment),
      seniority: inferSeniority(j.title, employment),
      postedAt: iso(j.first_published ?? j.updated_at),
      url: j.absolute_url,
      description: htmlToText(j.content),
      department: j.departments?.[0]?.name,
      tags: [],
    };
  });
}

// ---------- Lever ----------
interface LeverJob {
  id: string;
  text: string;
  hostedUrl: string;
  createdAt?: number;
  workplaceType?: string;
  descriptionPlain?: string;
  categories?: { location?: string; team?: string; commitment?: string; department?: string };
  salaryRange?: { min?: number; max?: number; currency?: string; interval?: string };
}

async function lever(b: Board): Promise<Job[]> {
  const data = await getJson<LeverJob[]>(`https://api.lever.co/v0/postings/${b.slug}?mode=json`);
  return data.map((j) => {
    const loc = j.categories?.location ?? '';
    const interval = /hour/i.test(j.salaryRange?.interval ?? '') ? 'hour' : /month/i.test(j.salaryRange?.interval ?? '') ? 'month' : 'year';
    return {
      id: `lever:${b.slug}:${j.id}`,
      source: 'lever',
      origin: b.company,
      title: j.text,
      company: b.company,
      location: loc,
      workMode: inferWorkMode(loc, j.workplaceType ?? ''),
      jobType: inferJobType(j.categories?.commitment ?? ''),
      seniority: inferSeniority(j.text),
      postedAt: iso(j.createdAt),
      url: j.hostedUrl,
      description: j.descriptionPlain ?? '',
      department: j.categories?.team ?? j.categories?.department,
      salaryMin: j.salaryRange?.min,
      salaryMax: j.salaryRange?.max,
      currency: j.salaryRange?.currency,
      salaryInterval: j.salaryRange ? interval : undefined,
      tags: [],
    };
  });
}

// ---------- Ashby ----------
interface AshbyJob {
  id: string;
  title: string;
  department?: string;
  team?: string;
  employmentType?: string;
  location?: string;
  isRemote?: boolean;
  isListed?: boolean;
  workplaceType?: string;
  publishedAt?: string;
  jobUrl: string;
  descriptionPlain?: string;
  compensation?: {
    summaryComponents?: { compensationType?: string; interval?: string; currencyCode?: string; minValue?: number; maxValue?: number }[];
  };
}

async function ashby(b: Board): Promise<Job[]> {
  const data = await getJson<{ jobs: AshbyJob[] }>(
    `https://api.ashbyhq.com/posting-api/job-board/${b.slug}?includeCompensation=true`,
  );
  return data.jobs
    .filter((j) => j.isListed !== false)
    .map((j) => {
      const salary = j.compensation?.summaryComponents?.find((c) => c.compensationType === 'Salary');
      const loc = j.location ?? '';
      return {
        id: `ashby:${b.slug}:${j.id}`,
        source: 'ashby',
        origin: b.company,
        title: j.title,
        company: b.company,
        location: loc,
        workMode: inferWorkMode(loc, j.workplaceType ?? '', j.isRemote && !j.workplaceType),
        jobType: inferJobType(j.employmentType ?? ''),
        seniority: inferSeniority(j.title),
        postedAt: iso(j.publishedAt),
        url: j.jobUrl,
        description: j.descriptionPlain ?? '',
        department: j.department ?? j.team,
        salaryMin: salary?.minValue,
        salaryMax: salary?.maxValue,
        currency: salary?.currencyCode,
        salaryInterval: /MONTH/i.test(salary?.interval ?? '') ? 'month' : /HOUR/i.test(salary?.interval ?? '') ? 'hour' : 'year',
        tags: [],
      } satisfies Job;
    });
}

// ---------- SmartRecruiters ----------
interface SrPosting {
  id: string;
  name: string;
  releasedDate?: string;
  location?: { fullLocation?: string; remote?: boolean; hybrid?: boolean };
  department?: { label?: string };
  typeOfEmployment?: { label?: string };
  experienceLevel?: { label?: string };
}

async function smartrecruiters(b: Board): Promise<Job[]> {
  const out: Job[] = [];
  // The list endpoint pages at 100. Cap at 5 pages so one huge board cannot stall a search.
  for (let offset = 0; offset < 500; offset += 100) {
    const page = await getJson<{ content: SrPosting[]; totalFound: number }>(
      `https://api.smartrecruiters.com/v1/companies/${b.slug}/postings?limit=100&offset=${offset}`,
    );
    for (const j of page.content) {
      const loc = j.location?.fullLocation ?? '';
      out.push({
        id: `smartrecruiters:${b.slug}:${j.id}`,
        source: 'smartrecruiters',
        origin: b.company,
        title: j.name,
        company: b.company,
        location: loc,
        workMode: inferWorkMode(loc, '', j.location?.remote, j.location?.hybrid),
        jobType: inferJobType(j.typeOfEmployment?.label ?? ''),
        seniority: inferSeniority(j.name, j.experienceLevel?.label ?? ''),
        postedAt: iso(j.releasedDate),
        url: `https://jobs.smartrecruiters.com/${b.slug}/${j.id}`,
        // The list endpoint carries no description; it is fetched on demand in the detail view.
        description: '',
        department: j.department?.label,
        tags: [],
      });
    }
    if (offset + 100 >= page.totalFound) break;
  }
  return out;
}

export async function fetchBoard(b: Board): Promise<Job[]> {
  switch (b.provider) {
    case 'greenhouse': return greenhouse(b);
    case 'lever': return lever(b);
    case 'ashby': return ashby(b);
    case 'smartrecruiters': return smartrecruiters(b);
  }
}

/** Fetch one Greenhouse posting's text, since the cheap list endpoint omits it. */
export async function fetchGreenhouseDescription(slug: string, id: string): Promise<string> {
  const d = await getJson<{ content?: string }>(`https://boards-api.greenhouse.io/v1/boards/${slug}/jobs/${id}`);
  return htmlToText(d.content);
}

/** Fetch a SmartRecruiters description lazily, since its list endpoint omits it. */
export async function fetchSmartRecruitersDescription(slug: string, id: string): Promise<string> {
  const d = await getJson<{ jobAd?: { sections?: Record<string, { text?: string }> } }>(
    `https://api.smartrecruiters.com/v1/companies/${slug}/postings/${id}`,
  );
  const s = d.jobAd?.sections ?? {};
  return htmlToText(['companyDescription', 'jobDescription', 'qualifications', 'additionalInformation']
    .map((k) => s[k]?.text ?? '').join('\n\n'));
}
