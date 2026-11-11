import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { AshAlert } from "@/lib/types";

type AlertResponse = { alerts: AshAlert[]; databaseAvailable: boolean };

function timeEst(value: string): string {
  return new Date(value).toLocaleString("en-US", {
    month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
    timeZone: "America/New_York",
  }) + " EST";
}

const severityClass: Record<AshAlert["severity"], string> = {
  critical: "border-red-500/40 bg-red-950/35 text-red-200",
  warning: "border-amber-400/40 bg-amber-950/25 text-amber-200",
  info: "border-white/15 bg-white/5 text-white/65",
};

export default function AlertsCard() {
  const query = useQuery<AlertResponse>({
    queryKey: ["/api/alerts"],
    refetchInterval: 30_000,
  });
  const mutation = useMutation({
    mutationFn: (path: string) => apiRequest("POST", path),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/alerts"] }),
  });
  const alerts = query.data?.alerts ?? [];
  const open = alerts.filter((alert) => !alert.resolved);
  const resolved = alerts.filter((alert) => alert.resolved).slice(0, 50);
  const unacknowledged = open.filter((alert) => !alert.acknowledged && alert.severity !== "info").length;

  return (
    <section className="border border-white/10 rounded-2xl bg-black/50 p-6 mb-6" aria-labelledby="alerts-heading">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2">
          <h2 id="alerts-heading" className="text-gold font-serif text-lg">Alerts</h2>
          {unacknowledged > 0 && <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-bold text-white">{unacknowledged}</span>}
        </div>
        {open.some((alert) => !alert.acknowledged) && (
          <button className="rounded-md border border-white/20 px-3 py-1.5 text-xs text-white/75 hover:text-white"
            onClick={() => mutation.mutate("/api/alerts/acknowledge-all")} disabled={mutation.isPending}>
            Acknowledge all
          </button>
        )}
      </div>
      {query.isError ? (
        <p role="alert" className="rounded-lg border border-red-500/40 bg-red-950/35 p-3 text-sm text-red-200">
          Can&apos;t reach the Stillwater server.
        </p>
      ) : !query.data ? <p className="text-sm text-white/40">Loading alerts…</p> : (
        <>
          {!query.data.databaseAvailable && <p role="alert" className="mb-3 text-sm text-red-200">Alert history is unavailable while the database is down; temporary alerts are shown.</p>}
          {open.length === 0 ? <p className="text-sm text-white/45">All clear.</p> : (
            <div className="space-y-2">
              {open.map((alert) => (
                <article key={alert.id} className={`rounded-xl border p-3 ${severityClass[alert.severity]}`}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium">{alert.message}{alert.count > 1 ? ` ×${alert.count}` : ""}</p>
                      <p className="mt-1 text-xs opacity-70">Last seen {timeEst(alert.lastSeen)}</p>
                      <details className="mt-2 text-xs">
                        <summary className="cursor-pointer">Details</summary>
                        <pre className="mt-2 whitespace-pre-wrap break-words font-mono">{alert.details || "No technical details."}</pre>
                      </details>
                    </div>
                    {!alert.acknowledged && <button className="shrink-0 rounded border border-current/30 px-2 py-1 text-xs"
                      onClick={() => mutation.mutate(`/api/alerts/${encodeURIComponent(String(alert.id))}/acknowledge`)}>
                      Acknowledge
                    </button>}
                  </div>
                </article>
              ))}
            </div>
          )}
          <details className="mt-4 text-sm text-white/55">
            <summary className="cursor-pointer">Resolved history ({resolved.length})</summary>
            <div className="mt-2 space-y-2">
              {resolved.map((alert) => <div key={alert.id} className="rounded-lg border border-white/10 p-3">
                <p>{alert.message}{alert.count > 1 ? ` ×${alert.count}` : ""}</p>
                <p className="mt-1 text-xs opacity-65">{alert.resolvedAt ? `Resolved ${timeEst(alert.resolvedAt)}` : timeEst(alert.lastSeen)}</p>
                <details className="mt-2 text-xs"><summary className="cursor-pointer">Details</summary><pre className="mt-2 whitespace-pre-wrap break-words">{alert.details || "No technical details."}</pre></details>
              </div>)}
            </div>
          </details>
        </>
      )}
    </section>
  );
}
