// Small, dependency-free text helpers shared by every adapter.

const ENTITIES: Record<string, string> = {
  '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&apos;': "'",
  '&nbsp;': ' ', '&ndash;': '–', '&mdash;': '—', '&rsquo;': '’', '&lsquo;': '‘',
  '&rdquo;': '”', '&ldquo;': '“', '&hellip;': '…', '&bull;': '•',
};

export function decodeEntities(s: string): string {
  return s
    .replace(/&(?:amp|lt|gt|quot|apos|nbsp|ndash|mdash|rsquo|lsquo|rdquo|ldquo|hellip|bull|#39);/g, (m) => ENTITIES[m] ?? m)
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
}

function stripOnce(s: string): string {
  return decodeEntities(
    s
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
      .replace(/<\s*br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|h[1-6]|ul|ol|tr)>/gi, '\n\n')
      .replace(/<li[^>]*>/gi, '\n• ')
      .replace(/<[^>]+>/g, ''),
  );
}

const TAG = /<\/?[a-z][a-z0-9]*[\s>/]/gi;

/**
 * HTML → readable plain text. Several feeds escape their inner markup (`<p>&lt;p&gt;…`) or
 * encode twice (`&amp;nbsp;`), so strip and decode in passes until no markup is left.
 */
export function htmlToText(html: string | null | undefined): string {
  if (!html) return '';
  let s = html;
  for (let i = 0; i < 3; i++) {
    s = stripOnce(s);
    // Two or more tag-like tokens left means a layer of escaped markup; one is just prose.
    if ((s.match(TAG) ?? []).length < 2) break;
  }
  if (/&(?:nbsp|amp|quot|#39|#\d+);/.test(s)) s = decodeEntities(s);
  return s
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Only http(s) links are ever rendered as hrefs; a `javascript:` URL from a feed becomes ''. */
export function safeUrl(s: string | undefined | null): string {
  if (!s) return '';
  try {
    const u = new URL(s);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : '';
  } catch {
    return '';
  }
}

export function slugify(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

export function normalizeWords(s: string): string[] {
  return s.toLowerCase().match(/[a-z0-9+#.]+/g) ?? [];
}

/** Stable, order-independent key for cross-source de-duplication. */
export function dedupeKey(title: string, company: string, location: string): string {
  const t = normalizeWords(title).join(' ');
  const c = normalizeWords(company).join(' ');
  const l = normalizeWords(location).slice(0, 2).join(' ');
  return `${c}|${t}|${l}`;
}

export function parseSalaryText(s: string | undefined | null): {
  min?: number; max?: number; currency?: string; interval?: 'year' | 'month' | 'hour';
} {
  if (!s) return {};
  const currency = /€/.test(s) ? 'EUR' : /£/.test(s) ? 'GBP' : /\$/.test(s) ? 'USD' : undefined;
  const nums = [...s.matchAll(/(\d[\d,.]*)\s*(k)?/gi)]
    .map((m) => {
      const raw = Number((m[1] ?? '').replace(/,/g, ''));
      return m[2] ? raw * 1000 : raw;
    })
    .filter((n) => Number.isFinite(n) && n > 0);
  if (!nums.length) return {};
  const interval = /hour|\/hr|hourly/i.test(s) ? 'hour' : /month/i.test(s) ? 'month' : 'year';
  return { min: Math.min(...nums), max: Math.max(...nums), currency, interval };
}

/** Annualise so a min-salary filter compares like with like. */
export function annualSalary(
  amount: number | undefined,
  interval: 'year' | 'month' | 'hour' | undefined,
): number | undefined {
  if (amount === undefined) return undefined;
  if (interval === 'hour') return amount * 2080;
  if (interval === 'month') return amount * 12;
  return amount;
}
