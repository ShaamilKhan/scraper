import type { Job, Seniority } from '../types';
import { extractSkills } from './skills';
import { EMPTY_PROFILE, profileText, type Experience, type Profile, type Project } from './model';

// ---------------------------------------------------------------------------
// 1. Read the posting
// ---------------------------------------------------------------------------

export interface JobSignals {
  /** Skills the posting lists under requirements / must-haves. */
  required: string[];
  /** Skills mentioned elsewhere (nice-to-have, tooling, culture). */
  preferred: string[];
  /** Every skill found, required first. */
  all: string[];
  /** Significant non-skill words from the title, used for title matching. */
  titleTerms: string[];
}

const REQ_HEADING = /(requirements?|qualifications?|what you('|’)ll need|what we('|’)re looking for|must[- ]have|you have|about you|skills|who you are|minimum)/i;
const NICE_HEADING = /(nice to have|bonus|preferred|plus|desirable|good to have|a plus)/i;

/** Split a posting into required / preferred zones by its own headings. */
export function readPosting(job: Pick<Job, 'title' | 'description' | 'tags'>): JobSignals {
  const lines = job.description.split('\n');
  let zone: 'req' | 'nice' | 'other' = 'other';
  const req: string[] = [], nice: string[] = [], other: string[] = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const isHeading = line.length < 70 && !/[.;]$/.test(line);
    if (isHeading && NICE_HEADING.test(line)) zone = 'nice';
    else if (isHeading && REQ_HEADING.test(line)) zone = 'req';
    else if (isHeading && /^(about|responsibilities|what you('|’)ll do|the role|benefits|perks|who we are|our (team|mission))/i.test(line)) zone = 'other';
    (zone === 'req' ? req : zone === 'nice' ? nice : other).push(line);
  }
  const required = extractSkills(req.join('\n') + '\n' + job.tags.join(' '));
  const preferred = extractSkills(nice.join('\n')).filter((s) => !required.includes(s));
  const elsewhere = extractSkills(other.join('\n')).filter((s) => !required.includes(s) && !preferred.includes(s));
  // The title is a strong signal: a skill named in it is required even if no heading said so.
  const titleSkills = extractSkills(job.title);
  for (const s of titleSkills) if (!required.includes(s)) required.unshift(s);
  const stop = new Set(['the', 'and', 'for', 'with', 'a', 'an', 'of', 'to', 'in', 'at', 'remote', 'hybrid', 'senior', 'junior', 'lead', 'staff', 'principal', 'ii', 'iii', 'i']);
  const titleTerms = (job.title.toLowerCase().match(/[a-z0-9+#.]+/g) ?? []).filter((w) => w.length > 1 && !stop.has(w));
  return { required, preferred: [...preferred, ...elsewhere], all: [...required, ...preferred, ...elsewhere], titleTerms };
}

// ---------------------------------------------------------------------------
// 2. Score the match (deterministic; an unverifiable category leaves the denominator)
// ---------------------------------------------------------------------------

export interface Category { id: string; label: string; weight: number; earned: number; available: boolean; detail: string }
export interface MatchResult {
  score: number;
  categories: Category[];
  matched: string[];
  missingRequired: string[];
  missingPreferred: string[];
}

const SENIORITY_ORDER: Seniority[] = ['intern', 'junior', 'mid', 'senior', 'lead', 'director'];

/** Rough seniority of the candidate from their most recent role titles. */
export function profileSeniority(p: Profile): Seniority {
  const titles = p.experience.map((e) => e.role.toLowerCase()).join(' ');
  if (!titles) return 'unknown';
  if (/director|head of|vp\b/.test(titles)) return 'director';
  if (/lead|principal|staff|architect|manager/.test(titles)) return 'lead';
  if (/senior|\bsr\b/.test(titles)) return 'senior';
  if (/junior|\bjr\b|graduate|associate/.test(titles)) return 'junior';
  if (/intern|trainee/.test(titles)) return 'intern';
  return 'mid';
}

export function scoreMatch(p: Profile, job: Job, signals = readPosting(job)): MatchResult {
  const have = new Set(extractSkills(profileText(p)).concat(p.skills.flatMap((s) => extractSkills(s).concat(s))));
  const haveLower = new Set([...have].map((s) => s.toLowerCase()));
  const has = (s: string) => haveLower.has(s.toLowerCase());

  const matchedRequired = signals.required.filter(has);
  const matchedPreferred = signals.preferred.filter(has);
  const missingRequired = signals.required.filter((s) => !has(s));
  const missingPreferred = signals.preferred.filter((s) => !has(s));

  const cats: Category[] = [];

  // Requirements coverage — 40
  cats.push({
    id: 'requirements', label: 'Requirements', weight: 40, available: signals.required.length > 0,
    earned: signals.required.length ? (matchedRequired.length / signals.required.length) * 40 : 0,
    detail: signals.required.length ? `${matchedRequired.length} of ${signals.required.length} required skills` : 'No recognisable requirements in the posting',
  });
  // Keyword match — 30 (all recognised skills, required weighted 2x)
  const wAll = signals.required.length * 2 + signals.preferred.length;
  const wHit = matchedRequired.length * 2 + matchedPreferred.length;
  cats.push({
    id: 'keywords', label: 'Keywords', weight: 30, available: wAll > 0,
    earned: wAll ? (wHit / wAll) * 30 : 0,
    detail: wAll ? `${matchedRequired.length + matchedPreferred.length} of ${signals.all.length} posting keywords` : 'No recognisable keywords',
  });
  // Title match — 20
  const profText = `${p.headline} ${p.experience.map((e) => e.role).join(' ')}`.toLowerCase();
  const titleHits = signals.titleTerms.filter((t) => profText.includes(t));
  cats.push({
    id: 'title', label: 'Job title', weight: 20, available: signals.titleTerms.length > 0 && profText.trim().length > 0,
    earned: signals.titleTerms.length ? (titleHits.length / signals.titleTerms.length) * 20 : 0,
    detail: titleHits.length ? `Your roles echo “${titleHits.join(', ')}”` : 'No title overlap with your roles or headline',
  });
  // Seniority fit — 10
  const mine = profileSeniority(p);
  const unavailable = job.seniority === 'unknown' || mine === 'unknown';
  let sen = 0;
  if (!unavailable) {
    const gap = Math.abs(SENIORITY_ORDER.indexOf(mine) - SENIORITY_ORDER.indexOf(job.seniority));
    sen = gap === 0 ? 10 : gap === 1 ? 6 : gap === 2 ? 2 : 0;
  }
  cats.push({
    id: 'seniority', label: 'Seniority', weight: 10, available: !unavailable, earned: sen,
    detail: unavailable ? 'Posting or profile does not state a level' : `You read as ${mine}, role is ${job.seniority}`,
  });

  const avail = cats.filter((c) => c.available);
  const denom = avail.reduce((n, c) => n + c.weight, 0);
  const score = denom ? Math.round((avail.reduce((n, c) => n + c.earned, 0) / denom) * 100) : 0;
  return { score, categories: cats, matched: [...matchedRequired, ...matchedPreferred], missingRequired, missingPreferred };
}

// ---------------------------------------------------------------------------
// 3. Tailor: select and order the user's own facts for this posting
// ---------------------------------------------------------------------------

export interface TailoredResume {
  profile: Profile;
  summary: string;
  skills: string[];
  /** What changed relative to the base profile, in plain words. */
  changes: string[];
}

function relevance(text: string, wanted: string[]): number {
  if (!wanted.length) return 0;
  const found = new Set(extractSkills(text));
  let s = 0;
  wanted.forEach((w, i) => { if (found.has(w)) s += wanted.length - i; }); // earlier (required) terms weigh more
  return s;
}

const HAS_METRIC = /\d+\s?(%|x|k\b|m\b|ms|fps|users|players|downloads|dau|mau|hours|days|weeks|people|engineers|studios|titles)|\$\s?\d|\b\d{2,}\b/i;

function pickBullets(bullets: string[], wanted: string[], max: number): string[] {
  return bullets
    .map((b, i) => ({ b, i, s: relevance(b, wanted) * 10 + (HAS_METRIC.test(b) ? 2 : 0) }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .slice(0, max)
    .sort((a, b) => a.i - b.i) // keep the user's original chronological order within a role
    .map((x) => x.b);
}

export function tailor(base: Profile, job: Job, signals = readPosting(job)): TailoredResume {
  const wanted = signals.all;
  const changes: string[] = [];

  // Skills: user's own skills, job-relevant first. Never add a skill the user did not list or write about.
  const mentioned = new Set(extractSkills(profileText(base)));
  const userSkills = [...new Set([...base.skills, ...mentioned])];
  const rank = (s: string) => { const i = wanted.findIndex((w) => w.toLowerCase() === s.toLowerCase()); return i === -1 ? 1e6 : i; };
  const skills = [...userSkills].sort((a, b) => rank(a) - rank(b));
  const front = skills.filter((s) => rank(s) < 1e6).length;
  if (front) changes.push(`Moved ${front} skills the posting asks for to the front of your skills list.`);

  // Experience: roles keep reverse-chronological order; bullets inside are chosen by relevance.
  const experience: Experience[] = base.experience.map((e, idx) => {
    const cap = idx === 0 ? 6 : idx === 1 ? 4 : 3;
    const bullets = pickBullets(e.bullets, wanted, cap);
    if (bullets.length < e.bullets.length) changes.push(`Kept the ${bullets.length} most relevant of ${e.bullets.length} bullets at ${e.company || e.role}.`);
    return { ...e, bullets };
  });

  // Projects: top 3 by relevance — cheaper to trim here than in work history.
  const projScore = (p: Project) => relevance(`${p.name} ${p.stack.join(' ')} ${p.bullets.join(' ')}`, wanted);
  const projects = [...base.projects].sort((a, b) => projScore(b) - projScore(a)).slice(0, 3)
    .map((p) => ({ ...p, bullets: pickBullets(p.bullets, wanted, 3) }));
  if (base.projects.length > projects.length) changes.push(`Showing your ${projects.length} most relevant of ${base.projects.length} projects.`);

  // Summary: the user's own summary wins. Otherwise assemble one strictly from their facts.
  let summary = base.summary.trim();
  if (!summary) {
    const top = skills.filter((s) => rank(s) < 1e6).slice(0, 4);
    const lead = base.experience[0];
    // Only the user's own words: their headline, else their latest role title. Never the job's title,
    // which would claim a title they never held.
    const who = base.headline.trim() || lead?.role.trim() || '';
    const first = [who, top.length ? `${who ? 'with ' : 'Experienced in '}hands-on experience in ${listJoin(top)}` : '']
      .filter(Boolean).join(' ');
    const recent = lead && lead.role.trim() && lead.company.trim() ? `Most recently ${lead.role.trim()} at ${lead.company.trim()}.` : '';
    summary = [first ? `${first}.` : '', recent].filter(Boolean).join(' ').replace(/\s+\./g, '.');
    if (summary) changes.push('Wrote a summary from your own headline, skills and latest role. Edit it to sound like you.');
  }

  return { profile: { ...base, experience, projects, skills }, summary, skills, changes };
}

function listJoin(xs: string[]): string {
  if (xs.length <= 1) return xs.join('');
  return `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;
}

// ---------------------------------------------------------------------------
// 4. ATS checks on the rendered text
// ---------------------------------------------------------------------------

export type Severity = 'pass' | 'warn' | 'fail';
export interface AtsCheck { id: string; label: string; severity: Severity; detail: string }

export function atsCheck(t: TailoredResume, job?: Job): AtsCheck[] {
  const p = t.profile;
  const text = renderPlainText(t);
  const words = text.split(/\s+/).filter(Boolean).length;
  const out: AtsCheck[] = [];
  const add = (id: string, label: string, ok: boolean, detail: string, soft = false) =>
    out.push({ id, label, severity: ok ? 'pass' : soft ? 'warn' : 'fail', detail });

  add('contact', 'Contact details', !!(p.contact.name && p.contact.email), p.contact.name && p.contact.email ? 'Name and email present as plain text' : 'Add your name and email; parsers read them first');
  add('phone', 'Phone number', !!p.contact.phone, p.contact.phone ? 'Present' : 'Optional, but many recruiters expect one', true);
  add('sections', 'Standard headings', p.experience.length > 0 && p.skills.length > 0, 'Uses Experience, Skills, Education, the headings ATS parsers look for');
  add('length', 'Length', words >= 250 && words <= 900, `${words} words. Aim for 250 to 900, which fits one or two pages`, true);
  const bullets = [...p.experience.flatMap((e) => e.bullets), ...p.projects.flatMap((x) => x.bullets)];
  const withMetric = bullets.filter((b) => HAS_METRIC.test(b)).length;
  add('metrics', 'Measurable results', bullets.length === 0 || withMetric / bullets.length >= 0.3, `${withMetric} of ${bullets.length} bullets carry a number. Recruiters skim for them`, true);
  const long = bullets.filter((b) => b.split(/\s+/).length > 35).length;
  add('bullets', 'Bullet length', long === 0, long ? `${long} bullets run past 35 words; split or trim them` : 'All bullets are scannable', true);
  const weak = bullets.filter((b) => /^(responsible for|worked on|helped|assisted|duties included)/i.test(b.trim())).length;
  add('verbs', 'Strong opening verbs', weak === 0, weak ? `${weak} bullets open with a weak phrase like “responsible for”` : 'Bullets open with action verbs', true);
  add('layout', 'Layout', true, 'Single column, no tables, text boxes or images, so every parser reads it in order');
  add('dates', 'Dates', p.experience.every((e) => e.start.trim().length > 0), p.experience.every((e) => e.start.trim()) ? 'Every role has dates' : 'Some roles are missing dates', true);
  if (job) {
    const sig = readPosting(job);
    const inResume = new Set(extractSkills(text));
    const hit = sig.required.filter((s) => inResume.has(s));
    add('keywords', 'Posting keywords on the page', sig.required.length === 0 || hit.length / sig.required.length >= 0.6,
      sig.required.length ? `${hit.length} of ${sig.required.length} required keywords appear in the resume text` : 'Posting lists no recognisable requirements', true);
  }
  return out;
}

// ---------------------------------------------------------------------------
// 5. Render (shared by the preview, the .txt export and the ATS check)
// ---------------------------------------------------------------------------

export function renderPlainText(t: TailoredResume): string {
  const p = t.profile;
  const c = p.contact;
  const out: string[] = [];
  out.push(c.name.toUpperCase());
  out.push([c.email, c.phone, c.location, ...c.links.map((l) => l.url)].filter(Boolean).join(' | '));
  if (t.summary) out.push('', 'SUMMARY', t.summary);
  if (t.skills.length) out.push('', 'SKILLS', t.skills.join(', '));
  if (p.experience.length) {
    out.push('', 'EXPERIENCE');
    for (const e of p.experience) {
      out.push(`${e.role}, ${e.company}${e.location ? ', ' + e.location : ''} (${[e.start, e.end].filter(Boolean).join(' – ')})`);
      e.bullets.forEach((b) => out.push(`- ${b}`));
      out.push('');
    }
  }
  if (p.projects.length) {
    out.push('PROJECTS');
    for (const x of p.projects) {
      out.push(`${x.name}${x.stack.length ? ' (' + x.stack.join(', ') + ')' : ''}${x.link ? ' - ' + x.link : ''}`);
      x.bullets.forEach((b) => out.push(`- ${b}`));
      out.push('');
    }
  }
  if (p.education.length) {
    out.push('EDUCATION');
    for (const e of p.education) out.push(`${e.degree}, ${e.school} (${[e.start, e.end].filter(Boolean).join(' – ')})${e.details ? ' - ' + e.details : ''}`);
  }
  if (p.certifications.length) out.push('', 'CERTIFICATIONS', p.certifications.join(', '));
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

export { EMPTY_PROFILE };
