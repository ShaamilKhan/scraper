// "Stream" = the kind of work a role is: 2D art, IT and software, accounts, and so on.
//
// No job source gives us this, so it is inferred from the title, then from the department
// when the title is too generic ("Staff Engineer" in "Engineering"). First matching rule wins,
// so the order below matters. When nothing matches the role has no stream: we do not guess.

import type { Job } from '../types';

export interface Stream { id: string; label: string; hint: string }

export const STREAMS: Stream[] = [
  { id: 'software', label: 'IT & Software', hint: 'Developers, QA, DevOps, IT support' },
  { id: 'data', label: 'Data & AI', hint: 'Analysts, data and ML engineers' },
  { id: 'design', label: 'UI/UX Design', hint: 'Product, UX and UI designers' },
  { id: 'art2d', label: '2D Art & Graphics', hint: 'Illustrators, concept and graphic artists' },
  { id: 'art3d', label: '3D, VFX & Animation', hint: 'Modellers, animators, VFX artists' },
  { id: 'gamedev', label: 'Game Development', hint: 'Gameplay, game design, level design' },
  { id: 'finance', label: 'Accounts & Finance', hint: 'Accountants, audit, tax, payroll' },
  { id: 'sales', label: 'Sales & Business', hint: 'Sales, account management, BD' },
  { id: 'marketing', label: 'Marketing & Content', hint: 'Marketing, SEO, writing, social' },
  { id: 'hr', label: 'HR & Recruiting', hint: 'Recruiters, people operations' },
  { id: 'support', label: 'Customer Support', hint: 'Support, success, BPO, voice and chat' },
  { id: 'product', label: 'Product & Projects', hint: 'Product, project and program managers' },
  { id: 'ops', label: 'Operations & Admin', hint: 'Operations, supply chain, admin' },
  { id: 'engineering', label: 'Core Engineering', hint: 'Mechanical, electrical, hardware' },
  { id: 'legal', label: 'Legal & Compliance', hint: 'Legal, compliance, company secretary' },
  { id: 'education', label: 'Education & Training', hint: 'Teachers, trainers, tutors' },
];

const LABELS = new Map(STREAMS.map((s) => [s.id, s.label]));
export const streamLabel = (id: string) => LABELS.get(id) ?? '';

type Rule = [id: string, pattern: RegExp];
const r = (id: string, src: string): Rule => [id, new RegExp(src, 'i')];

// Order matters: explicit 2D before 3D before the generic "artist"; game roles before
// generic design; marketing before product so "Product Marketing" lands in marketing.
const TITLE_RULES: Rule[] = [
  r('art2d', String.raw`\b2d\b|illustrat|concept art|storyboard|cartoon|comic|graphic design|graphics? designer|digital artist|\bpainter\b|character design|background artist|layout artist|\bcolou?rist\b|\binker\b|animatic`),
  r('art3d', String.raw`\b3d\b|environment artist|character artist|hard[- ]surface|sculpt|zbrush|\brigg(er|ing)\b|\bvfx\b|visual effects|composit|lighting artist|look ?dev|\bmodell?ers?\b|motion graphic|technical artist|tech artist|animator|animation`),
  r('gamedev', String.raw`\bgames?\b|gameplay|\bunity\b|unreal|level design|\bgame ?dev`),
  r('art2d', String.raw`\bartist\b|art director|creative designer|visual artist|\bui artist`),
  r('data', String.raw`\bdata (scien|analy|engineer|architect|steward|ops|platform|quality|governance)|analytics|machine learning|\bml\b|\bmlops\b|\bai\b|artificial intelligence|deep learning|\bnlp\b|computer vision|business intelligence|\bbi (developer|analyst|engineer)|statistician|\betl\b|big data|\bllm\b|prompt engineer|research scientist|\bquant\b|applied scientist`),
  r('design', String.raw`\bux\b|\bui\b|ui ?/ ?ux|user experience|user interface|product design|interaction design|design system|visual design|web design|experience design|service design|design (lead|director|manager|researcher)|\bdesigner\b`),
  r('marketing', String.raw`marketing|\bseo\b|\bsem\b|social media|\bcopywrit|content (writ|creat|strateg|manag|market|design)|\beditor\b|journalist|technical writer|\bwriter\b|\bbrand\b|public relations|\bpr (manager|executive|specialist)\b|communications?|community (manager|lead|executive)|influencer|growth (manager|lead|hacker|marketer)|demand gen`),
  r('sales', String.raw`\bsales\b|business development|\bbde\b|\bbdm\b|account (executive|manager|director)|key account|relationship manager|pre-?sales|\bsdr\b|\bbdr\b|territory|channel (manager|partner)|inside sales|\bbd (manager|lead|executive)`),
  r('support', String.raw`customer (support|service|success|care|experience|happiness)|client (support|services)|call cent(er|re)|contact cent(er|re)|\bbpo\b|telecaller|tele-?caller|chat support|voice process|non[- ]voice|support (associate|executive|agent|specialist)`),
  r('finance', String.raw`accountant|accounts? (payable|receivable)|accounts (executive|assistant|officer|manager|analyst)|accounting|bookkeep|\bfinance\b|financial|\baudit|\btax(ation)?\b|\bgst\b|payroll|treasury|\bfp ?& ?a\b|\bcontroller\b|chartered accountant|\bca\b|credit (analyst|risk|manager)|collections|\binvoic|\bmis (executive|analyst)`),
  r('hr', String.raw`\bhr\b|human resources?|recruit|talent (acquisition|partner|sourc)|people (operations|partner|ops|business partner|team)|\bl ?& ?d\b|learning (and|&) development|sourcer`),
  r('legal', String.raw`\blegal\b|\bcounsel\b|attorney|lawyer|paralegal|compliance|company secretary|\bcontracts? (manager|specialist)`),
  r('product', String.raw`product (manager|owner|lead|analyst|operations)|program manager|programme manager|project manager|project coordinator|scrum master|delivery manager|business analyst|\bpmo\b|technical program`),
  r('software', String.raw`software|developer|programmer|\bsde\b|\bswe\b|full[- ]?stack|front[- ]?end|back[- ]?end|devops|\bsre\b|site reliability|platform engineer|\bcloud\b|\bqa\b|quality assurance|\bsdet\b|test(ing)? (engineer|automation|analyst|lead)|automation engineer|\bandroid\b|\bios\b|mobile (engineer|developer)|web (developer|engineer)|\bjava\b|python|golang|\bnode\b|\breact\b|\.net|\bphp\b|angular|kubernetes|infrastructure|security engineer|cyber|network (engineer|admin)|systems? (admin|engineer|analyst)|database|\bdba\b|firmware|solutions? (architect|engineer)|technical (lead|architect|support)|support engineer|engineering manager|tech lead|\barchitect\b|\bit (support|manager|admin|engineer|analyst|executive|infrastructure|helpdesk|service)|information technology|\berp\b|\bsap\b|salesforce|service desk|help ?desk|developer advocate|\bsecurity\b|\bsoc analyst`),
  r('engineering', String.raw`mechanical|electrical|civil|chemical|manufacturing|production (engineer|supervisor)|hardware|electronics?|\bvlsi\b|\basic\b|\brtl\b|\bfpga\b|embedded|automotive|structural|quality (engineer|inspector|control)|maintenance|process engineer|industrial|\bcad\b|piping|\bplant\b|field engineer|technician|instrumentation`),
  r('ops', String.raw`operations?|logistics|supply chain|procurement|purchas|warehouse|inventory|\badmin(istrat)|office (manager|assistant)|executive assistant|receptionist|facilit(y|ies)|store (manager|executive)|fleet|dispatch|coordinator|\bvendor\b`),
  r('education', String.raw`teacher|tutor|faculty|professor|lecturer|trainer|instructor|curriculum|academic|educator|subject matter expert|\bsme\b`),
];

// When the title is generic, the team the posting sits in still tells us the stream.
const DEPARTMENT_RULES: Rule[] = [
  r('software', String.raw`engineering|software|technology|\bit\b|r&d|platform|infrastructure`),
  r('data', String.raw`\bdata\b|analytics|machine learning`),
  r('design', String.raw`\bdesign`),
  r('sales', String.raw`\bsales|business development|revenue|partnerships`),
  r('marketing', String.raw`marketing|growth|brand|communications|content`),
  r('finance', String.raw`finance|accounting|\bfp&a`),
  r('hr', String.raw`\bpeople\b|human resources|\bhr\b|talent|recruit`),
  r('support', String.raw`customer|support|success`),
  r('product', String.raw`\bproduct\b|program`),
  r('legal', String.raw`legal|compliance|trust`),
  r('ops', String.raw`operations|supply|logistics|admin`),
];

const memo = new WeakMap<Job, string>();

/** The stream id for a posting, or '' when none of the rules applies. */
export function streamOf(job: Pick<Job, 'title' | 'department'> & object): string {
  const hit = memo.get(job as Job);
  if (hit !== undefined) return hit;
  const title = job.title.replace(/[_/]+/g, ' ');
  let id = TITLE_RULES.find(([, re]) => re.test(title))?.[0] ?? '';
  if (!id && job.department) id = DEPARTMENT_RULES.find(([, re]) => re.test(job.department ?? ''))?.[0] ?? '';
  memo.set(job as Job, id);
  return id;
}
