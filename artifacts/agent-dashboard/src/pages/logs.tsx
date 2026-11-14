import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ChevronDown, Loader2, RefreshCw, ScrollText } from "lucide-react";
import { Link } from "wouter";

type ModelCallLog = {
  id: number;
  source: string;
  model: string;
  totalTokens: number;
  inputTokens: number;
  cachedTokens: number;
  cachingPercent: number | null;
  status: string;
  responseText: string;
  vectorMemories: {
    memories: Array<{ id: string; content: string; source: string | null; createdAt: string }>;
    capturePending: boolean;
    hasCapture: boolean;
  } | null;
  createdAt: string;
};

const timeFormatter = new Intl.DateTimeFormat(undefined, {
  hour: "numeric",
  minute: "2-digit",
});

const fullDateFormatter = new Intl.DateTimeFormat(undefined, {
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

export default function LogsPage() {
  const [expandedLogId, setExpandedLogId] = useState<number | null>(null);
  const [expandedMemoryLogId, setExpandedMemoryLogId] = useState<number | null>(null);
  const logsQuery = useQuery<{ logs: ModelCallLog[] }>({
    queryKey: ["/api/logs"],
    refetchInterval: 15_000,
  });

  return (
    <main className="h-full overflow-y-auto bg-gradient-to-b from-black via-[#180713] to-black text-white">
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-8 sm:py-10">
        <Link
          href="/"
          className="mb-6 inline-flex items-center gap-2 text-sm text-white/50 transition hover:text-gold"
          data-testid="link-logs-home"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Stillwater
        </Link>

        <section className="overflow-hidden rounded-2xl border border-fuchsia-500/25 bg-[#2a0718]/85 shadow-[0_20px_80px_rgba(70,0,30,0.18)]">
          <header className="flex flex-wrap items-center justify-between gap-4 border-b border-fuchsia-300/10 px-5 py-5 sm:px-7">
            <div className="flex items-center gap-3">
              <ScrollText className="h-5 w-5 text-[#d8bd70]" />
              <div>
                <h1 className="font-serif text-2xl text-[#e0c76a]">System Log</h1>
                <p className="mt-1 text-xs text-white/40">Model usage for Ash’s messages</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void logsQuery.refetch()}
              disabled={logsQuery.isFetching}
              className="inline-flex items-center gap-2 border border-white/10 px-3 py-2 text-xs text-white/55 transition hover:border-gold/30 hover:text-gold disabled:opacity-40"
              data-testid="button-refresh-logs"
            >
              {logsQuery.isFetching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              Refresh
            </button>
          </header>

          <div className="overflow-x-auto p-3 sm:p-5">
            <div className="min-w-[620px]">
              <div className="grid grid-cols-[1.15fr_1.2fr_1.1fr_1fr_0.9fr] gap-2 px-3 pb-2 text-[9px] font-semibold uppercase tracking-[0.16em] text-white/35 sm:px-4">
                <span>Time</span>
                <span>Source</span>
                <span>Model</span>
                <span className="text-right">Token amount</span>
                <span className="text-right">Caching %</span>
              </div>

              {logsQuery.isLoading ? (
                <div className="flex items-center justify-center gap-2 border border-white/[0.07] bg-black/20 px-4 py-12 text-sm text-white/45">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Loading logs…
                </div>
              ) : logsQuery.isError ? (
                <div className="border border-red-300/20 bg-red-950/20 px-4 py-8 text-center">
                  <p className="text-sm text-red-200/80">Could not load model logs.</p>
                  <button onClick={() => void logsQuery.refetch()} className="mt-3 text-xs text-[#e0c76a] hover:text-white" data-testid="button-retry-logs">
                    Try again
                  </button>
                </div>
              ) : logsQuery.data?.logs.length ? (
                <div className="space-y-2">
                  {logsQuery.data.logs.map((entry) => {
                    const date = new Date(entry.createdAt);
                    const validDate = !Number.isNaN(date.getTime());
                    return (
                      <div
                        key={entry.id}
                        className="space-y-2"
                        data-testid={`row-model-log-${entry.id}`}
                      >
                        <button
                          type="button"
                          onClick={() => setExpandedLogId((current) => current === entry.id ? null : entry.id)}
                          aria-expanded={expandedLogId === entry.id}
                          aria-controls={`model-log-details-${entry.id}`}
                          className={`grid w-full grid-cols-[1.15fr_1.2fr_1.1fr_1fr_0.9fr] items-center gap-2 rounded-lg border px-3 py-3 text-left font-mono text-xs transition sm:px-4 ${
                            entry.status === "failed"
                              ? "border-red-300/15 bg-red-950/20 hover:border-red-200/30"
                              : "border-white/[0.07] bg-black/20 hover:border-gold/30"
                          }`}
                          data-testid={`button-expand-model-log-${entry.id}`}
                        >
                          <time title={validDate ? fullDateFormatter.format(date) : entry.createdAt} className="truncate text-white/45">
                            {validDate ? timeFormatter.format(date) : "—"}
                          </time>
                          <span className="truncate">
                            <span className="rounded border border-amber-300/20 bg-amber-300/[0.06] px-1.5 py-1 text-[10px] text-amber-100/65">
                              {entry.source}
                            </span>
                          </span>
                          <span className="truncate">
                            <span className="rounded border border-violet-300/25 bg-violet-300/[0.06] px-1.5 py-1 text-[10px] text-violet-200/80">
                              {entry.model}
                            </span>
                          </span>
                          <span className="text-right text-emerald-300/80">
                            {entry.status === "failed" ? "Failed" : `${entry.totalTokens.toLocaleString()} tok`}
                          </span>
                          <span className="flex items-center justify-end gap-1 text-right text-emerald-300/80">
                            {entry.status === "failed" || entry.cachingPercent === null ? "—" : `${entry.cachingPercent.toFixed(1)}%`}
                            <ChevronDown className={`h-3 w-3 shrink-0 text-white/35 transition-transform ${expandedLogId === entry.id ? "rotate-180" : ""}`} />
                          </span>
                        </button>
                        {expandedLogId === entry.id && (
                          <div
                            id={`model-log-details-${entry.id}`}
                            className="rounded-lg border border-fuchsia-300/10 bg-black/30 px-4 py-4"
                            data-testid={`details-model-log-${entry.id}`}
                          >
                            <p className="mb-2 text-[9px] font-semibold uppercase tracking-[0.16em] text-white/35">Generated response</p>
                            {entry.responseText ? (
                              <p className="whitespace-pre-wrap break-words font-mono text-xs leading-5 text-emerald-200/75">
                                {entry.responseText}
                              </p>
                            ) : (
                              <p className="text-xs text-white/40">No response text is available for this log entry.</p>
                            )}
                            <div className="mt-4 border-t border-white/[0.08] pt-3">
                              <button
                                type="button"
                                onClick={() => setExpandedMemoryLogId((current) => current === entry.id ? null : entry.id)}
                                aria-expanded={expandedMemoryLogId === entry.id}
                                aria-controls={`model-log-memories-${entry.id}`}
                                className="inline-flex items-center gap-2 rounded border border-violet-300/20 bg-violet-300/[0.05] px-3 py-2 text-xs text-violet-100/75 transition hover:border-violet-200/40 hover:text-violet-100"
                                data-testid={`button-expand-model-log-memories-${entry.id}`}
                              >
                                <ChevronDown className={`h-3 w-3 transition-transform ${expandedMemoryLogId === entry.id ? "rotate-180" : ""}`} />
                                Vector Brain memories
                              </button>
                              {expandedMemoryLogId === entry.id && (
                                <div id={`model-log-memories-${entry.id}`} className="mt-3 space-y-2" data-testid={`details-model-log-memories-${entry.id}`}>
                                  {!entry.vectorMemories ? (
                                    <p className="text-xs text-white/40">Vector Brain memory details are unavailable for this call.</p>
                                  ) : entry.vectorMemories.capturePending ? (
                                    <p className="text-xs text-amber-100/65">Memory capture is queued and may stay pending while Vector Brain capture is paused. Refresh the logs to check again.</p>
                                  ) : entry.vectorMemories.memories.length > 0 ? (
                                    entry.vectorMemories.memories.map((memory) => (
                                      <article key={memory.id} className="rounded border border-violet-300/10 bg-violet-950/20 px-3 py-2">
                                        <p className="whitespace-pre-wrap break-words font-mono text-xs leading-5 text-violet-100/75">{memory.content}</p>
                                        <p className="mt-1 text-[10px] text-white/35">
                                          {memory.source || "unknown source"} · {new Date(memory.createdAt).toLocaleString()}
                                        </p>
                                      </article>
                                    ))
                                  ) : entry.vectorMemories.hasCapture ? (
                                    <p className="text-xs text-white/40">Capture finished; Vector Brain added no new memories for this conversation.</p>
                                  ) : (
                                    <p className="text-xs text-white/40">No Vector Brain capture is linked to this model call.</p>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="border border-dashed border-white/10 bg-black/10 px-4 py-12 text-center">
                  <p className="font-serif text-lg text-white/65">No model calls recorded yet.</p>
                  <p className="mt-2 text-xs text-white/35">New calls will appear here with token and cache usage.</p>
                </div>
              )}
            </div>
          </div>
          <p className="px-5 pb-5 text-[10px] text-white/30 sm:px-7">
            Caching percentage is cached input tokens divided by total input tokens. Only calls recorded after this feature was added will appear.
          </p>
        </section>
      </div>
    </main>
  );
}
