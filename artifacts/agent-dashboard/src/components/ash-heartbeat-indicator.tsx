import { useEffect, useState } from "react";
import { Heart } from "lucide-react";

type AshHeartbeatIndicatorProps = {
  lastHeartbeat: string | null | undefined;
  status: string | null | undefined;
};

function formatAge(milliseconds: number): string {
  if (milliseconds < 60_000) return `${Math.floor(milliseconds / 1000)}s ago`;
  if (milliseconds < 60 * 60_000) return `${Math.floor(milliseconds / 60_000)}m ago`;
  if (milliseconds < 24 * 60 * 60_000) return `${Math.floor(milliseconds / (60 * 60_000))}h ago`;
  return `${Math.floor(milliseconds / (24 * 60 * 60_000))}d ago`;
}

export default function AshHeartbeatIndicator({
  lastHeartbeat,
  status,
}: AshHeartbeatIndicatorProps) {
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  const timestamp = lastHeartbeat ? new Date(lastHeartbeat).getTime() : 0;
  const age = timestamp ? Math.max(0, now - timestamp) : null;
  const statusKey = status?.toLowerCase() ?? "";
  const expectedInterval = statusKey === "alert"
    ? 30_000
    : statusKey === "standby" || statusKey === "online"
      ? 60_000
      : 120_000;
  const fresh = age !== null && age <= expectedInterval * 3;
  const ageLabel = age === null ? "never" : formatAge(age);

  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 text-[10px] ${fresh ? "text-white/50" : "text-red-300"}`}
      title={age === null ? "No heartbeat recorded" : `Last heartbeat ${ageLabel}`}
      aria-label={age === null ? "Rowan heartbeat never recorded" : `Rowan heartbeat ${ageLabel}`}
      data-testid="ash-heartbeat-indicator"
    >
      <span className={`h-1.5 w-1.5 rounded-full ${fresh ? "bg-emerald-400" : "bg-red-400"}`} />
      <Heart
        className={`h-3 w-3 ${fresh ? "fill-emerald-400 text-emerald-400" : "text-red-300"}`}
        aria-hidden="true"
      />
      <span>{ageLabel}</span>
    </span>
  );
}
