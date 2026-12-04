import {
  isRecallEnabled,
  recallForPrompt,
  recordMessage,
  verifyMemoryHouse,
  isReviewEnabled,
} from "./vector-memory-runtime.mjs";
import { logger } from "../logger";
import { raiseAshAlert, resolveAshAlert } from "./alerts";

let ready = false;
let manualReviewRunning = false;
let lastHouseCheck = 0;

async function verifyMemoryConnection(): Promise<void> {
  if (Date.now() - lastHouseCheck < 60_000) return;
  try {
    await verifyMemoryHouse();
    lastHouseCheck = Date.now();
    await resolveAshAlert("memory_wrong_database");
    await resolveAshAlert("memory_connection_failure");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/WRONG DATABASE|WRONG HOUSE/i.test(message)) {
      await raiseAshAlert("memory_wrong_database", "critical", "Rowan's memory is connected to the wrong database.", message);
    } else {
      await raiseAshAlert("memory_connection_failure", "warning", "Rowan's memory database could not be reached.", message);
    }
    throw error;
  }
}
export function setVectorMemoryReady(value: boolean): void {
  ready = value;
}

export async function recordAshMemoryMessage(
  role: "wicked" | "being" | string,
  text: string,
  source: "chat" | "discord" | string,
): Promise<void> {
  if (!ready || !text.trim()) return;
  try {
    await verifyMemoryConnection();
    await recordMessage("ash", role, text, source);
    await resolveAshAlert("memory_capture_failure");
  } catch (error) {
    logger.warn({ err: error, source }, "Vector Memory message recording failed");
    void raiseAshAlert("memory_capture_failure", "warning", "Rowan's memory could not save a conversation message.", String(error));
  }
}

export async function getAshMemoryRecall(context: string): Promise<string> {
  if (!ready || !context.trim()) return "";
  try {
    await verifyMemoryConnection();
    const result = (await recallForPrompt("ash", context)).block;
    await resolveAshAlert("memory_recall_failure");
    return result;
  } catch (error) {
    logger.warn({ err: error }, "Vector Memory recall failed");
    void raiseAshAlert("memory_recall_failure", "warning", "Rowan couldn't retrieve relevant memories.", String(error));
    return "";
  }
}

export async function getAshRecallEnabled(): Promise<boolean | null> {
  if (!ready) return null;
  try {
    return await isRecallEnabled("ash");
  } catch (error) {
    logger.warn({ err: error }, "Vector Memory recall status check failed");
    return null;
  }
}

export async function getAshReviewsEnabled(): Promise<boolean | null> {
  if (!ready) return null;
  try {
    return await isReviewEnabled("ash");
  } catch (error) {
    logger.warn({ err: error }, "Vector Memory review status check failed");
    return null;
  }
}

export async function getPendingAshMemoryCount(): Promise<number> {
  if (!ready) return 0;
  try {
    return await (await import("./vector-memory-runtime.mjs")).pendingCount("ash");
  } catch (error) {
    logger.warn({ err: error }, "Vector Memory pending-count lookup failed");
    return 0;
  }
}

export async function runAshMemoryReview(askBeing: (prompt: string) => Promise<string>): Promise<any> {
  if (!ready) throw new Error("Vector Memory is not ready");
  if (manualReviewRunning) return;
  if (!(await isReviewEnabled("ash"))) return null;
  manualReviewRunning = true;
  try {
    return await (await import("./vector-memory-runtime.mjs")).runBeingReview("ash", askBeing, 10);
  } finally {
    manualReviewRunning = false;
  }
}
