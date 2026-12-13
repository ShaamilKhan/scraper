import type { Board, AtsProvider } from './ats';

// Boards confirmed live (CORS-open, jobs returned) on 2026-12-13.
// Nothing is listed on a guess: a dead slug would show up as a permanent red row.
// Users add more through "Add a company", which detects the ATS from a careers URL.

// Game and art studios: openings that rarely reach the big job boards.
export const STUDIOS: Board[] = [
  { provider: 'greenhouse', slug: 'riotgames', company: 'Riot Games' },
  { provider: 'greenhouse', slug: 'epicgames', company: 'Epic Games' },
  { provider: 'greenhouse', slug: 'roblox', company: 'Roblox' },
  { provider: 'greenhouse', slug: 'scopely', company: 'Scopely' },
  { provider: 'greenhouse', slug: '2k', company: '2K' },
  { provider: 'greenhouse', slug: 'bungie', company: 'Bungie' },
  { provider: 'greenhouse', slug: 'bethesda', company: 'Bethesda' },
  { provider: 'greenhouse', slug: 'firaxis', company: 'Firaxis Games' },
  { provider: 'smartrecruiters', slug: 'Gameloft', company: 'Gameloft' },
];

// Employers that hire in India. The count is how many of their open roles were in India when checked.
export const INDIA_EMPLOYERS: Board[] = [
  { provider: 'lever', slug: 'paytm', company: 'Paytm' }, // 168
  { provider: 'smartrecruiters', slug: 'swiggy', company: 'Swiggy' }, // 134
  { provider: 'greenhouse', slug: 'okta', company: 'Okta' }, // 102
  { provider: 'greenhouse', slug: 'mongodb', company: 'MongoDB' }, // 86
  { provider: 'greenhouse', slug: 'zscaler', company: 'Zscaler' }, // 84
  { provider: 'lever', slug: 'meesho', company: 'Meesho' }, // 61
  { provider: 'greenhouse', slug: 'databricks', company: 'Databricks' }, // 50
  { provider: 'greenhouse', slug: 'stripe', company: 'Stripe' }, // 50
  { provider: 'greenhouse', slug: 'inmobi', company: 'InMobi' }, // 38
  { provider: 'greenhouse', slug: 'rubrik', company: 'Rubrik' }, // 37
  { provider: 'lever', slug: 'zeta', company: 'Zeta' }, // 28
  { provider: 'smartrecruiters', slug: 'freshworks', company: 'Freshworks' }, // 24
  { provider: 'greenhouse', slug: 'hackerrank', company: 'HackerRank' }, // 17
  { provider: 'lever', slug: 'mindtickle', company: 'Mindtickle' }, // 16
  { provider: 'greenhouse', slug: 'elastic', company: 'Elastic' }, // 11
  { provider: 'greenhouse', slug: 'groww', company: 'Groww' }, // 11
  { provider: 'greenhouse', slug: 'twilio', company: 'Twilio' }, // 10
  { provider: 'ashby', slug: 'atlan', company: 'Atlan' }, // 5
  { provider: 'greenhouse', slug: 'druva', company: 'Druva' }, // 5
  { provider: 'lever', slug: 'cred', company: 'CRED' }, // 5
];

export const ALL_BOARDS: Board[] = [...INDIA_EMPLOYERS, ...STUDIOS];

export interface Aggregator {
  id: 'remotive' | 'arbeitnow' | 'remoteok' | 'jobicy';
  label: string;
  note: string;
}

export const AGGREGATORS: Aggregator[] = [
  { id: 'remotive', label: 'Remotive', note: 'Remote roles, all fields' },
  { id: 'remoteok', label: 'Remote OK', note: 'Remote tech roles, with salary' },
  { id: 'jobicy', label: 'Jobicy', note: 'Remote roles by industry' },
  { id: 'arbeitnow', label: 'Arbeitnow', note: 'Europe, visa-friendly roles' },
];

// ---- Detect an ATS board from any careers URL (port of freehire's atsdetect idea) ----
// Pure string matching, no network. Each pattern captures the board slug.
// The host must start at the string start, right after "//", or after whitespace/quote/bracket.
// It must NOT follow "-" or ".": "evil-boards.greenhouse.io" and "x.jobs.lever.co" are
// look-alike hosts, not the vendor's own.
const B = String.raw`(?:^|\/\/|[\s"'(=<>])`;
const MATCHERS: { provider: AtsProvider; re: RegExp }[] = [
  { provider: 'greenhouse', re: new RegExp(`${B}(?:boards|job-boards)(?:\\.eu)?\\.greenhouse\\.io\\/embed\\/job_board(?:\\/js)?\\?for=([a-z0-9][a-z0-9-]*)`, 'i') },
  { provider: 'greenhouse', re: new RegExp(`${B}(?:boards|job-boards)(?:\\.eu)?\\.greenhouse\\.io\\/([a-z0-9][a-z0-9-]*)`, 'i') },
  { provider: 'lever', re: new RegExp(`${B}jobs\\.(?:eu\\.)?lever\\.co\\/([a-z0-9][a-z0-9-]*)`, 'i') },
  { provider: 'ashby', re: new RegExp(`${B}jobs\\.ashbyhq\\.com\\/([a-z0-9][a-z0-9._-]*)`, 'i') },
  { provider: 'smartrecruiters', re: new RegExp(`${B}(?:jobs|careers)\\.smartrecruiters\\.com\\/([A-Za-z0-9][A-Za-z0-9_-]*)`, 'i') },
];
const RESERVED = new Set(['embed', 'api', 'jobs']);

export function detectBoard(input: string): { provider: AtsProvider; slug: string } | null {
  const s = input.trim();
  if (!s) return null;
  for (const m of MATCHERS) {
    const hit = m.re.exec(s);
    const slug = hit?.[1];
    if (slug && !RESERVED.has(slug.toLowerCase())) return { provider: m.provider, slug };
  }
  return null;
}

export function boardKey(b: Pick<Board, 'provider' | 'slug'>): string {
  return `${b.provider}:${b.slug.toLowerCase()}`;
}
