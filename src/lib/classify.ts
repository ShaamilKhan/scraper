import type { JobType, Seniority, WorkMode } from '../types';

// Dictionary-driven classification. Like freehire's approach: when nothing matches we say
// "unknown" rather than guess, so a filter never returns a confidently wrong result.

export function inferSeniority(title: string, hint = ''): Seniority {
  const t = `${title} ${hint}`.toLowerCase();
  if (/\b(intern|internship|working student|werkstudent|co-?op|apprentice)\b/.test(t)) return 'intern';
  if (/\b(director|head of|vp|vice president|chief)\b/.test(t)) return 'director';
  if (/\b(lead|principal|staff|architect|manager)\b/.test(t)) return 'lead';
  if (/\b(senior|sr\.?|iii|iv)\b/.test(t)) return 'senior';
  if (/\b(junior|jr\.?|graduate|entry[- ]level|associate|i\b(?!\w))/.test(t)) return 'junior';
  if (/\b(mid|intermediate|ii)\b/.test(t)) return 'mid';
  return 'unknown';
}

export function inferWorkMode(location: string, extra = '', remoteFlag?: boolean, hybridFlag?: boolean): WorkMode {
  const t = `${location} ${extra}`.toLowerCase();
  if (hybridFlag || /\bhybrid\b/.test(t)) return 'hybrid';
  if (remoteFlag || /\b(remote|work from home|wfh|anywhere|distributed)\b/.test(t)) return 'remote';
  if (/\b(on-?site|in[- ]office|in[- ]person)\b/.test(t)) return 'onsite';
  return 'unknown';
}

export function inferJobType(raw: string): JobType {
  const t = raw.toLowerCase().replace(/[_-]/g, ' ');
  if (/intern/.test(t)) return 'internship';
  if (/part ?time/.test(t)) return 'parttime';
  if (/contract|freelance|consult/.test(t)) return 'contract';
  if (/temp/.test(t)) return 'temporary';
  if (/full ?time|permanent|regular/.test(t)) return 'fulltime';
  return 'unknown';
}
