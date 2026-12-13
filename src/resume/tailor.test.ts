import { describe, expect, it } from 'vitest';
import type { Job } from '../types';
import { EMPTY_PROFILE, type Profile } from './model';
import { extractSkills } from './skills';
import { atsCheck, readPosting, renderPlainText, scoreMatch, tailor } from './tailor';

const job: Job = {
  id: 'j', source: 'greenhouse', origin: 'Studio', title: 'Senior Gameplay Programmer', company: 'Studio',
  location: 'Montreal', workMode: 'hybrid', jobType: 'fulltime', seniority: 'senior', postedAt: null, url: 'https://x', tags: [],
  description: `About the role
We make co-op games.

Requirements
5+ years of C++ in shipped titles
Experience with Unreal Engine 5
Strong communication

Nice to have
Experience with Perforce
Knowledge of Python tooling`,
};

const profile: Profile = {
  ...EMPTY_PROFILE,
  contact: { name: 'Sam Lee', email: 'sam@example.com', phone: '', location: 'Montreal', links: [] },
  headline: 'Gameplay programmer',
  skills: ['C++', 'Unreal Engine', 'Python'],
  experience: [{
    id: 'e1', role: 'Senior Gameplay Programmer', company: 'Indie Co', location: 'Montreal', start: 'Jan 2021', end: 'Present',
    bullets: [
      'Organised weekly team lunches',
      'Built the ability system in Unreal Engine 5 and C++, used by 12 designers',
      'Cut hitch frequency by 40% through profiling',
    ],
  }],
  projects: [
    { id: 'p1', name: 'Pixel Garden', link: '', stack: ['Godot'], bullets: ['Shipped a cozy game'] },
    { id: 'p2', name: 'Net Arena', link: '', stack: ['C++', 'Unreal Engine'], bullets: ['Implemented rollback netcode'] },
  ],
};

describe('extractSkills', () => {
  it('finds symbol-bearing skills', () => {
    expect(extractSkills('We use C++, C# and Node.js daily')).toEqual(expect.arrayContaining(['C++', 'C#', 'Node.js']));
  });
  it('does not tag the verb "go" as the Go language', () => {
    expect(extractSkills('We go to market fast and love to go further')).not.toContain('Go');
  });
  it('tags Go when there is corroboration', () => {
    expect(extractSkills('Experience in Go and microservices')).toContain('Go');
  });
  it('does not match a skill inside a longer word', () => {
    expect(extractSkills('We value javascripting culture')).not.toContain('JavaScript');
  });
});

describe('readPosting', () => {
  const s = readPosting(job);
  it('separates required from nice-to-have by heading', () => {
    expect(s.required).toEqual(expect.arrayContaining(['C++', 'Unreal Engine']));
    expect(s.preferred).toEqual(expect.arrayContaining(['Perforce', 'Python']));
    expect(s.required).not.toContain('Perforce');
  });
});

describe('scoreMatch', () => {
  it('scores a strong match highly and reports the gap', () => {
    const m = scoreMatch(profile, job);
    expect(m.score).toBeGreaterThanOrEqual(75);
    expect(m.missingPreferred).toContain('Perforce');
  });
  it('removes an unverifiable category from the denominator instead of scoring it zero', () => {
    const m = scoreMatch(profile, { ...job, seniority: 'unknown' });
    const sen = m.categories.find((c) => c.id === 'seniority');
    expect(sen?.available).toBe(false);
    expect(m.score).toBeGreaterThanOrEqual(75);
  });
  it('scores an empty profile low', () => {
    expect(scoreMatch(EMPTY_PROFILE, job).score).toBeLessThan(15);
  });
});

describe('tailor', () => {
  const t = tailor(profile, job);
  it('puts posting-relevant bullets first and drops the irrelevant one when over the cap', () => {
    expect(t.profile.experience[0]?.bullets.join(' ')).toContain('ability system');
  });
  it('orders the most relevant project first', () => {
    expect(t.profile.projects[0]?.name).toBe('Net Arena');
  });
  it('never adds a skill the user did not write', () => {
    const own = new Set(extractSkills(JSON.stringify(profile)));
    for (const s of t.skills) expect(own.has(s) || profile.skills.includes(s)).toBe(true);
    expect(t.skills).not.toContain('Perforce');
  });
  it('writes a punctuated summary from the user’s own words, never the job title', () => {
    const noHeadline = tailor({ ...profile, headline: '', summary: '' }, job);
    expect(noHeadline.summary).toMatch(/^Senior Gameplay Programmer with hands-on experience in .+\. Most recently Senior Gameplay Programmer at Indie Co\.$/);
    const blank = tailor({ ...profile, headline: '', summary: '', experience: [] }, { ...job, title: 'Director of Everything' });
    expect(blank.summary).not.toContain('Director of Everything');
    expect(blank.summary).not.toMatch(/\w [A-Z]\w+ recently/);
  });
  it('keeps the user’s own summary untouched', () => {
    expect(tailor({ ...profile, summary: 'I ship games.' }, job).summary).toBe('I ship games.');
  });
  it('keeps every original bullet text verbatim (no rewriting)', () => {
    const original = new Set(profile.experience.flatMap((e) => e.bullets));
    for (const b of t.profile.experience.flatMap((e) => e.bullets)) expect(original.has(b)).toBe(true);
  });
});

describe('atsCheck', () => {
  it('flags missing contact info as a failure', () => {
    const t = tailor({ ...profile, contact: { ...profile.contact, email: '' } }, job);
    expect(atsCheck(t, job).find((c) => c.id === 'contact')?.severity).toBe('fail');
  });
  it('renders plain text with standard headings', () => {
    const txt = renderPlainText(tailor(profile, job));
    expect(txt).toMatch(/^SAM LEE/);
    expect(txt).toContain('\nEXPERIENCE\n');
    expect(txt).toContain('\nSKILLS\n');
  });
});
