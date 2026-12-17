import { formatAnswer } from './formatAnswer';

describe('formatAnswer', () => {
  test('links wol.jw.org URLs with the existing short label', () => {
    const html = formatAnswer('See https://wol.jw.org/en/wol/d/r1/lp-e/1001060 for more.');
    expect(html).toContain('<a href="https://wol.jw.org/en/wol/d/r1/lp-e/1001060"');
    expect(html).toContain('>wol.jw.org/…/en/wol/d/r1/lp-e/1001060</a> for more.');
  });

  test('links other-source URLs and keeps trailing punctuation outside the link', () => {
    const html = formatAnswer('Rashi (https://www.sefaria.org/Rashi_on_Exodus.3.14). Also see https://biblehub.com/exodus/3-14.htm.');
    expect(html).toContain('<a href="https://www.sefaria.org/Rashi_on_Exodus.3.14"');
    expect(html).toContain('<a href="https://biblehub.com/exodus/3-14.htm"');
    expect(html).toContain('3-14.htm</a>.</p>');
    expect(html).toContain('>sefaria.org/Rashi_on_Exodus.3.14</a>)');
  });

  test('puts a link right after a closing quotation mark', () => {
    const html = formatAnswer('He wrote "I will be what I will be"https://example.org/x here.');
    expect(html).toContain('&quot;I will be what I will be&quot;<a href="https://example.org/x"');
  });

  test('escapes HTML so model or web-page text cannot inject markup', () => {
    const html = formatAnswer('<img src=x onerror="alert(1)"> and <script>bad()</script> https://example.org/?a=1&b=2');
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<script');
    expect(html).toContain('&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');
    expect(html).toContain('href="https://example.org/?a=1&amp;b=2"');
  });

  test('does not make a link out of a non-http(s) scheme', () => {
    const html = formatAnswer('javascript:alert(1) and data:text/html,hi');
    expect(html).not.toContain('<a ');
  });

  test('splits blank lines into paragraphs and joins single newlines', () => {
    expect(formatAnswer('One\nline.\n\nSecond paragraph.')).toBe('<p>One line.</p><p>Second paragraph.</p>');
  });

  test('handles empty or missing text', () => {
    expect(formatAnswer('')).toBe('');
    expect(formatAnswer(undefined)).toBe('');
  });
});
