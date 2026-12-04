import { and, desc, eq, sql } from "drizzle-orm";
import { ashAlerts, db } from "@workspace/db";

export const REPLY_STALL_MINUTES = 3;
export const ALERT_POLL_SECONDS = 30;
export const TOKEN_SPIKE_PER_HOUR = 500_000;
export const HEARTBEAT_STALE_MULTIPLIER = 3;
export const HEARTBEAT_STALE_FALLBACK_MS = 5 * 60_000;

export type AlertSeverity = "critical" | "warning" | "info";
export type AshAlert = {
  id: number | string;
  severity: AlertSeverity;
  type: string;
  message: string;
  details: string;
  firstSeen: Date | string;
  lastSeen: Date | string;
  count: number;
  acknowledged: boolean;
  acknowledgedAt: Date | string | null;
  resolved: boolean;
  resolvedAt: Date | string | null;
};

const memoryAlerts = new Map<string, AshAlert>();
const tokenSamples: { at: number; tokens: number }[] = [];
let lastModelState: "primary" | "fallback" | null = null;
let tokenUsageTimer: NodeJS.Timeout | null = null;

function isDbFailure(error: unknown): boolean {
  const code = String((error as { code?: unknown })?.code ?? "");
  return code.startsWith("08") || code.startsWith("53") || code === "ECONNREFUSED" ||
    code === "ETIMEDOUT" || code === "EHOSTUNREACH" || code === "ENETUNREACH";
}

function incrementMemoryAlert(
  type: string,
  severity: AlertSeverity,
  message: string,
  details: string,
): void {
  const current = memoryAlerts.get(type);
  const now = new Date();
  if (current && !current.resolved) {
    current.count++;
    current.lastSeen = now;
    current.message = message;
    current.details = details;
    current.severity = severity;
  } else {
    memoryAlerts.set(type, {
      id: `memory:${type}`,
      severity,
      type,
      message,
      details,
      firstSeen: now,
      lastSeen: now,
      count: 1,
      acknowledged: false,
      acknowledgedAt: null,
      resolved: false,
      resolvedAt: null,
    });
  }
}

export async function raiseAshAlert(
  type: string,
  severity: AlertSeverity,
  message: string,
  details = "",
): Promise<void> {
  try {
    await db.insert(ashAlerts).values({ type, severity, message, details })
      .onConflictDoUpdate({
        target: ashAlerts.type,
        targetWhere: sql`${ashAlerts.resolved} = false`,
        set: {
          severity,
          message,
          details,
          lastSeen: new Date(),
          count: sql`${ashAlerts.count} + 1`,
        },
      });
    await flushMemoryAlerts();
  } catch (error) {
    incrementMemoryAlert(type, severity, message, details || String(error));
    if (isDbFailure(error)) {
      incrementMemoryAlert(
        "database_unreachable",
        "critical",
        "Stillwater's database is unreachable — alerts are being held temporarily.",
        String(error),
      );
    }
  }
}

async function flushMemoryAlerts(): Promise<void> {
  const now = new Date();
  for (const alert of memoryAlerts.values()) {
    await db.insert(ashAlerts).values({
      severity: alert.severity,
      type: alert.type,
      message: alert.message,
      details: alert.details,
      firstSeen: new Date(alert.firstSeen),
      lastSeen: new Date(alert.lastSeen),
      count: alert.count,
      acknowledged: alert.acknowledged,
      acknowledgedAt: alert.acknowledgedAt ? new Date(alert.acknowledgedAt) : null,
      resolved: true,
      resolvedAt: now,
    });
  }
  memoryAlerts.clear();
  await db.update(ashAlerts)
    .set({ resolved: true, resolvedAt: now })
    .where(and(eq(ashAlerts.type, "database_unreachable"), eq(ashAlerts.resolved, false)));
}

export async function reportAshDatabaseFailure(error: unknown, operation = "database operation"): Promise<void> {
  await raiseAshAlert(
    "database_failure",
    "critical",
    "Stillwater's database is unreachable or rejected a write.",
    `${operation}: ${error instanceof Error ? error.message : String(error)}`,
  );
}

export async function resolveAshAlert(type: string): Promise<void> {
  try {
    await db.update(ashAlerts)
      .set({ resolved: true, resolvedAt: new Date() })
      .where(and(eq(ashAlerts.type, type), eq(ashAlerts.resolved, false)));
  } catch (error) {
    if (isDbFailure(error)) {
      incrementMemoryAlert(
        "database_unreachable",
        "critical",
        "Stillwater's database is unreachable — alerts are being held temporarily.",
        String(error),
      );
    }
  }
  const transient = memoryAlerts.get(type);
  if (transient) {
    transient.resolved = true;
    transient.resolvedAt = new Date();
  }
}

export async function listAshAlerts(): Promise<{ alerts: AshAlert[]; databaseAvailable: boolean }> {
  try {
    await flushMemoryAlerts();
    const open = await db.select().from(ashAlerts)
      .where(eq(ashAlerts.resolved, false))
      .orderBy(ascAlertSeverity(), desc(ashAlerts.lastSeen))
      .limit(500);
    const resolved = await db.select().from(ashAlerts)
      .where(eq(ashAlerts.resolved, true))
      .orderBy(desc(ashAlerts.resolvedAt), desc(ashAlerts.lastSeen))
      .limit(50);
    const pending = [...memoryAlerts.values()].filter((alert) => !alert.resolved);
    return { alerts: [...pending, ...open, ...resolved] as AshAlert[], databaseAvailable: true };
  } catch (error) {
    incrementMemoryAlert(
      "database_unreachable",
      "critical",
      "Stillwater's database is unreachable — the server may be unavailable.",
      String(error),
    );
    return { alerts: [...memoryAlerts.values()], databaseAvailable: false };
  }
}

function ascAlertSeverity() {
  return sql`CASE ${ashAlerts.severity} WHEN 'critical' THEN 0 WHEN 'warning' THEN 1 ELSE 2 END`;
}

export async function acknowledgeAshAlert(id: string): Promise<boolean> {
  if (id.startsWith("memory:")) {
    const alert = memoryAlerts.get(id.slice("memory:".length));
    if (!alert) return false;
    alert.acknowledged = true;
    alert.acknowledgedAt = new Date();
    return true;
  }
  const numericId = Number(id);
  if (!Number.isSafeInteger(numericId) || numericId <= 0) return false;
  try {
    const result = await db.update(ashAlerts)
      .set({ acknowledged: true, acknowledgedAt: new Date() })
      .where(eq(ashAlerts.id, numericId))
      .returning({ id: ashAlerts.id });
    return result.length > 0;
  } catch {
    return false;
  }
}

export async function acknowledgeAllAshAlerts(): Promise<void> {
  try {
    await db.update(ashAlerts)
      .set({ acknowledged: true, acknowledgedAt: new Date() })
      .where(eq(ashAlerts.acknowledged, false));
  } catch (error) {
    incrementMemoryAlert(
      "database_unreachable",
      "critical",
      "Stillwater's database is unreachable — alerts are being held temporarily.",
      String(error),
    );
  }
  for (const alert of memoryAlerts.values()) {
    alert.acknowledged = true;
    alert.acknowledgedAt = new Date();
  }
}

function evaluateTokenWindow(): void {
  const now = Date.now();
  while (tokenSamples.length && tokenSamples[0]!.at < now - 60 * 60_000) tokenSamples.shift();
  const total = tokenSamples.reduce((sum, item) => sum + item.tokens, 0);
  if (total > TOKEN_SPIKE_PER_HOUR) {
    void raiseAshAlert("token_spike", "warning", "Rowan's token use is unusually high this hour.",
      `Rolling-hour total: ${total.toLocaleString()} tokens; threshold: ${TOKEN_SPIKE_PER_HOUR.toLocaleString()}.`);
  } else {
    void resolveAshAlert("token_spike");
  }
}

export function recordAshTokenUsage(tokens: number): void {
  if (!Number.isFinite(tokens) || tokens <= 0) return;
  const now = Date.now();
  tokenSamples.push({ at: now, tokens });
  evaluateTokenWindow();
  if (!tokenUsageTimer) {
    tokenUsageTimer = setInterval(evaluateTokenWindow, ALERT_POLL_SECONDS * 1000);
    tokenUsageTimer.unref?.();
  }
}

export async function recordAshModelState(
  active: "primary" | "fallback",
  primaryName: string,
  fallbackName: string,
): Promise<void> {
  if (active === "fallback") {
    await raiseAshAlert(
      "model_fallback",
      "warning",
      "Rowan is using the fallback model.",
      `Primary: ${primaryName}; fallback: ${fallbackName}.`,
    );
  } else {
    await resolveAshAlert("model_fallback");
    if (lastModelState === "fallback") {
      await raiseAshAlert(
        "model_primary_restored",
        "info",
        "Rowan has returned to the primary model.",
        `Primary: ${primaryName}; fallback: ${fallbackName}.`,
      );
      await resolveAshAlert("model_primary_restored");
    }
  }
  lastModelState = active;
}
