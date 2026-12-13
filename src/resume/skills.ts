// Curated skill dictionary. Matching is dictionary-only, like freehire's skilltag: if a term
// is not here we emit nothing rather than guess. Each entry: canonical name → aliases.
// Covers software, game dev, art/animation and general professional skills.

export const SKILLS: Record<string, string[]> = {
  // Languages
  'JavaScript': ['javascript', 'js', 'ecmascript'], 'TypeScript': ['typescript', 'ts'],
  'Python': ['python', 'py'], 'Java': ['java'], 'C++': ['c++', 'cpp'], 'C#': ['c#', 'csharp'],
  'C': ['c language'], 'Go': ['golang'], 'Rust': ['rust'], 'Swift': ['swift'], 'Kotlin': ['kotlin'],
  'SQL': ['sql'], 'Lua': ['lua'], 'HLSL': ['hlsl'], 'GLSL': ['glsl'], 'Ruby': ['ruby'], 'PHP': ['php'],
  // Web / backend
  'React': ['react', 'reactjs', 'react.js'], 'Next.js': ['next.js', 'nextjs'], 'Vue': ['vue', 'vue.js'],
  'Angular': ['angular'], 'Node.js': ['node.js', 'nodejs', 'node'], 'GraphQL': ['graphql'],
  'REST APIs': ['rest', 'restful', 'rest api', 'rest apis'], 'HTML': ['html', 'html5'], 'CSS': ['css', 'css3'],
  'Tailwind CSS': ['tailwind', 'tailwindcss'], 'Django': ['django'], 'Flask': ['flask'], 'FastAPI': ['fastapi'],
  'Spring': ['spring boot', 'spring framework'], '.NET': ['.net', 'dotnet', 'asp.net'],
  // Data / infra
  'PostgreSQL': ['postgresql', 'postgres'], 'MySQL': ['mysql'], 'MongoDB': ['mongodb', 'mongo'],
  'Redis': ['redis'], 'Kafka': ['kafka'], 'AWS': ['aws', 'amazon web services'], 'Azure': ['azure'],
  'GCP': ['gcp', 'google cloud'], 'Docker': ['docker'], 'Kubernetes': ['kubernetes', 'k8s'],
  'Terraform': ['terraform'], 'CI/CD': ['ci/cd', 'cicd', 'continuous integration', 'continuous delivery'],
  'Git': ['git', 'github', 'gitlab'], 'Linux': ['linux'], 'Perforce': ['perforce', 'p4'],
  'Machine Learning': ['machine learning', 'ml'], 'PyTorch': ['pytorch'], 'TensorFlow': ['tensorflow'],
  'Data Analysis': ['data analysis', 'analytics'], 'Pandas': ['pandas'], 'Spark': ['spark', 'pyspark'],
  // Game dev
  'Unity': ['unity', 'unity3d'], 'Unreal Engine': ['unreal engine', 'unreal', 'ue4', 'ue5'],
  'Godot': ['godot'], 'Gameplay Programming': ['gameplay programming', 'gameplay'],
  'Game AI': ['game ai', 'behavior trees', 'behaviour trees', 'navmesh'], 'Multiplayer': ['multiplayer', 'netcode', 'networking'],
  'Shaders': ['shader', 'shaders', 'shader programming'], 'Rendering': ['rendering', 'graphics programming'],
  'Physics': ['physics simulation', 'game physics'], 'Tools Programming': ['tools programming', 'tools engineer'],
  'Level Design': ['level design', 'level designer'], 'Game Design': ['game design', 'systems design', 'game designer'],
  'Technical Design': ['technical design', 'technical designer'], 'Blueprints': ['blueprints', 'blueprint'],
  'Live Ops': ['live ops', 'liveops', 'live service'], 'QA': ['qa', 'quality assurance', 'playtesting'],
  'Monetization': ['monetization', 'monetisation', 'f2p', 'free-to-play'],
  // Art / animation
  'Blender': ['blender'], 'Maya': ['maya'], '3ds Max': ['3ds max', '3dsmax'], 'ZBrush': ['zbrush'],
  'Substance Painter': ['substance painter', 'substance'], 'Houdini': ['houdini'], 'Photoshop': ['photoshop'],
  'Illustrator': ['illustrator'], 'After Effects': ['after effects'], 'Nuke': ['nuke'], 'Marvelous Designer': ['marvelous designer'],
  'Concept Art': ['concept art', 'concept artist'], '3D Modeling': ['3d modeling', '3d modelling', '3d art', 'hard surface', 'hard-surface'],
  'Character Art': ['character art', 'character artist'], 'Environment Art': ['environment art', 'environment artist'],
  'Texturing': ['texturing', 'texture artist', 'pbr'], 'Rigging': ['rigging', 'rigger'],
  'Animation': ['animation', 'animator', 'keyframe'], 'VFX': ['vfx', 'visual effects', 'real-time vfx'],
  'Lighting': ['lighting artist', 'lighting'], 'Compositing': ['compositing', 'compositor'],
  'Motion Graphics': ['motion graphics'], 'UI Art': ['ui art', 'ui artist'], 'Technical Art': ['technical art', 'technical artist'],
  'Storyboarding': ['storyboard', 'storyboarding'], 'Pixel Art': ['pixel art'],
  // Design / product / general
  'Figma': ['figma'], 'UX Design': ['ux design', 'user experience', 'ux'], 'UI Design': ['ui design', 'user interface'],
  'User Research': ['user research', 'usability testing'], 'Prototyping': ['prototyping', 'prototype'],
  'Product Management': ['product management', 'product manager'], 'Agile': ['agile', 'scrum', 'kanban'],
  'Jira': ['jira'], 'Project Management': ['project management', 'project manager', 'producer'],
  'Stakeholder Management': ['stakeholder management', 'stakeholders'], 'Roadmapping': ['roadmap', 'roadmapping'],
  'A/B Testing': ['a/b testing', 'ab testing', 'experimentation'], 'SEO': ['seo'], 'Copywriting': ['copywriting', 'copywriter'],
  'Community Management': ['community management', 'community manager'], 'Localization': ['localization', 'localisation'],
  'Leadership': ['leadership', 'led a team', 'team lead', 'mentoring', 'mentor'],
  'Communication': ['communication', 'cross-functional', 'collaboration'],
  'Testing': ['unit testing', 'test automation', 'tdd', 'integration testing'], 'Performance Optimization': ['performance optimization', 'optimisation', 'profiling', 'optimization'],
};

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Compile once. Word-boundary-ish: symbols like + # . need a custom boundary.
const COMPILED = Object.entries(SKILLS).map(([name, aliases]) => ({
  name,
  re: new RegExp(`(?<![a-z0-9+#.])(?:${aliases.concat(name.toLowerCase()).map(escape).join('|')})(?![a-z0-9+#]|\\.[a-z])`, 'i'),
}));

// Ambiguous short aliases only count when there is corroborating technical context,
// mirroring freehire's corroboration rule. "go" the verb must not tag Go the language.
const AMBIGUOUS = new Set(['Go', 'C', 'Swift', 'Rust', 'Spring', 'Unity', 'Git', 'Lighting', 'Animation', 'Physics', 'Communication']);

export function extractSkills(text: string): string[] {
  const t = text.toLowerCase();
  const found: string[] = [];
  for (const { name, re } of COMPILED) {
    if (!re.test(t)) continue;
    if (AMBIGUOUS.has(name) && !hasCorroboration(name, t)) continue;
    found.push(name);
  }
  return found;
}

function hasCorroboration(name: string, t: string): boolean {
  switch (name) {
    case 'Go': return /\bgolang\b|\bgo\s+(?:developer|engineer|services|microservices|programming|\(golang\))|\b(?:written|experience|proficien\w*|programming)\s+in\s+go\b/.test(t);
    case 'C': return /\bc\s*(?:\/|and|,)\s*c\+\+|\bc programming\b|\bc language\b/.test(t);
    case 'Swift': return /\bswiftui\b|\bios\b|\bxcode\b/.test(t);
    case 'Rust': return /\bcargo\b|\brustlang\b|\bsystems programming\b|\brust (?:developer|engineer)\b/.test(t);
    case 'Spring': return /\bspring (?:boot|framework|mvc)\b/.test(t);
    case 'Unity': return /\bunity (?:engine|3d|developer|c#)\b|\bunity\b.*\b(?:c#|game|gameplay)\b/.test(t);
    case 'Git': return true;
    case 'Lighting': return /\blighting (?:artist|technical|pipeline)\b|\bgi\b|\blightmap/.test(t);
    case 'Animation': return /\b(?:animator|animation (?:pipeline|system|blueprint|programmer)|keyframe|mocap|rigging|skeletal)\b/.test(t);
    case 'Physics': return /\bphysics (?:engine|simulation|programmer)\b/.test(t);
    case 'Communication': return /\b(?:excellent|strong|written|verbal) communication\b|\bcross-functional\b/.test(t);
    default: return true;
  }
}

/** A regex that finds one canonical skill (any alias) in display text, for highlighting. */
export function skillPattern(name: string): RegExp | null {
  const aliases = SKILLS[name];
  if (!aliases) return null;
  return new RegExp(`(?<![A-Za-z0-9+#.])(?:${aliases.concat(name.toLowerCase()).map(escape).join('|')})(?![A-Za-z0-9+#]|\\.[A-Za-z])`, 'gi');
}

export function canonicalSkill(raw: string): string | null {
  const t = raw.toLowerCase().trim();
  for (const { name } of COMPILED) {
    if (name.toLowerCase() === t) return name;
  }
  const hits = extractSkills(raw);
  return hits[0] ?? null;
}
