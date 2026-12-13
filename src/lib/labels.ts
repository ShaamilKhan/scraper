import type { JobType, Seniority, Stage, WorkMode } from '../types';

export const WORK_LABEL: Record<WorkMode, string> = { remote: 'Remote', hybrid: 'Hybrid', onsite: 'On-site', unknown: '' };
export const TYPE_LABEL: Record<JobType, string> = {
  fulltime: 'Full-time', parttime: 'Part-time', contract: 'Contract', internship: 'Internship', temporary: 'Temporary', unknown: '',
};
export const LEVEL_LABEL: Record<Seniority, string> = {
  intern: 'Intern', junior: 'Junior', mid: 'Mid', senior: 'Senior', lead: 'Lead', director: 'Director', unknown: '',
};
export const STAGES: { id: Stage; label: string }[] = [
  { id: 'saved', label: 'Saved' }, { id: 'applied', label: 'Applied' }, { id: 'interview', label: 'Interview' },
  { id: 'offer', label: 'Offer' }, { id: 'rejected', label: 'Closed' },
];
export const GROUP_LABEL: Record<string, string> = {
  boards: 'Major job boards', careers: 'Company career pages', remotive: 'Remotive',
  remoteok: 'Remote OK', jobicy: 'Jobicy', arbeitnow: 'Arbeitnow',
};
const SITE_LABEL: Record<string, string> = {
  linkedin: 'LinkedIn', indeed: 'Indeed', glassdoor: 'Glassdoor', naukri: 'Naukri', zip_recruiter: 'ZipRecruiter', google: 'Google Jobs',
  greenhouse: 'Greenhouse', lever: 'Lever', ashby: 'Ashby', smartrecruiters: 'SmartRecruiters',
  remoteok: 'Remote OK', remotive: 'Remotive', jobicy: 'Jobicy', arbeitnow: 'Arbeitnow',
};
export const siteLabel = (s: string) => SITE_LABEL[s] ?? s.charAt(0).toUpperCase() + s.slice(1);
