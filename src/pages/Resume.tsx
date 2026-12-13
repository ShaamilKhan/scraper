import { useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import type { Job, TrackedJob } from '../types';
import { EMPTY_PROFILE, cleanProfile, hasContent, uid, type Education, type Experience, type Profile, type Project } from '../resume/model';
import { atsCheck, readPosting, renderPlainText, scoreMatch, tailor } from '../resume/tailor';
import { inferSeniority } from '../lib/classify';
import { Icon } from '../ui/Icon';

interface Props {
  profile: Profile;
  setProfile: Dispatch<SetStateAction<Profile>>;
  tracked: TrackedJob[];
  job: Job | null;
  setJob: (j: Job | null) => void;
  notify: (m: string) => void;
}

const pasted = (title: string, description: string): Job => ({
  id: 'pasted', source: 'pasted', origin: 'Pasted description', title: title.trim() || 'Target role', company: '', location: '',
  workMode: 'unknown', jobType: 'unknown', seniority: inferSeniority(title), postedAt: null, url: '', description, tags: [],
});

type Tab = 'resume' | 'match' | 'ats';
const TABS: { id: Tab; label: string }[] = [{ id: 'resume', label: 'Preview' }, { id: 'match', label: 'Match' }, { id: 'ats', label: 'ATS check' }];

const lines = (s: string) => s.split('\n');
const csv = (s: string) => s.split(',');

export function ResumePage({ profile, setProfile, tracked, job, setJob, notify }: Props) {
  const [pasteTitle, setPasteTitle] = useState('');
  const [pasteText, setPasteText] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState<Tab>('resume');
  const [pane, setPane] = useState<'edit' | 'preview'>('edit');

  const target = job;
  const clean = useMemo(() => cleanProfile(profile), [profile]);
  const ready = hasContent(clean);
  const tailored = useMemo(() => (target ? tailor(clean, target) : null), [clean, target]);
  const base = useMemo(() => tailor(clean, pasted('', '')), [clean]);
  const shown = tailored ?? base;
  const match = useMemo(() => (target && ready ? scoreMatch(clean, target) : null), [clean, target, ready]);
  const checks = useMemo(() => (ready ? atsCheck(shown, target ?? undefined) : []), [shown, target, ready]);
  const signals = useMemo(() => (target ? readPosting(target) : null), [target]);
  const activeTab: Tab = tab === 'match' && !(match && signals) ? 'resume' : tab;
  const attention = checks.filter((c) => c.severity !== 'pass').length;
  const visibleTabs = TABS.filter((t) => t.id !== 'match' || (match && signals));
  const onTabKey = (e: React.KeyboardEvent, id: Tab) => {
    const i = visibleTabs.findIndex((t) => t.id === id);
    const next = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? visibleTabs.length - 1 : null;
    if (next === null) return;
    e.preventDefault();
    const t = visibleTabs[(next + visibleTabs.length) % visibleTabs.length];
    if (t) { setTab(t.id); document.getElementById(`tab-${t.id}`)?.focus(); }
  };

  const set = <K extends keyof Profile>(k: K, v: Profile[K]) => setProfile((p) => ({ ...p, [k]: v }));
  const setContact = (patch: Partial<Profile['contact']>) => setProfile((p) => ({ ...p, contact: { ...p.contact, ...patch } }));
  const patchList = <T extends { id: string }>(key: 'experience' | 'projects' | 'education', id: string, patch: Partial<T>) =>
    setProfile((p) => ({ ...p, [key]: (p[key] as unknown as T[]).map((x) => (x.id === id ? { ...x, ...patch } : x)) }) as Profile);
  const removeFrom = (key: 'experience' | 'projects' | 'education', id: string) =>
    setProfile((p) => ({ ...p, [key]: (p[key] as unknown as { id: string }[]).filter((x) => x.id !== id) }) as Profile);

  const exportTxt = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([renderPlainText(shown)], { type: 'text/plain;charset=utf-8' }));
    a.download = `${(clean.contact.name || 'resume').replace(/\s+/g, '-')}${target?.company ? '-' + target.company.replace(/\s+/g, '-') : ''}.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const backup = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(profile, null, 2)], { type: 'application/json' }));
    a.download = 'resume-profile.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const restore = async (f: File | undefined) => {
    if (!f) return;
    try {
      const raw = JSON.parse(await f.text()) as Partial<Profile>;
      if (typeof raw !== 'object' || raw === null || !raw.contact) throw new Error('shape');
      setProfile({ ...EMPTY_PROFILE, ...raw, contact: { ...EMPTY_PROFILE.contact, ...raw.contact } });
      notify('Profile loaded');
    } catch {
      notify('That file is not a profile backup');
    }
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1 className="t-display">Resume</h1>
          <p>
            Enter what you have done once. For each job, the resume reorders and trims <em>your own</em> bullets and skills to match what the
            posting asks for. Nothing is invented, and every line stays in your words.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn" onClick={backup}><Icon name="download" />Back up</button>
          <button className="btn" onClick={() => fileRef.current?.click()}><Icon name="upload" />Restore</button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => { void restore(e.target.files?.[0]); e.target.value = ''; }} />
        </div>
      </div>

      {/* On a phone the form and the preview do not fit side by side, so a switch shows one at a time. */}
      <div className="seg pane-switch" role="group" aria-label="Show">
        <button aria-pressed={pane === 'edit'} onClick={() => setPane('edit')}>Edit details</button>
        <button aria-pressed={pane === 'preview'} onClick={() => { setPane('preview'); window.scrollTo({ top: 0 }); }}>
          Resume &amp; checks{attention > 0 && ready && <span className="seg-badge num" aria-label={`${attention} to review`}>{attention}</span>}
        </button>
      </div>

      <div className="split" data-pane={pane}>
        <div className="stack-lg">
          <section className="panel panel-pad stack" aria-labelledby="target-h">
            <h2 id="target-h" className="t-sub">1. Pick the job</h2>
            {tracked.length > 0 && (
              <div className="field">
                <label htmlFor="pick">From your tracker</label>
                <select id="pick" className="select" value={target && target.id !== 'pasted' ? target.id : ''} onChange={(e) => setJob(tracked.find((t) => t.job.id === e.target.value)?.job ?? null)}>
                  <option value="">Choose a saved job…</option>
                  {tracked.map((t) => <option key={t.job.id} value={t.job.id}>{t.job.title} · {t.job.company}</option>)}
                </select>
              </div>
            )}
            <details className="stack" open={tracked.length === 0 || target?.id === 'pasted'}>
              <summary style={{ cursor: 'pointer', fontWeight: 500, fontSize: '0.875rem' }}>Or paste a job description</summary>
              <div className="stack" style={{ marginTop: '0.75rem' }}>
                <div className="field"><label htmlFor="pt">Job title</label><input id="pt" className="input" value={pasteTitle} onChange={(e) => setPasteTitle(e.target.value)} placeholder="Senior Gameplay Programmer" /></div>
                <div className="field"><label htmlFor="pd">Description</label><textarea id="pd" className="textarea" style={{ minHeight: 140 }} value={pasteText} onChange={(e) => setPasteText(e.target.value)} placeholder="Paste the full posting, including the Requirements section" /></div>
                <div><button className="btn btn-primary" disabled={pasteText.trim().length < 40} onClick={() => setJob(pasted(pasteTitle, pasteText))}>Use this description</button></div>
              </div>
            </details>
            {target && (
              <p className="t-meta">Tailoring for <b style={{ color: 'var(--ink)' }}>{target.title}</b>{target.company ? ` at ${target.company}` : ''}. <button className="btn btn-sm btn-quiet" onClick={() => setJob(null)}>Clear</button></p>
            )}
          </section>

          <section className="panel" aria-labelledby="you-h">
            <div style={{ padding: '1.25rem 1.25rem 0.75rem' }}><h2 id="you-h" className="t-sub">2. Your information</h2></div>

            <details className="acc" open>
              <summary>Contact<Icon name="chevron" /></summary>
              <div className="acc-body">
                <div className="grid-2">
                  <div className="field"><label htmlFor="c-name">Full name</label><input id="c-name" className="input" autoComplete="name" value={profile.contact.name} onChange={(e) => setContact({ name: e.target.value })} /></div>
                  <div className="field"><label htmlFor="c-head">Headline</label><input id="c-head" className="input" placeholder="Gameplay programmer" value={profile.headline} onChange={(e) => set('headline', e.target.value)} /></div>
                  <div className="field"><label htmlFor="c-mail">Email</label><input id="c-mail" type="email" className="input" autoComplete="email" value={profile.contact.email} onChange={(e) => setContact({ email: e.target.value })} /></div>
                  <div className="field"><label htmlFor="c-tel">Phone</label><input id="c-tel" type="tel" className="input" autoComplete="tel" value={profile.contact.phone} onChange={(e) => setContact({ phone: e.target.value })} /></div>
                  <div className="field"><label htmlFor="c-loc">Location</label><input id="c-loc" className="input" autoComplete="address-level2" value={profile.contact.location} onChange={(e) => setContact({ location: e.target.value })} /></div>
                  <div className="field"><label htmlFor="c-links">Links <span className="muted">(one per line)</span></label>
                    <textarea id="c-links" className="textarea" style={{ minHeight: 38 }} placeholder="github.com/you&#10;artstation.com/you" value={profile.contact.links.map((l) => l.url).join('\n')} onChange={(e) => setContact({ links: lines(e.target.value).map((u) => ({ label: u, url: u })) })} /></div>
                </div>
                <div className="field"><label htmlFor="c-sum">Summary <span className="muted">(optional; written for you if blank)</span></label>
                  <textarea id="c-sum" className="textarea" value={profile.summary} onChange={(e) => set('summary', e.target.value)} /></div>
              </div>
            </details>

            <details className="acc" open>
              <summary>Skills<Icon name="chevron" /></summary>
              <div className="acc-body">
                <div className="field"><label htmlFor="skills">Skills, comma separated</label>
                  <textarea id="skills" className="textarea" placeholder="C++, Unreal Engine, Blender, Perforce" value={profile.skills.join(', ')} onChange={(e) => set('skills', csv(e.target.value))} /></div>
              </div>
            </details>

            <details className="acc" open>
              <summary>Experience<Icon name="chevron" /></summary>
              <div className="acc-body">
                {profile.experience.map((e) => (
                  <div className="entry" key={e.id}>
                    <div className="grid-2">
                      <div className="field"><label htmlFor={`r-${e.id}`}>Role</label><input id={`r-${e.id}`} className="input" value={e.role} onChange={(ev) => patchList<Experience>('experience', e.id, { role: ev.target.value })} /></div>
                      <div className="field"><label htmlFor={`co-${e.id}`}>Company</label><input id={`co-${e.id}`} className="input" value={e.company} onChange={(ev) => patchList<Experience>('experience', e.id, { company: ev.target.value })} /></div>
                      <div className="field"><label htmlFor={`s-${e.id}`}>Start</label><input id={`s-${e.id}`} className="input" placeholder="Jan 2022" value={e.start} onChange={(ev) => patchList<Experience>('experience', e.id, { start: ev.target.value })} /></div>
                      <div className="field"><label htmlFor={`e-${e.id}`}>End</label><input id={`e-${e.id}`} className="input" placeholder="Present" value={e.end} onChange={(ev) => patchList<Experience>('experience', e.id, { end: ev.target.value })} /></div>
                    </div>
                    <div className="field"><label htmlFor={`b-${e.id}`}>What you did <span className="muted">(one achievement per line; add numbers)</span></label>
                      <textarea id={`b-${e.id}`} className="textarea" style={{ minHeight: 120 }} placeholder={'Built the ability system used by 12 designers\nCut load times by 40% through asset streaming'} value={e.bullets.join('\n')} onChange={(ev) => patchList<Experience>('experience', e.id, { bullets: lines(ev.target.value) })} /></div>
                    <div><button className="btn btn-sm btn-quiet" onClick={() => removeFrom('experience', e.id)}><Icon name="trash" />Remove role</button></div>
                  </div>
                ))}
                <div><button className="btn" onClick={() => set('experience', [...profile.experience, { id: uid(), role: '', company: '', location: '', start: '', end: '', bullets: [''] }])}><Icon name="plus" />Add a role</button></div>
              </div>
            </details>

            <details className="acc">
              <summary>Projects<Icon name="chevron" /></summary>
              <div className="acc-body">
                {profile.projects.map((p) => (
                  <div className="entry" key={p.id}>
                    <div className="grid-2">
                      <div className="field"><label htmlFor={`pn-${p.id}`}>Name</label><input id={`pn-${p.id}`} className="input" value={p.name} onChange={(ev) => patchList<Project>('projects', p.id, { name: ev.target.value })} /></div>
                      <div className="field"><label htmlFor={`pl-${p.id}`}>Link</label><input id={`pl-${p.id}`} className="input" value={p.link} onChange={(ev) => patchList<Project>('projects', p.id, { link: ev.target.value })} /></div>
                    </div>
                    <div className="field"><label htmlFor={`ps-${p.id}`}>Tools used</label><input id={`ps-${p.id}`} className="input" placeholder="Unity, C#, Blender" value={p.stack.join(', ')} onChange={(ev) => patchList<Project>('projects', p.id, { stack: csv(ev.target.value) })} /></div>
                    <div className="field"><label htmlFor={`pb-${p.id}`}>Highlights <span className="muted">(one per line)</span></label><textarea id={`pb-${p.id}`} className="textarea" value={p.bullets.join('\n')} onChange={(ev) => patchList<Project>('projects', p.id, { bullets: lines(ev.target.value) })} /></div>
                    <div><button className="btn btn-sm btn-quiet" onClick={() => removeFrom('projects', p.id)}><Icon name="trash" />Remove project</button></div>
                  </div>
                ))}
                <div><button className="btn" onClick={() => set('projects', [...profile.projects, { id: uid(), name: '', link: '', stack: [], bullets: [''] }])}><Icon name="plus" />Add a project</button></div>
              </div>
            </details>

            <details className="acc">
              <summary>Education and certifications<Icon name="chevron" /></summary>
              <div className="acc-body">
                {profile.education.map((e) => (
                  <div className="entry" key={e.id}>
                    <div className="grid-2">
                      <div className="field"><label htmlFor={`ed-d-${e.id}`}>Degree</label><input id={`ed-d-${e.id}`} className="input" value={e.degree} onChange={(ev) => patchList<Education>('education', e.id, { degree: ev.target.value })} /></div>
                      <div className="field"><label htmlFor={`ed-s-${e.id}`}>School</label><input id={`ed-s-${e.id}`} className="input" value={e.school} onChange={(ev) => patchList<Education>('education', e.id, { school: ev.target.value })} /></div>
                      <div className="field"><label htmlFor={`ed-a-${e.id}`}>Start</label><input id={`ed-a-${e.id}`} className="input" value={e.start} onChange={(ev) => patchList<Education>('education', e.id, { start: ev.target.value })} /></div>
                      <div className="field"><label htmlFor={`ed-b-${e.id}`}>End</label><input id={`ed-b-${e.id}`} className="input" value={e.end} onChange={(ev) => patchList<Education>('education', e.id, { end: ev.target.value })} /></div>
                    </div>
                    <div><button className="btn btn-sm btn-quiet" onClick={() => removeFrom('education', e.id)}><Icon name="trash" />Remove</button></div>
                  </div>
                ))}
                <div><button className="btn" onClick={() => set('education', [...profile.education, { id: uid(), school: '', degree: '', start: '', end: '', details: '' }])}><Icon name="plus" />Add education</button></div>
                <div className="field"><label htmlFor="certs">Certifications, comma separated</label><input id="certs" className="input" value={profile.certifications.join(', ')} onChange={(e) => set('certifications', csv(e.target.value))} /></div>
              </div>
            </details>
          </section>
        </div>

        <div className="side">
          {!ready ? (
            <div className="panel empty"><h2 className="t-title">Your resume appears here</h2><p>Add your contact details and one role. The preview updates as you type.</p></div>
          ) : (
            <>
              <div className="seg" role="tablist" aria-label="Resume panels">
                {TABS.filter((t) => t.id !== 'match' || (match && signals)).map((t) => (
                  <button key={t.id} id={`tab-${t.id}`} role="tab" aria-selected={activeTab === t.id} aria-controls={`panel-${t.id}`} tabIndex={activeTab === t.id ? 0 : -1}
                    onClick={() => setTab(t.id)} onKeyDown={(e) => onTabKey(e, t.id)}>
                    {t.label}
                    {t.id === 'ats' && attention > 0 && <span className="seg-badge num" aria-label={`${attention} to review`}>{attention}</span>}
                  </button>
                ))}
              </div>

              <div className="side-body">
                <div id="panel-resume" role="tabpanel" aria-labelledby="tab-resume" hidden={activeTab !== 'resume'} className="stack">
                  <div className="resume-actions" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button className="btn btn-primary" onClick={() => window.print()}><Icon name="print" />Save as PDF</button>
                    <button className="btn" onClick={exportTxt}><Icon name="download" />Download .txt</button>
                  </div>
                  <article className="sheet" aria-label="Resume preview">
                    <h1>{shown.profile.contact.name || 'Your name'}</h1>
                    <div className="contact">{[shown.profile.contact.email, shown.profile.contact.phone, shown.profile.contact.location, ...shown.profile.contact.links.map((l) => l.url)].filter(Boolean).join('  |  ')}</div>
                    {shown.summary && (<><h2>Summary</h2><p>{shown.summary}</p></>)}
                    {shown.skills.length > 0 && (<><h2>Skills</h2><p>{shown.skills.join(', ')}</p></>)}
                    {shown.profile.experience.length > 0 && (<><h2>Experience</h2>
                      {shown.profile.experience.map((e) => (
                        <div key={e.id}>
                          <div className="role"><span>{e.role}{e.company ? <span className="org">, {e.company}</span> : null}</span><span>{[e.start, e.end].filter(Boolean).join(' \u2013 ')}</span></div>
                          <ul>{e.bullets.map((b, i) => <li key={i}>{b}</li>)}</ul>
                        </div>
                      ))}</>)}
                    {shown.profile.projects.length > 0 && (<><h2>Projects</h2>
                      {shown.profile.projects.map((p) => (
                        <div key={p.id}>
                          <div className="role"><span>{p.name}{p.stack.length ? <span className="org"> ({p.stack.join(', ')})</span> : null}</span><span>{p.link}</span></div>
                          <ul>{p.bullets.map((b, i) => <li key={i}>{b}</li>)}</ul>
                        </div>
                      ))}</>)}
                    {shown.profile.education.length > 0 && (<><h2>Education</h2>
                      {shown.profile.education.map((e) => (<div className="role" key={e.id}><span>{e.degree}{e.school ? <span className="org">, {e.school}</span> : null}</span><span>{[e.start, e.end].filter(Boolean).join(' \u2013 ')}</span></div>))}</>)}
                    {shown.profile.certifications.length > 0 && (<><h2>Certifications</h2><p>{shown.profile.certifications.join(', ')}</p></>)}
                  </article>
                </div>

                {match && signals && (
                  <div id="panel-match" role="tabpanel" aria-labelledby="tab-match" hidden={activeTab !== 'match'} className="panel panel-pad stack">
                    <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
                      <h2 className="t-sub">Match for this job</h2>
                      <span className="t-title num" aria-label={`${match.score} out of 100`}>{match.score}<span className="t-meta">/100</span></span>
                    </div>
                    {match.categories.map((c) => (
                      <div key={c.id} className="meter">
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8125rem' }}>
                          <span>{c.label}</span>
                          <span className="muted num">{c.available ? `${Math.round(c.earned)}/${c.weight}` : 'not scored'}</span>
                        </div>
                        <div className="bar"><i style={{ width: `${c.available ? (c.earned / c.weight) * 100 : 0}%` }} /></div>
                        <span className="t-meta">{c.detail}</span>
                      </div>
                    ))}
                    {match.missingRequired.length > 0 && (
                      <div><div className="t-label" style={{ marginBottom: 6 }}>Asked for, not on your resume</div>
                        <div className="kw">{match.missingRequired.map((s) => <span key={s} className="tag miss">{s}</span>)}</div>
                        <p className="t-meta" style={{ marginTop: 6 }}>Add one only if it is true for you, in a bullet or the skills list.</p></div>
                    )}
                    {match.matched.length > 0 && (<div><div className="t-label" style={{ marginBottom: 6 }}>Covered</div><div className="kw">{match.matched.slice(0, 14).map((s) => <span key={s} className="tag"><mark className="mk">{s}</mark></span>)}</div></div>)}
                    {tailored && tailored.changes.length > 0 && (
                      <div><div className="t-label" style={{ marginBottom: 6 }}>What changed</div><ul className="stack" style={{ gap: 4 }}>{tailored.changes.map((c) => <li key={c} className="t-meta" style={{ color: 'var(--ink-2)' }}>{c}</li>)}</ul></div>
                    )}
                  </div>
                )}

                <div id="panel-ats" role="tabpanel" aria-labelledby="tab-ats" hidden={activeTab !== 'ats'} className="panel panel-pad">
                  <h2 className="t-sub" style={{ marginBottom: 6 }}>ATS check</h2>
                  {checks.map((c) => (
                    <div className="check" key={c.id} data-s={c.severity}>
                      <Icon name={c.severity === 'pass' ? 'check' : c.severity === 'warn' ? 'alert' : 'fail'} />
                      <div><b>{c.label}</b><span className="sr-only"> ({c.severity})</span><div className="t-meta" style={{ color: 'var(--ink-2)' }}>{c.detail}</div></div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
