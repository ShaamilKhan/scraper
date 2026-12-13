import { describe, expect, it } from 'vitest';
import { htmlToText, safeUrl } from './text';

describe('htmlToText', () => {
  it('strips ordinary markup and keeps paragraph breaks', () => {
    expect(htmlToText('<p>One</p><p>Two &amp; three</p>')).toBe('One\n\nTwo & three');
  });
  it('unwraps markup that a feed escaped inside real tags', () => {
    const feed = '<p>&lt;div class=&quot;intro&quot;&gt;&lt;p&gt;Raisin is the world&rsquo;s leader&lt;/p&gt;&lt;/div&gt;</p>';
    const out = htmlToText(feed);
    expect(out).toBe('Raisin is the world’s leader');
    expect(out).not.toMatch(/[<>]|&lt;|&quot;/);
  });
  it('decodes doubly encoded entities such as &amp;nbsp;', () => {
    expect(htmlToText('<p>Work&amp;nbsp;from&amp;nbsp;home</p>')).toBe('Work from home');
  });
  it('drops script and style content', () => {
    expect(htmlToText('<p>Hi</p><script>alert(1)</script><style>p{}</style>')).toBe('Hi');
  });
  it('turns list items into bullets', () => {
    expect(htmlToText('<ul><li>C++</li><li>Unreal</li></ul>')).toContain('• C++');
  });
  it('leaves a single literal angle-bracket mention in prose alone', () => {
    expect(htmlToText('<p>Use the &lt;canvas&gt; element</p>')).toBe('Use the <canvas> element');
  });
});

describe('safeUrl', () => {
  it('allows only http and https', () => {
    expect(safeUrl('https://a.com/x')).toBe('https://a.com/x');
    expect(safeUrl('javascript:alert(1)')).toBe('');
    expect(safeUrl('data:text/html,hi')).toBe('');
    expect(safeUrl('not a url')).toBe('');
  });
});
