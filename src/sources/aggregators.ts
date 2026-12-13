// Open aggregator boards that allow browser requests. Each takes the search text server-side
// where the API supports it, then everything is filtered again client-side in lib/search.ts.

import type { Job } from '../types';
import { inferJobType, inferSeniority, inferWorkMode } from '../lib/classify';
import { htmlToText, parseSalaryText } from '../lib/text';
import { getJson } from './http';

const iso = (v: string | number | null | undefined): string | null => {
  if (v === null || v === undefined || v === '') return null;
  const d = new Date(typeof v === 'number' && v < 1e12 ? v * 1000 : v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

interface RemotiveJob {
  id: number; url: string; title: string; company_name: string; category: string; tags: string[];
  job_type: string; publication_date: string; candidate_required_location: string;
  salary: string; description: string;
}

export async function remotive(query: string): Promise<Job[]> {
  const q = query ? `&search=${encodeURIComponent(query)}` : '';
  const data = await getJson<{ jobs: RemotiveJob[] }>(`https://remotive.com/api/remote-jobs?limit=100${q}`);
  return data.jobs.map((j) => {
    const sal = parseSalaryText(j.salary);
    return {
      id: `remotive:${j.id}`, source: 'remotive', origin: 'Remotive', title: j.title, company: j.company_name,
      location: j.candidate_required_location || 'Worldwide', workMode: 'remote' as const,
      jobType: inferJobType(j.job_type), seniority: inferSeniority(j.title), postedAt: iso(j.publication_date),
      url: j.url, description: htmlToText(j.description), department: j.category,
      salaryMin: sal.min, salaryMax: sal.max, currency: sal.currency, salaryInterval: sal.interval,
      tags: j.tags.map((t) => t.toLowerCase()),
    };
  });
}

interface ArbeitnowJob {
  slug: string; company_name: string; title: string; description: string; remote: boolean;
  url: string; tags: string[]; job_types: string[]; location: string; created_at: number;
}

export async function arbeitnow(): Promise<Job[]> {
  const data = await getJson<{ data: ArbeitnowJob[] }>('https://www.arbeitnow.com/api/job-board-api');
  return data.data.map((j) => ({
    id: `arbeitnow:${j.slug}`, source: 'arbeitnow', origin: 'Arbeitnow', title: j.title, company: j.company_name,
    location: j.location, workMode: inferWorkMode(j.location, '', j.remote),
    jobType: inferJobType(j.job_types.join(' ')), seniority: inferSeniority(j.title), postedAt: iso(j.created_at),
    url: j.url, description: htmlToText(j.description), tags: j.tags.map((t) => t.toLowerCase()),
  }));
}

interface RemoteOkJob {
  id?: string; slug?: string; date?: string; company?: string; position?: string; tags?: string[];
  description?: string; location?: string; url?: string; salary_min?: number; salary_max?: number;
}

export async function remoteok(): Promise<Job[]> {
  const data = await getJson<RemoteOkJob[]>('https://remoteok.com/api');
  // The first element is a legal notice, not a job.
  return data.filter((j) => j.position && j.company).map((j) => ({
    id: `remoteok:${j.id ?? j.slug}`, source: 'remoteok', origin: 'Remote OK', title: j.position ?? '', company: j.company ?? '',
    location: j.location || 'Worldwide', workMode: 'remote' as const, jobType: 'unknown' as const,
    seniority: inferSeniority(j.position ?? ''), postedAt: iso(j.date), url: j.url ?? '',
    description: htmlToText(j.description),
    salaryMin: j.salary_min || undefined, salaryMax: j.salary_max || undefined,
    currency: j.salary_min ? 'USD' : undefined, salaryInterval: j.salary_min ? ('year' as const) : undefined,
    tags: (j.tags ?? []).map((t) => t.toLowerCase()),
  }));
}

interface JobicyJob {
  id: number; url: string; jobTitle: string; companyName: string; jobIndustry: string[]; jobType: string[];
  jobGeo: string; jobLevel: string; jobDescription: string; pubDate: string;
}

export async function jobicy(query: string): Promise<Job[]> {
  const q = query ? `&tag=${encodeURIComponent(query)}` : '';
  const data = await getJson<{ jobs: JobicyJob[] }>(`https://jobicy.com/api/v2/remote-jobs?count=50${q}`);
  return data.jobs.map((j) => ({
    id: `jobicy:${j.id}`, source: 'jobicy', origin: 'Jobicy', title: j.jobTitle, company: j.companyName,
    location: j.jobGeo, workMode: 'remote' as const, jobType: inferJobType(j.jobType.join(' ')),
    seniority: inferSeniority(j.jobTitle, j.jobLevel), postedAt: iso(j.pubDate), url: j.url,
    description: htmlToText(j.jobDescription), department: j.jobIndustry[0], tags: [],
  }));
}
