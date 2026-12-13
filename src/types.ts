// One normalized shape for every posting, whatever the source.
// Mirrors the useful subset of JobSpy's JobPost so snapshot data and live data merge cleanly.

export type WorkMode = 'remote' | 'hybrid' | 'onsite' | 'unknown';
export type JobType = 'fulltime' | 'parttime' | 'contract' | 'internship' | 'temporary' | 'unknown';
export type Seniority = 'intern' | 'junior' | 'mid' | 'senior' | 'lead' | 'director' | 'unknown';

export interface Job {
  /** Stable id: `${source}:${externalId}`. Used for dedupe and tracking. */
  id: string;
  /** Where the posting was read from, e.g. "greenhouse", "linkedin". */
  source: string;
  /** Human label for the origin, e.g. a studio name or board name. */
  origin: string;
  title: string;
  company: string;
  location: string;
  workMode: WorkMode;
  jobType: JobType;
  seniority: Seniority;
  /** ISO date string, or null when the source does not say. */
  postedAt: string | null;
  url: string;
  /** Plain-text description. Empty when the source list endpoint omits it. */
  description: string;
  salaryMin?: number;
  salaryMax?: number;
  currency?: string;
  /** Salary interval, normalised. */
  salaryInterval?: 'year' | 'month' | 'hour';
  /** Department / team when the source exposes one. */
  department?: string;
  /** Tags the source gave us, lower-cased. */
  tags: string[];
}

export interface SearchQuery {
  text: string;
  /** Where the user wants to work. An empty country means "no preference". */
  place: { country: string; city: string };
  /** Kinds of work (see lib/streams.ts). Empty means every stream. */
  streams: string[];
  workModes: WorkMode[];
  jobTypes: JobType[];
  seniority: Seniority[];
  postedWithinDays: number | null;
  minSalary: number | null;
  /** Skills the user wants to see in the posting. */
  mustHave: string[];
  /** Words that exclude a posting. */
  exclude: string[];
  sources: string[];
}

export type SourceStatus = 'idle' | 'loading' | 'ok' | 'error';

export interface SourceReport {
  id: string;
  label: string;
  status: SourceStatus;
  count: number;
  message?: string;
}

export type Stage = 'saved' | 'applied' | 'interview' | 'offer' | 'rejected';

export interface TrackedJob {
  job: Job;
  stage: Stage;
  note: string;
  updatedAt: string;
}
