import app from "./app";
import { logger } from "./lib/logger";
import { ashBridge } from "./lib/ash/bridge";
import { storage } from "./lib/ash/storage";
import { discordHerald } from "./lib/ash/discord";
import { startHangoutIdleScheduler } from "./lib/ash/hangout";
import { startSongWorker } from "./lib/ash/song-service";
import { startHeraldScheduler } from "./lib/ash/herald-scheduler";
import { releaseExistingHeraldClaimsOnce } from "./lib/ash/herald";
import { setVectorMemoryReady } from "./lib/ash/vector-memory";
import { initMemory } from "./lib/ash/vector-memory-runtime.mjs";
import { migrateLegacyStoryToBook } from "./lib/ash/story-library-migration";
import { raiseAshAlert, resolveAshAlert } from "./lib/ash/alerts";
import { pool } from "@workspace/db";
import { AGENT_NAME, renameLegacyPersonaText } from "./lib/ash/persona";

pool.on("error", (error) => {
  void raiseAshAlert(
    "database_unreachable",
    "critical",
    "Stillwater's database is unreachable — the server may not be able to save changes.",
    error.message,
  );
});

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

// Rename the current persona once; historical messages, memories and notes stay intact.
const state = await storage.getState();
if (["Ash_Cindralis", "Ash Cindralis", "Ash"].includes(state.name)) {
  await storage.updateState({
    name: AGENT_NAME,
    personaIdentity: renameLegacyPersonaText(state.personaIdentity),
    personaSoulSheet: renameLegacyPersonaText(state.personaSoulSheet),
    personaCoreAnchors: renameLegacyPersonaText(state.personaCoreAnchors),
    personaStoryPacket: renameLegacyPersonaText(state.personaStoryPacket),
  });
}

try {
  await initMemory({
    onCaptureEvent: async (kind, message) => {
      if (kind === "memory_capture_failure") {
        await raiseAshAlert("memory_summarization_failure", "warning", "Rowan's background memory summary failed.", message);
      } else {
        await resolveAshAlert("memory_summarization_failure");
      }
      await storage.logActivity(kind, message);
    },
  });
  setVectorMemoryReady(true);
  await resolveAshAlert("memory_initialization_failure");
  await resolveAshAlert("memory_wrong_database");
  logger.info("Vector Memory initialized");
} catch (err) {
  setVectorMemoryReady(false);
  const detail = err instanceof Error ? err.message : String(err);
  if (/WRONG DATABASE|WRONG HOUSE/i.test(detail)) {
    await raiseAshAlert("memory_wrong_database", "critical", "Rowan's memory is connected to the wrong database.", detail);
  } else {
    await raiseAshAlert("memory_initialization_failure", "warning", "Rowan's memory system could not start.", detail);
  }
  logger.error({ err }, "Vector Memory unavailable; starting Stillwater without memory");
}

try {
  const migrated = await migrateLegacyStoryToBook("Thoughts of Rowan");
  logger.info({ migrated }, "Story library startup migration checked");
} catch (err) {
  logger.error({ err }, "Story library startup migration failed");
  process.exit(1);
}

try {
  const released = await releaseExistingHeraldClaimsOnce();
  if (released > 0) logger.info({ released }, "Released existing undrafted Herald claims once");
} catch (err) {
  logger.error({ err }, "One-time Herald claim release failed; it will retry on next startup");
}

app.listen(port, async (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info({ port }, "Server listening");

  try {
    const moved = await storage.migrateReflectionsToDiary();
    if (moved > 0) {
      logger.info(
        { moved },
        "[migration] Moved legacy proactive reflections from chat to diary",
      );
    }
  } catch (err) {
    logger.error({ err }, "[migration] Failed to move reflections to diary");
  }

  ashBridge.start().catch((err) => {
    logger.error({ err }, "Rowan bridge failed to start");
    void raiseAshAlert("bridge_start_failure", "critical", "Rowan's reply bridge failed to start.", err instanceof Error ? err.message : String(err));
  });
  discordHerald.start().catch((err) => {
    logger.error({ err }, "Discord Court Herald failed to start");
  });
  startHangoutIdleScheduler();
  startSongWorker();
  startHeraldScheduler();
});
