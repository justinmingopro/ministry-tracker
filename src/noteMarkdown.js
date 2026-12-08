import { marked } from 'marked';

// Markdown has no "indent this paragraph" syntax that survives round-tripping
// through marked — leading spaces/tabs risk being parsed as an indented code
// block instead. This marker ("→", one per indent level) prefixing a
// paragraph's raw text is invisible to marked (just ordinary characters, no
// special meaning) and gets turned into a data-indent attribute below instead
// of showing up as literal arrows.
export const INDENT_MARKER = '→';
export const MAX_INDENT = 4;

// Shared by the Notes Markdown preview, search result snippets, and the
// WYSIWYG editor's HTML bridge (RichNoteEditor.js) — turns ==highlighted==
// spans into <mark>, then renders the rest as normal Markdown. The real
// scripture_refs (used for actual clickable wol.jw.org links once saved) are
// parsed server-side in api/bear-import.js — this is just visual formatting.
export function renderNoteMarkdown(content) {
  if (!content?.trim()) return '';
  const processed = content
    .replace(/==([^=\n]+)==/g, '<mark>$1</mark>')
    // Real strikethrough (double tilde) first, so it's fully consumed
    // before the single-tilde rule below can misfire on half of a pair.
    .replace(/~~([^~\n]+)~~/g, '<del>$1</del>')
    // Bear's own convention: a single ~like this~ means underline, not
    // strikethrough — marked's GFM tilde handling would otherwise treat
    // it as strikethrough, which doesn't match what these notes meant
    // in Bear.
    .replace(/~([^~\n]+)~/g, '<u>$1</u>');
  // breaks: true — without it, marked treats a single newline as a soft
  // break that browsers collapse to a space, so any note with single
  // newlines between lines (addresses, outlines, multi-line quotes — the
  // common case, as opposed to a blank-line-separated paragraph) renders
  // as one run-on line. In the rich editor that reflow made it impossible
  // to tell where your cursor actually was relative to the text you wrote.
  let html = marked.parse(processed, { breaks: true });
  html = html.replace(new RegExp(`<p>(${INDENT_MARKER}+)`, 'g'), (_, arrows) => `<p data-indent="${arrows.length}">`);
  return html;
}
