// Turns a plain-text research answer into safe HTML: every character of the
// answer text is HTML-escaped (the answer is model output that may quote web
// pages, so it must never be able to inject markup), then bare http(s) URLs
// are turned into links and blank lines into paragraphs.

const URL_REGEX = /https?:\/\/[^\s<>"')\]]+/g;

function escapeHtml(s) {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function linkLabel(url) {
  // Keep the existing wol.jw.org label style; other sources show host + path.
  const label = url.startsWith('https://wol.jw.org')
    ? url.replace('https://wol.jw.org', 'wol.jw.org/…')
    : url.replace(/^https?:\/\/(www\.)?/, '');
  return label.length > 60 ? `${label.slice(0, 60)}…` : label;
}

export function formatAnswer(text) {
  const source = text || '';
  let html = '';
  let last = 0;
  for (const match of source.matchAll(URL_REGEX)) {
    let url = match[0];
    // Sentence punctuation right after a link isn't part of the URL.
    const trailing = (url.match(/[.,;:!?]+$/) || [''])[0];
    if (trailing) url = url.slice(0, -trailing.length);
    html += escapeHtml(source.slice(last, match.index));
    html += `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(linkLabel(url))}</a>`;
    html += escapeHtml(trailing);
    last = match.index + match[0].length;
  }
  html += escapeHtml(source.slice(last));

  return html
    .split(/\n\n+/)
    .filter((p) => p.trim())
    .map((p) => `<p>${p.replace(/\n/g, ' ').trim()}</p>`)
    .join('');
}
