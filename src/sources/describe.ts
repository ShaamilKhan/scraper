// Some career-page lists leave out the job text to stay small. This loads it when a job is opened.
import type { Job } from '../types';
import { fetchGreenhouseDescription, fetchSmartRecruitersDescription } from './ats';

const cache = new Map<string, Promise<string>>();

/** A promise for the job's text, or null when this source's list already carries it (or has no per-job endpoint). */
export function loadDescription(job: Job): Promise<string> | null {
  if (job.description) return null;
  const [source, slug, id] = job.id.split(':');
  if (!slug || !id) return null;
  let make: (() => Promise<string>) | null = null;
  if (source === 'greenhouse') make = () => fetchGreenhouseDescription(slug, id);
  else if (source === 'smartrecruiters') make = () => fetchSmartRecruitersDescription(slug, id);
  if (!make) return null;
  let hit = cache.get(job.id);
  if (!hit) {
    hit = make();
    cache.set(job.id, hit);
    hit.catch(() => cache.delete(job.id)); // a failure is retried the next time the job is opened
  }
  return hit;
}
