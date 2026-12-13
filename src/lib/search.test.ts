import { describe, expect, it } from 'vitest';
import type { Job } from '../types';
import { EMPTY_QUERY, dedupe, filterJobs, parseQueryText, rank } from './search';
import { detectBoard } from '../sources/registry';
import { parseSalaryText } from './text';
import { matchesPlace, placesIn } from './places';
import { streamOf } from './streams';
import { formatSalary } from './search';

const NOW = Date.parse('2026-12-12T00:00:00Z');
const job = (o: Partial<Job>): Job => ({
  id: Math.random().toString(), source: 'greenhouse', origin: 'X', title: 'Engineer', company: 'Acme',
  location: 'Montreal, QC', workMode: 'onsite', jobType: 'fulltime', seniority: 'mid', postedAt: '2026-12-10T00:00:00Z',
  url: 'https://x', description: '', tags: [], ...o,
});

describe('parseQueryText', () => {
  it('splits phrases, terms and exclusions', () => {
    expect(parseQueryText('"unreal engine" gameplay -intern')).toEqual({ include: ['unreal engine', 'gameplay'], exclude: ['intern'] });
  });
});

describe('filterJobs', () => {
  const jobs = [
    job({ title: 'Gameplay Programmer', description: 'Unreal Engine and C++' }),
    job({ title: 'Gameplay Programmer Intern', description: 'Unreal Engine', seniority: 'intern' }),
    job({ title: 'Environment Artist', description: 'Blender', location: 'Remote', workMode: 'remote' }),
  ];
  it('requires every include term and drops exclusions', () => {
    const r = filterJobs(jobs, { ...EMPTY_QUERY, text: '"unreal engine" -intern' }, NOW);
    expect(r.map((j) => j.title)).toEqual(['Gameplay Programmer']);
  });
  it('filters by work mode and location', () => {
    expect(filterJobs(jobs, { ...EMPTY_QUERY, workModes: ['remote'] }, NOW)).toHaveLength(1);
    expect(filterJobs(jobs, { ...EMPTY_QUERY, place: { country: 'ca', city: 'Montreal' } }, NOW)).toHaveLength(2);
  });
  it('keeps undated postings when a recency filter is on', () => {
    const r = filterJobs([job({ postedAt: null }), job({ postedAt: '2026-01-01T00:00:00Z' })], { ...EMPTY_QUERY, postedWithinDays: 7 }, NOW);
    expect(r).toHaveLength(1);
  });
  it('keeps jobs with no salary when a minimum is set, drops lower-paid ones', () => {
    const r = filterJobs([
      job({ title: 'a' }),
      job({ title: 'b', salaryMax: 50_000, salaryInterval: 'year' }),
      job({ title: 'c', salaryMax: 90, salaryInterval: 'hour' }), // ~187k/yr
    ], { ...EMPTY_QUERY, minSalary: 100_000 }, NOW);
    expect(r.map((j) => j.title).sort()).toEqual(['a', 'c']);
  });
});

describe('rank', () => {
  it('puts title matches above description matches', () => {
    const a = job({ title: 'Designer', description: 'figma figma' });
    const b = job({ title: 'Figma Designer' });
    expect(rank([a, b], { ...EMPTY_QUERY, text: 'figma' }, NOW)[0]).toBe(b);
  });
});

describe('dedupe', () => {
  it('prefers the employer board over an aggregator copy', () => {
    const agg = job({ source: 'linkedin', title: 'Gameplay Programmer', company: 'Riot Games', location: 'Los Angeles' });
    const own = job({ source: 'greenhouse', title: 'Gameplay  Programmer', company: 'Riot Games', location: 'Los Angeles' });
    const r = dedupe([agg, own]);
    expect(r).toHaveLength(1);
    expect(r[0]?.source).toBe('greenhouse');
  });
});

describe('dedupe (remote)', () => {
  it('merges one remote role listed with different country lists', () => {
    const a = job({ title: 'Test Automation Engineer', company: 'ecosio', workMode: 'remote', location: 'Austria, Spain - Remote' });
    const b = job({ title: 'Test Automation Engineer', company: 'ecosio', workMode: 'remote', location: 'Austria, Germany - Remote' });
    expect(dedupe([a, b])).toHaveLength(1);
  });
  it('keeps the same on-site title in two different cities', () => {
    const a = job({ title: 'Artist', company: 'Studio', location: 'Montreal' });
    const b = job({ title: 'Artist', company: 'Studio', location: 'Los Angeles' });
    expect(dedupe([a, b])).toHaveLength(2);
  });
});

describe('detectBoard', () => {
  it.each([
    ['https://boards.greenhouse.io/riotgames/jobs/123', 'greenhouse', 'riotgames'],
    ['https://job-boards.greenhouse.io/embed/job_board?for=scopely', 'greenhouse', 'scopely'],
    ['https://jobs.lever.co/paradox', 'lever', 'paradox'],
    ['https://jobs.ashbyhq.com/openai', 'ashby', 'openai'],
    ['https://jobs.smartrecruiters.com/Gameloft/123-abc', 'smartrecruiters', 'Gameloft'],
  ])('%s', (url, provider, slug) => {
    expect(detectBoard(url)).toEqual({ provider, slug });
  });
  it('rejects look-alike hosts and unknown sites', () => {
    expect(detectBoard('https://evil-boards.greenhouse.io/x')).toBeNull();
    expect(detectBoard('https://example.com/careers')).toBeNull();
  });
});

describe('parseSalaryText', () => {
  it('reads hourly ranges', () => {
    expect(parseSalaryText('$14 - $20/hour')).toMatchObject({ min: 14, max: 20, currency: 'USD', interval: 'hour' });
  });
});

describe('places', () => {
  const chennai = { country: 'in', city: 'Chennai' };
  const india = { country: 'in', city: '' };
  it.each([
    'Chennai', 'Chennai, Tamil Nadu, India', 'Chennai, TN, India', 'IN-Chennai', 'Madras, India', 'Hybrid in Chennai, India',
  ])('finds %s as Chennai', (loc) => {
    expect(matchesPlace(loc, false, chennai)).toBe(true);
  });
  it('treats every spelling of Bengaluru the same', () => {
    for (const loc of ['Bengaluru', 'Bangalore, Karnataka', 'Bangalore, IND', 'IN-Bangalore-MSO', 'Bengaluru East, Karnataka, India', 'Bangalore,India']) {
      expect(placesIn(loc).cities.has('in:Bengaluru')).toBe(true);
    }
  });
  it('does not confuse Indiana with India, or another city with Chennai', () => {
    expect(matchesPlace('Indianapolis, Indiana, USA', false, india)).toBe(false);
    expect(matchesPlace('Pune, Maharashtra, India', false, chennai)).toBe(false);
    expect(matchesPlace('Pune, Maharashtra, India', false, india)).toBe(true);
  });
  it('groups Delhi NCR suburbs together', () => {
    for (const loc of ['Gurugram', 'Noida, Uttar Pradesh', 'Gurgaon, Haryana', 'Delhi, DL, India']) {
      expect(placesIn(loc).cities.has('in:Delhi NCR')).toBe(true);
    }
  });
  it('lets remote roles open to everyone through, but not remote roles for another country', () => {
    expect(matchesPlace('Remote - India', true, chennai)).toBe(true);
    expect(matchesPlace('Worldwide', true, chennai)).toBe(true);
    expect(matchesPlace('Remote - USA', true, chennai)).toBe(false);
    expect(matchesPlace('Austria, Spain - Remote', true, india)).toBe(false);
  });
  it('shows everything when there is no preference', () => {
    expect(matchesPlace('Anywhere at all', false, { country: '', city: '' })).toBe(true);
  });
  it('filters a list by place through filterJobs', () => {
    const jobs = [job({ location: 'Chennai, TN, India' }), job({ location: 'Montreal, QC' }), job({ location: 'Bangalore, IND' })];
    expect(filterJobs(jobs, { ...EMPTY_QUERY, place: chennai }, NOW)).toHaveLength(1);
    expect(filterJobs(jobs, { ...EMPTY_QUERY, place: india }, NOW)).toHaveLength(2);
    expect(filterJobs(jobs, EMPTY_QUERY, NOW)).toHaveLength(3);
  });
});

describe('streams', () => {
  it.each([
    ['2D Artist', 'art2d'], ['Senior Illustrator', 'art2d'], ['Graphic Designer', 'art2d'], ['Concept Artist', 'art2d'],
    ['3D Character Artist', 'art3d'], ['VFX Compositor', 'art3d'], ['Technical Artist', 'art3d'], ['Animator', 'art3d'],
    ['Gameplay Programmer', 'gamedev'], ['Level Designer', 'gamedev'],
    ['Software Engineer II', 'software'], ['Full Stack Developer', 'software'], ['DevOps Engineer', 'software'], ['QA Analyst', 'software'],
    ['Data Analyst', 'data'], ['Machine Learning Engineer', 'data'],
    ['UI/UX Designer', 'design'], ['Product Designer', 'design'],
    ['Senior Accountant', 'finance'], ['Accounts Payable Executive', 'finance'], ['GST and Tax Manager', 'finance'], ['Payroll Specialist', 'finance'],
    ['Sales Executive', 'sales'], ['Business Development Manager', 'sales'],
    ['Digital Marketing Manager', 'marketing'], ['Content Writer', 'marketing'], ['Product Marketing Manager', 'marketing'],
    ['HR Recruiter', 'hr'], ['Talent Acquisition Partner', 'hr'],
    ['Customer Support Associate', 'support'], ['Voice Process Executive', 'support'],
    ['Product Manager', 'product'], ['Project Manager', 'product'],
    ['Mechanical Design Engineer', 'engineering'],
    ['Supply Chain Analyst', 'ops'],
  ])('%s is %s', (title, id) => {
    expect(streamOf({ title, department: undefined })).toBe(id);
  });
  it('reads the department when the title is generic', () => {
    expect(streamOf({ title: 'Senior Staff Member', department: 'Engineering' })).toBe('software');
    expect(streamOf({ title: 'Senior Staff Member', department: 'Finance' })).toBe('finance');
  });
  it('says nothing when it cannot tell', () => {
    expect(streamOf({ title: 'Wizard', department: undefined })).toBe('');
  });
});

describe('rupee pay', () => {
  it('shows monthly and yearly Indian pay the way people say it', () => {
    expect(formatSalary(job({ salaryMin: 35000, salaryMax: 55000, currency: 'INR', salaryInterval: 'month' }))).toBe('₹35k – 55k/mo');
    expect(formatSalary(job({ salaryMin: 600000, salaryMax: 1200000, currency: 'INR', salaryInterval: 'year' }))).toBe('₹6 – 12 LPA');
  });
  it('compares pay only in the same currency as the filter', () => {
    const usd = job({ title: 'usd', location: 'Chennai', salaryMax: 50_000, currency: 'USD', salaryInterval: 'year' });
    const inr = job({ title: 'inr', location: 'Chennai', salaryMax: 300_000, currency: 'INR', salaryInterval: 'year' });
    const q = { ...EMPTY_QUERY, place: { country: 'in', city: '' }, minSalary: 600_000 };
    expect(filterJobs([usd, inr], q, NOW).map((j) => j.title)).toEqual(['usd']);
  });
});

describe('rank by place', () => {
  it('puts a job in the chosen city above a remote role open to anyone', () => {
    const remote = job({ title: 'Designer', location: 'Worldwide', workMode: 'remote', postedAt: '2026-12-12T00:00:00Z' });
    const local = job({ title: 'Designer', location: 'Chennai, TN, India', postedAt: '2026-12-01T00:00:00Z' });
    const q = { ...EMPTY_QUERY, place: { country: 'in', city: 'Chennai' } };
    expect(rank([remote, local], q, NOW)[0]).toBe(local);
  });
  it('does not treat a regional remote role (APAC) as open to anyone', () => {
    expect(matchesPlace('APAC', true, { country: 'in', city: '' })).toBe(false);
  });
});

describe('dedupe across sites that spell the city differently', () => {
  it('merges the same job from Indeed and Glassdoor', () => {
    const a = job({ source: 'indeed', title: '3D Character & Prop artist', company: 'Xplo animation Services pvt Ltd', location: 'Chennai, TN, India' });
    const b = job({ source: 'glassdoor', title: '3D Character & Prop artist', company: 'Xplo animation Services pvt Ltd', location: 'Chennai, India' });
    expect(dedupe([a, b])).toHaveLength(1);
  });
  it('merges Bangalore and Bengaluru, but not two different cities', () => {
    const mk = (location: string) => job({ title: 'Data Analyst', company: 'Acme', location });
    expect(dedupe([mk('Bangalore, Karnataka'), mk('Bengaluru, India')])).toHaveLength(1);
    expect(dedupe([mk('Chennai, India'), mk('Pune, India')])).toHaveLength(2);
  });
});
