// Research assistant: answers a question using wol.jw.org (via Claude's
// server-executed web_search tool, restricted to that domain) plus the
// user's own personal notes (study_notes + bear_notes), so the answer can
// draw on both and say clearly which is which.
import { createClient } from '@supabase/supabase-js';
import Anthropic from '@anthropic-ai/sdk';

const STOPWORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'of', 'to', 'in', 'on', 'for', 'is', 'are',
  'was', 'were', 'what', 'why', 'how', 'when', 'where', 'who', 'does', 'do',
  'did', 'can', 'should', 'would', 'could', 'about', 'with', 'that', 'this',
  'it', 'be', 'been', 'have', 'has', 'had', 'i', 'we', 'you', 'my', 'our',
  'me', 'us', 'all', 'any', 'not',
]);

function extractKeywords(text) {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9:\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOPWORDS.has(w));
  return [...new Set(words)].slice(0, 8);
}

async function findRelevantNotes(supabase, question) {
  const keywords = extractKeywords(question);
  if (keywords.length === 0) return [];

  const studyOr = keywords
    .map((k) => `title.ilike.%${k}%,content.ilike.%${k}%,scripture_ref.ilike.%${k}%,publication_ref.ilike.%${k}%`)
    .join(',');
  const bearOr = keywords.map((k) => `title.ilike.%${k}%,content.ilike.%${k}%`).join(',');

  const [studyRes, bearRes] = await Promise.all([
    supabase.from('study_notes').select('*').or(studyOr).limit(10),
    supabase.from('bear_notes').select('*').or(bearOr).limit(10),
  ]);

  const study = (studyRes.data || []).map((n) => ({
    id: n.id,
    table: 'study_notes',
    source: 'JW Library note',
    title: n.title,
    ref: n.scripture_ref || n.publication_ref || '',
    content: n.content || '',
  }));
  const bear = (bearRes.data || []).map((n) => ({
    id: n.id,
    table: 'bear_notes',
    source: 'Bear note',
    title: n.title,
    ref: (n.scripture_refs || []).map((r) => r.ref).join(', '),
    content: n.content || '',
  }));
  return [...study, ...bear];
}

function buildNotesContext(notes) {
  if (notes.length === 0) return '';
  return notes
    .map((n) => {
      const heading = `[${n.source}${n.title ? `: "${n.title}"` : ''}${n.ref ? ` (${n.ref})` : ''} — id: ${n.table}:${n.id}]`;
      return `${heading}\n${n.content.slice(0, 1500)}`;
    })
    .join('\n\n');
}

// Pulls the [[note:table:id]] citation markers Claude was instructed to add
// out of the visible answer text, resolving each against the notes actually
// looked up so the client can render real "jump to this note" links —
// rather than trusting the model to produce a correct inline hyperlink
// itself, which risks a slightly-wrong id linking to nothing or the wrong note.
function extractNoteReferences(answer, notes) {
  const byKey = new Map(notes.map((n) => [`${n.table}:${n.id}`, n]));
  const seen = new Set();
  const references = [];
  const cleaned = answer.replace(/\[\[note:(study_notes|bear_notes):([0-9a-f-]{36})\]\]/gi, (_, table, id) => {
    const key = `${table}:${id}`;
    const note = byKey.get(key);
    if (note && !seen.has(key)) {
      seen.add(key);
      references.push({ table: note.table, id: note.id, title: note.title || note.ref || 'Untitled note' });
    }
    return '';
  });
  return { cleaned: cleaned.replace(/[ \t]+\n/g, '\n').trim(), references };
}

// Verifies the caller sent a real Supabase session (not just the public anon
// key) — required both so this doesn't run up API costs for randoms who find
// the URL, and because RLS on study_notes/bear_notes means an unauthenticated
// request would see no notes anyway.
async function requireUser(request) {
  const auth = request.headers.get('authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  if (!token) return null;
  const anon = createClient(process.env.REACT_APP_SUPABASE_URL, process.env.REACT_APP_SUPABASE_ANON_KEY);
  const { data, error } = await anon.auth.getUser(token);
  if (error || !data.user) return null;
  return token;
}

// Exported as a Fetch API handler (fetch(request) -> Response), not the
// classic (req, res) => res.write(...) signature — the latter buffers the
// whole response on Vercel's Node runtime and only flushes it once the
// function returns, regardless of how many times you call res.write().
// Every genuine-streaming example in Vercel's own docs uses a Response built
// from a ReadableStream, which is what this needs to actually keep a long
// search's connection alive with real bytes instead of silently buffering.
export default {
  async fetch(request) {
    if (request.method !== 'POST') return new Response(null, { status: 405 });

    let body;
    try {
      body = await request.json();
    } catch {
      return Response.json({ error: 'Invalid JSON body' }, { status: 400 });
    }
    const { question, thread = [] } = body || {};
    if (!question) return Response.json({ error: 'No question provided' }, { status: 400 });

    const userToken = await requireUser(request);
    if (!userToken) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const supabaseUrl = process.env.REACT_APP_SUPABASE_URL;
    const supabaseKey = process.env.REACT_APP_SUPABASE_ANON_KEY;
    // Forward the caller's own session so Postgrest/RLS sees this as an
    // authenticated request, rather than reaching for a service-role key for
    // what's just a read on the logged-in user's own notes.
    const supabase = supabaseUrl && supabaseKey
      ? createClient(supabaseUrl, supabaseKey, { global: { headers: { Authorization: `Bearer ${userToken}` } } })
      : null;

    let notes = [];
    try {
      if (supabase) notes = await findRelevantNotes(supabase, question);
    } catch (err) {
      console.error('Notes lookup failed (continuing with wol.jw.org only):', err);
    }
    const notesContext = buildNotesContext(notes);

    const SYSTEM_PROMPT = `You are a research assistant for a Jehovah's Witness doing ministry and
personal Bible study. Answer questions using up to two sources:

1. wol.jw.org (the Watchtower Online Library) — use the web_search tool, and ONLY search
   wol.jw.org content.
2. The user's own personal notes (imported from JW Library and Bear), given below when any
   are relevant to this question.

RULES:
1. Prefer wol.jw.org for doctrinal or factual claims — include direct links.
2. When quoting text directly from a wol.jw.org publication, use the exact wording in
   quotation marks, and put the direct wol.jw.org link to that exact paragraph
   immediately after the closing quotation mark — not later in the answer, not grouped
   with other links. Paraphrased material (not a direct quote) doesn't need quotation
   marks, but still include its link per rule 1.
3. When a personal note is relevant, weave it in and say clearly it's from "your notes"
   (mentioning its title if it has one) — never present your own notes as wol.jw.org content
   or vice versa. Immediately after that mention, insert a citation marker using the exact
   "id:" value given with that note below — e.g. [[note:study_notes:3fa85f64-5717-4562-b3fc-2c963f66afa6]].
   Only use an id exactly as given in the PERSONAL NOTES section; never invent one. These
   markers are stripped out and rendered as clickable links before the user sees the answer,
   so don't explain or describe them.
4. If personal notes were provided but none are actually relevant to this question, ignore
   them silently — don't mention their absence.
5. If the topic isn't found on wol.jw.org, say so clearly.
6. Write in clear paragraphs. No markdown headers or bullet symbols.
${notesContext ? `\nPERSONAL NOTES that may be relevant to this question:\n\n${notesContext}` : ''}`;

    const messages = [];
    for (const turn of thread) {
      messages.push({ role: 'user', content: turn.q });
      messages.push({ role: 'assistant', content: [{ type: 'text', text: turn.a }] });
    }
    messages.push({ role: 'user', content: question });

    const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
    const encoder = new TextEncoder();

    // Minimal correlation logging — "Load failed" on the client leaves no
    // trace server-side otherwise, since a dropped connection just ends the
    // stream wherever it was, without throwing here. These lines at least
    // show whether a given request was ever invoked, how far the agentic
    // loop got, and how long it had been running when it stopped.
    const reqId = Math.random().toString(36).slice(2, 8);
    const startedAt = Date.now();
    console.log(`[search ${reqId}] start, thread length ${thread.length}`);

    // Stream newline-delimited output so the connection stays active during
    // long searches. A follow-up (more context, more search turns) can take
    // long enough that a fully silent connection risks getting dropped as
    // idle by a mobile network or an intermediate proxy. Streaming Claude's
    // actual answer text through as it's generated keeps genuine data
    // flowing continuously, and also lets the client show the answer
    // appearing live. A heartbeat stays as a secondary safety net for the
    // stretches (e.g. while a search is running) where no text is being
    // generated yet.
    let heartbeat;
    const responseStream = new ReadableStream({
      async start(controller) {
        heartbeat = setInterval(() => {
          console.log(`[search ${reqId}] heartbeat at +${Date.now() - startedAt}ms`);
          controller.enqueue(encoder.encode('\n'));
        }, 10000);
        const finish = (payload) => {
          clearInterval(heartbeat);
          console.log(`[search ${reqId}] finish at +${Date.now() - startedAt}ms, ${payload.error ? `error: ${payload.error}` : 'success'}`);
          controller.enqueue(encoder.encode(JSON.stringify({ type: 'done', ...payload }) + '\n'));
          controller.close();
        };

        try {
          // Agentic loop — keep going until Claude stops using tools.
          // Capped so a stuck pause_turn/tool_use cycle can't run
          // indefinitely within the function's time budget.
          const MAX_TURNS = 8;
          for (let turn = 0; turn < MAX_TURNS; turn++) {
            console.log(`[search ${reqId}] turn ${turn} start at +${Date.now() - startedAt}ms`);
            const stream = anthropic.messages.stream({
              model: 'claude-sonnet-5',
              max_tokens: 4096,
              system: SYSTEM_PROMPT,
              tools: [{
                type: 'web_search_20250305',
                name: 'web_search',
                max_uses: 5,
                allowed_domains: ['wol.jw.org'],
              }],
              messages,
            });

            for await (const event of stream) {
              if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
                controller.enqueue(encoder.encode(JSON.stringify({ type: 'delta', text: event.delta.text }) + '\n'));
              }
            }

            const message = await stream.finalMessage();
            messages.push({ role: 'assistant', content: message.content });

            if (message.stop_reason === 'end_turn' || message.stop_reason === 'max_tokens') {
              const rawAnswer = message.content
                .filter((b) => b.type === 'text')
                .map((b) => b.text)
                .join('\n')
                .trim();

              if (rawAnswer) {
                const { cleaned, references } = extractNoteReferences(rawAnswer, notes);
                finish({ answer: cleaned, references });
                return;
              }
              throw new Error(`No answer text returned (stop_reason: ${message.stop_reason})`);
            }

            // Server-executed tool (web_search) needs another turn to
            // continue — the assistant content is already appended above,
            // just call again.
            if (message.stop_reason === 'pause_turn') continue;

            if (message.stop_reason === 'tool_use') {
              const toolResults = message.content
                .filter((b) => b.type === 'tool_use')
                .map((b) => ({
                  type: 'tool_result',
                  tool_use_id: b.id,
                  content: b.input?.query
                    ? `Search performed for: ${b.input.query}`
                    : 'Search completed',
                }));

              messages.push({ role: 'user', content: toolResults });
              continue;
            }

            throw new Error(`Unexpected stop_reason: ${message.stop_reason}`);
          }

          throw new Error(`Search took too many turns (limit: ${MAX_TURNS})`);
        } catch (err) {
          console.error('Research assistant error:', err);
          finish({ error: err.message });
        }
      },
      cancel() {
        clearInterval(heartbeat);
      },
    });

    return new Response(responseStream, { headers: { 'Content-Type': 'application/x-ndjson' } });
  },
};
