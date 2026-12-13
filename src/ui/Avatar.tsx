// A coloured initial tile for a company. The colour comes from the name, so a company looks
// the same everywhere, and a list of jobs becomes easy to scan without loading any logo.

const HUES = [20, 55, 95, 150, 200, 245, 295, 345];

function hash(s: string): number {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

function initials(name: string): string {
  const words = name.replace(/[^\p{L}\p{N} ]+/gu, ' ').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  const first = words[0] ?? '';
  if (words.length === 1) return first.slice(0, 2);
  return `${first[0] ?? ''}${words[1]?.[0] ?? ''}`;
}

export function Avatar({ name, size = 44 }: { name: string; size?: number }) {
  const hue = HUES[hash(name.toLowerCase()) % HUES.length] ?? 200;
  return (
    <span className="avatar" aria-hidden="true" style={{ ['--h' as string]: hue, width: size, height: size, fontSize: size * 0.36 }}>
      {initials(name)}
    </span>
  );
}
