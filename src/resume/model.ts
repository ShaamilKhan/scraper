// The user's own facts. The builder only ever re-orders, selects and phrases these, so it
// cannot claim anything the user did not write (the "invents nothing" rule from freehire).

export interface Contact {
  name: string; email: string; phone: string; location: string;
  links: { label: string; url: string }[];
}

export interface Experience {
  id: string; role: string; company: string; location: string;
  start: string; end: string; // free text e.g. "Jan 2022", "Present"
  bullets: string[];
}

export interface Project {
  id: string; name: string; link: string; stack: string[]; bullets: string[];
}

export interface Education {
  id: string; school: string; degree: string; start: string; end: string; details: string;
}

export interface Profile {
  contact: Contact;
  headline: string;      // e.g. "Gameplay programmer"
  summary: string;       // the user's own words
  skills: string[];
  experience: Experience[];
  projects: Project[];
  education: Education[];
  certifications: string[];
}

export const EMPTY_PROFILE: Profile = {
  contact: { name: '', email: '', phone: '', location: '', links: [] },
  headline: '', summary: '', skills: [], experience: [], projects: [], education: [], certifications: [],
};

export const uid = () => Math.random().toString(36).slice(2, 10);

/** Drop blank bullets and entries the user started but never filled in. */
export function cleanProfile(p: Profile): Profile {
  const bullets = (b: string[]) => b.map((x) => x.trim()).filter(Boolean);
  return {
    ...p,
    skills: p.skills.map((s) => s.trim()).filter(Boolean),
    certifications: p.certifications.map((s) => s.trim()).filter(Boolean),
    experience: p.experience.filter((e) => e.role.trim() || e.company.trim()).map((e) => ({ ...e, bullets: bullets(e.bullets) })),
    projects: p.projects.filter((x) => x.name.trim()).map((x) => ({ ...x, stack: x.stack.map((s) => s.trim()).filter(Boolean), bullets: bullets(x.bullets) })),
    education: p.education.filter((e) => e.school.trim() || e.degree.trim()),
  };
}

export function hasContent(p: Profile): boolean {
  return profileText(p).replace(/\s+/g, '').length > 30;
}

export function profileText(p: Profile): string {
  return [
    p.headline, p.summary, p.skills.join(', '),
    ...p.experience.flatMap((e) => [e.role, e.company, ...e.bullets]),
    ...p.projects.flatMap((x) => [x.name, x.stack.join(', '), ...x.bullets]),
    ...p.education.map((e) => `${e.degree} ${e.school} ${e.details}`),
    p.certifications.join(', '),
  ].join('\n');
}
