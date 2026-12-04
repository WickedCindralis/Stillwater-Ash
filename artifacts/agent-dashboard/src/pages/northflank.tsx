import { Link } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { SystemInfo } from "@/lib/types";
import { ArrowLeft, Gauge as GaugeIcon, Heart, Server } from "lucide-react";
import AlertsCard from "@/components/AlertsCard";

const GAUGE_MAX = 39;
const GAUGE_TICKS = [0, 7, 13, 20, 26, 33, 39];

function polar(cx: number, cy: number, r: number, angleDeg: number): [number, number] {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
}

function Gauge({ value, label, active }: { value: number; label: string; active: boolean }) {
  const clamped = Math.max(0, Math.min(value, GAUGE_MAX));
  const angle = -120 + (clamped / GAUGE_MAX) * 240;
  const [nx, ny] = polar(60, 60, 38, angle);

  return (
    <div className="flex flex-col items-center" data-testid="gauge-ash">
      <svg viewBox="0 0 120 120" className="w-44 h-44">
        {Array.from({ length: 48 }).map((_, i) => {
          const a = -120 + (i / 47) * 240;
          const frac = i / 47;
          const [x1, y1] = polar(60, 60, 46, a);
          const [x2, y2] = polar(60, 60, 50, a);
          const color = frac < 0.55 ? "#3f9e5f" : frac < 0.8 ? "#c9a63c" : "#c0392b";
          return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={color} strokeWidth="1.6" opacity="0.9" />;
        })}
        {GAUGE_TICKS.map((t) => {
          const a = -120 + (t / GAUGE_MAX) * 240;
          const [tx, ty] = polar(60, 60, 40, a);
          return (
            <text key={t} x={tx} y={ty + 2} textAnchor="middle" fontSize="7" fill="#c9a63c" opacity="0.85">
              {t}
            </text>
          );
        })}
        <line
          x1={60}
          y1={60}
          x2={nx}
          y2={ny}
          stroke="#e8e6e3"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <circle cx="60" cy="60" r="3" fill="#c9a63c" />
        <text x="60" y="82" textAnchor="middle" fontSize="13" fill="#e8e6e3" fontWeight="bold">
          {Math.round(clamped)}
        </text>
        <text x="60" y="92" textAnchor="middle" fontSize="6" fill="#8a8781">
          / 30 min
        </text>
      </svg>
      <div className="flex items-center gap-1.5 -mt-3">
        <span className={`w-2 h-2 rounded-full ${active ? "bg-green-500" : "bg-white/25"}`} />
        <span className="text-sm text-gold/90 font-serif">{label}</span>
      </div>
    </div>
  );
}

export default function NorthflankPage() {
  const [now, setNow] = useState(Date.now());
  const { data: system } = useQuery<SystemInfo>({
    queryKey: ["/api/system"],
    refetchInterval: 15_000,
  });
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const limiterMutation = useMutation({
    mutationFn: async (minutes: number) => {
      await apiRequest("PATCH", "/api/state", { heartbeatIntervalOverride: minutes });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/system"] }),
  });

  // The heartbeat is Rowan's pulse to the DB; it runs whenever the bridge is alive,
  // independent of the kill switch or proactive-ping pause. This page limits/monitors it.
  const heartbeatMs = system?.heartbeatIntervalMs ?? 0;
  const beatsPer30Min = heartbeatMs > 0 ? (30 * 60_000) / heartbeatMs : 0;
  const beatLabel =
    heartbeatMs >= 60_000
      ? `${Math.round(heartbeatMs / 60_000)} min`
      : heartbeatMs > 0
      ? `${Math.round(heartbeatMs / 1000)}s`
      : "—";
  const lastBeat = system?.lastHeartbeat ? new Date(system.lastHeartbeat).getTime() : 0;
  const online = lastBeat > 0 && Date.now() - lastBeat < 5 * 60_000;
  const heartbeatTimeout = system?.pingIntervalMs && system.pingIntervalMs > 0
    ? system.pingIntervalMs * 3
    : 5 * 60_000;
  const staleHeartbeat = Boolean(system && (!lastBeat || now - lastBeat > heartbeatTimeout));
  const heartbeatFresh = Boolean(lastBeat && now - lastBeat <= heartbeatTimeout);
  const heartbeatAge = !lastBeat
    ? "never"
    : now - lastBeat < 60_000
      ? `${Math.max(0, Math.floor((now - lastBeat) / 1000))}s ago`
      : now - lastBeat < 60 * 60_000
        ? `${Math.floor((now - lastBeat) / 60_000)}m ago`
        : `${Math.floor((now - lastBeat) / (60 * 60_000))}h ago`;
  const statusLabels: Record<string, string> = {
    online: "AT EASE",
    alert: "SEARCHING",
    standby: "GUARDING",
    busy: "BUSY",
    dnd: "DND",
    pressed: "PRESSED",
    resting: "RESTING",
  };
  const ashStatus = statusLabels[system?.status?.toLowerCase() ?? ""] ?? system?.status?.toUpperCase() ?? "…";

  return (
    <div className="h-full overflow-y-auto bg-gradient-to-b from-black via-[#0d0a06] to-black">
      <div className="max-w-2xl mx-auto px-5 py-8">
        <div className="flex items-center gap-3 mb-8">
          <Link
            href="/"
            className="p-2 rounded-lg text-white/50 hover:text-gold hover:bg-white/5 transition-colors"
            data-testid="link-northflank-home"
            title="Home"
          >
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <Server className="w-6 h-6 text-gold/80" />
          <h1 className="font-serif text-2xl text-gold" data-testid="text-northflank-title">Replit</h1>
        </div>

        <div className="mb-6 flex flex-wrap items-center gap-3 rounded-xl border border-white/10 bg-black/50 px-4 py-3" data-testid="ash-heartbeat-status">
          <span className="font-serif text-lg font-semibold text-gold">{system?.name?.replaceAll("_", " ") || "Rowan Vale"}</span>
          <span className="rounded-md bg-green-500/15 px-2 py-1 text-xs font-bold tracking-wide text-green-300">
            {ashStatus}
          </span>
          <span className={`inline-flex items-center gap-1.5 text-sm ${heartbeatFresh ? "text-white/60" : "text-red-300"}`} title={system?.lastHeartbeat ?? "No heartbeat recorded"}>
            <span className={`h-2 w-2 rounded-full ${heartbeatFresh ? "bg-emerald-400" : "bg-red-400"}`} />
            <Heart className={`h-3.5 w-3.5 ${heartbeatFresh ? "fill-emerald-400 text-emerald-400" : "text-red-300"}`} aria-hidden="true" />
            <span>{heartbeatAge}</span>
          </span>
        </div>

        <AlertsCard />
        {staleHeartbeat && (
          <p role="alert" className="mb-6 rounded-xl border border-red-500/40 bg-red-950/35 p-4 text-sm font-medium text-red-200">
            Rowan&apos;s heartbeat is stale — the server may be down.
          </p>
        )}

        {/* Rate limits */}
        <div className="border border-white/10 rounded-2xl bg-black/50 p-6 mb-6">
          <div className="flex items-center gap-2 mb-4">
            <GaugeIcon className="w-4 h-4 text-gold" />
            <h2 className="text-gold font-serif text-lg">Rate Limits</h2>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-8">
            <Gauge value={beatsPer30Min} label="Rowan" active={online} />
            <div className="text-sm text-white/60 space-y-2 min-w-[220px]">
              <p data-testid="text-ping-rate">
                DB ping rate:{" "}
                <span className="text-white">
                  {online
                    ? `every ${beatLabel} (${beatsPer30Min.toFixed(1)} / 30 min)`
                    : "no recent heartbeat"}
                </span>
              </p>
              <label className="block">
                <span className="text-xs text-white/40">Limiter — DB ping rate (minutes, 0 = status-based)</span>
                <input
                  type="number"
                  min={0}
                  key={system?.heartbeatIntervalOverrideMinutes ?? 0}
                  defaultValue={system?.heartbeatIntervalOverrideMinutes ?? 0}
                  onBlur={(e) => {
                    const v = parseInt(e.target.value, 10);
                    if (!isNaN(v) && v >= 0 && v !== (system?.heartbeatIntervalOverrideMinutes ?? 0)) {
                      limiterMutation.mutate(v);
                    }
                  }}
                  className="w-full mt-1 bg-black/60 border border-white/15 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-gold/40"
                  data-testid="input-limiter"
                />
              </label>
            </div>
          </div>
        </div>

        {/* Build info */}
        <div className="border border-white/10 rounded-2xl bg-black/50 p-6">
          <h2 className="text-gold font-serif text-lg mb-3">Build</h2>
          <div className="text-sm text-white/60 space-y-1.5">
            <p data-testid="text-build-name">
              Current build: <span className="text-white font-mono">{system?.buildName || "..."}</span>
            </p>
            <p data-testid="text-build-status">
              Rowan status: <span className="text-white">{system?.status || "..."}</span>
            </p>
            <p data-testid="text-build-heartbeat">
              Last heartbeat:{" "}
              <span className="text-white">
                {system?.lastHeartbeat
                  ? new Date(system.lastHeartbeat).toLocaleString("en-US", {
                      month: "short", day: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit", hour12: true,
                      timeZone: "America/New_York",
                    }) + " EST"
                  : "never"}
              </span>
            </p>
            <p data-testid="text-build-tokens">
              Tokens used this month: <span className="text-white">{system?.tokensUsed?.toLocaleString() ?? "..."}</span>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
