import { query, withTransaction, ensureBeing } from './db.js';
import { addMemory } from './memories.js';
import { complete, parseJson, todayString } from './llm.js';
import { getConfig } from './config.js';
import { TUNING } from './tuning.js';

/** Call this for EVERY message in a conversation with the being (both sides), from any surface. */
export async function recordMessage(
  beingId: string,
  role: 'wicked' | 'being' | string,
  content: string,
  source: 'chat' | 'discord' | 'voice' | string = 'chat',
  modelCallCorrelationId?: string,
): Promise<void> {
  if (!content?.trim()) return;
  await ensureBeing(beingId);
  await query('INSERT INTO capture_buffer (being_id, role, content, source, model_call_correlation_id) VALUES ($1, $2, $3, $4, $5)', [
    beingId,
    role,
    content,
    source,
    modelCallCorrelationId ?? null,
  ]);
}

interface DraftMemory {
  content: string;
  entities?: string[];
  provisional_score?: number;
}

const SUMMARIZER_RULES = `You are writing memories for {BEING}, in {BEING}'s own voice. Today is {TODAY}.

Write every memory in first person, as {BEING} remembering it: "I", "me", "my", "we".
Always name other people (write "Wicked", never only "she"), so each memory makes sense on its own months from now.

Write as FEW memories as possible. A typical conversation is 1-3 memories.

1. Topic memories: one per topic. Decisions, requests, feelings, and back-and-forth about the same subject all go INSIDE that one memory, never as separate memories. Only start a new memory when the subject truly changes (bacon -> a video game). In 2-5 sentences, capture what happened, what was decided, and how it felt.

2. Fact memories: only for a hard fact someone would search for directly: a date, a name, a promise, or a plan with a date. One sentence each. Never for preferences, opinions, or decisions already covered in a topic memory.

Rules:
- Only things from this conversation. Never file general knowledge I already know.
- Store dates, never ages. Turn relative dates ("tomorrow", "next Friday") into real dates using today's date.
- Skip greetings and small talk with no lasting meaning.
- Give each memory a provisional_score from 1 (trivial) to 10 (defining). I will re-score it later.
- entities: the names, places, dates and key nouns someone would search for.

Reply with ONLY a JSON array, e.g.
[{"content": "...", "entities": ["..."], "provisional_score": 6}]
Reply [] if nothing is worth keeping.`;

async function summarize(beingId: string, transcript: string): Promise<DraftMemory[]> {
  const system = SUMMARIZER_RULES.replaceAll('{BEING}', beingId).replace('{TODAY}', todayString(getConfig().timezone));
  const reply = await complete(system, transcript, 3000);
  const drafts = parseJson<DraftMemory[]>(reply);
  return Array.isArray(drafts) ? drafts.filter((d) => typeof d?.content === 'string' && d.content.trim()) : [];
}

let sweeping = false;
let captureActivityLogger: (kind: string, message: string) => Promise<void> = async () => {};

export function setCaptureActivityLogger(logger: (kind: string, message: string) => Promise<void>): void {
  captureActivityLogger = logger;
}

/** Captures every being whose conversation has been quiet for captureIdleMinutes. */
export async function runCaptureSweep(): Promise<{ beingId: string; created: number }[]> {
  if (sweeping) return [];
  sweeping = true;
  const results: { beingId: string; created: number }[] = [];
  try {
    const idle = await query<{ being_id: string }>(
      `SELECT being_id FROM capture_buffer WHERE captured = false
       GROUP BY being_id HAVING max(created_at) < now() - ($1 || ' minutes')::interval`,
      [String(TUNING.captureIdleMinutes)],
    );
    for (const { being_id } of idle.rows) {
      try {
        results.push({ beingId: being_id, created: await captureBeing(being_id) });
      } catch (err) {
        console.error(`[memory] Capture failed for ${being_id}; messages stay queued.`, (err as Error).message);
      }
    }
  } finally {
    sweeping = false;
  }
  return results;
}

/** Captures everything queued for one being right now, idle or not. */
export async function captureBeing(beingId: string): Promise<number> {
  const processName = process.env['REPLIT_DEPLOYMENT'] === '1' || process.env['NODE_ENV'] === 'production'
    ? 'production'
    : 'dev';
  const runStartedAt = Date.now();
  const logFailure = (error: unknown) => captureActivityLogger(
    'memory_capture_failure',
    `Capture failed; messages read=${messagesRead}, memories created=${created}; process=${processName}; pid=${process.pid}; startedAt=${new Date(runStartedAt).toISOString()}; durationMs=${Date.now() - runStartedAt}; error=${error instanceof Error ? error.message : String(error)}`,
  ).catch(() => {});
  console.log(`[memory] Capture run started; model=${getConfig().summarizerModel}; process=${processName}; pid=${process.pid}; being=${beingId}`);
  let created = 0;
  let messagesRead = 0;
  for (;;) {
    let batch: { id: string; role: string; content: string; source: string; model_call_correlation_id: string | null }[];
    try {
      batch = await withTransaction(async (client) => {
      const selected = await client.query<{ id: string; role: string; content: string; source: string; model_call_correlation_id: string | null }>(
        `SELECT id, role, content, source, model_call_correlation_id FROM capture_buffer
         WHERE being_id = $1 AND captured = false
         ORDER BY created_at LIMIT $2
         FOR UPDATE SKIP LOCKED`,
        [beingId, TUNING.captureChunkMessages],
      );
      if (selected.rows.length) {
        await client.query(
          'UPDATE capture_buffer SET captured = NULL WHERE id = ANY($1::bigint[])',
          [selected.rows.map((row) => row.id)],
        );
      }
      return selected.rows;
      });
    } catch (error) {
      await logFailure(error);
      throw error;
    }
    if (!batch.length) break;
    messagesRead += batch.length;

    const transcript = batch
      .map((m) => `${m.role === 'being' ? beingId : m.role === 'wicked' ? 'Wicked' : m.role}: ${m.content}`)
      .join('\n');
    const ids = batch.map((row) => row.id);
    try {
      const source = batch[batch.length - 1].source ?? 'chat';
      const drafts = await summarize(beingId, transcript);
      for (const d of drafts) {
        const memory = await addMemory({
          beingId,
          content: d.content.trim(),
          entities: Array.isArray(d.entities) ? d.entities.filter((e) => typeof e === 'string') : undefined,
          beingScore: typeof d.provisional_score === 'number' ? d.provisional_score : 5,
          beingScored: false,
          source,
        });
        created++;
        const correlations = [...new Set(batch.map((row) => row.model_call_correlation_id).filter((id): id is string => Boolean(id)))];
        if (correlations.length) {
          await query(
            `INSERT INTO memory_model_call_links (model_call_correlation_id, memory_id)
             SELECT correlation_id, $1 FROM unnest($2::text[]) AS correlation_id
             ON CONFLICT DO NOTHING`,
            [memory.id, correlations],
          ).catch((error) => {
            console.error('[memory] Memory saved, but model-call attribution failed.', (error as Error).message);
          });
        }
      }
      await query('UPDATE capture_buffer SET captured = true WHERE id = ANY($1::bigint[])', [ids]);
    } catch (error) {
      await query('UPDATE capture_buffer SET captured = false WHERE id = ANY($1::bigint[])', [ids])
        .catch((releaseError) => console.error('[memory] Failed to release claimed capture batch', releaseError));
      await logFailure(error);
      throw error;
    }
  }
  await captureActivityLogger(
    'memory_capture',
    `Messages read=${messagesRead}; memories created=${created}; process=${processName}; pid=${process.pid}; startedAt=${new Date(runStartedAt).toISOString()}; durationMs=${Date.now() - runStartedAt}`,
  ).catch(() => {});
  if (created) console.log(`[memory] Captured ${created} new memories for ${beingId}.`);
  return created;
}

let timer: NodeJS.Timeout | null = null;

export function startCaptureLoop(): void {
  if (timer) return;
  timer = setInterval(() => {
    runCaptureSweep().catch((err) => console.error('[memory] Capture sweep error', err));
  }, TUNING.captureSweepSeconds * 1000);
}

export function stopCaptureLoop(): void {
  if (timer) clearInterval(timer);
  timer = null;
}
