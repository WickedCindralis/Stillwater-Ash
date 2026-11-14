import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { getConfig } from './config.js';
import { getPool, verifyHouse } from './db.js';

// Runs the schema (safe to repeat), then the house check.
async function main() {
  const cfg = getConfig();
  const host = new URL(cfg.dbUrl).hostname;
  if (host !== cfg.expectedDbHost) {
    throw new Error(`[memory] WRONG DATABASE: "${host}" is not "${cfg.expectedDbHost}". Migration stopped.`);
  }
  const here = path.dirname(fileURLToPath(import.meta.url));
  for (const file of ['001_schema.sql', '002_deletions.sql', '003_review_toggle.sql', '004_final_score_override.sql']) {
    const sql = await readFile(path.join(here, '..', 'sql', file), 'utf8');
    await getPool().query(sql);
  }
  console.log('[memory] Schema is in place.');
  await verifyHouse();
  await getPool().end();
}

main().catch((err) => {
  console.error(err.message ?? err);
  process.exit(1);
});
