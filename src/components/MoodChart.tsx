import type { Call } from "@/lib/types";

/** Mood (1-5) over the last completed calls, oldest on the left. */
export function MoodChart({ calls }: { calls: Call[] }) {
  const points = calls
    .filter((c) => c.status === "completed" && c.mood)
    .slice(0, 14)
    .reverse();
  if (points.length < 2) {
    return <p className="text-sm text-muted">The mood trend appears after two completed calls.</p>;
  }
  const w = 320;
  const h = 90;
  const x = (i: number) => 12 + (i * (w - 24)) / (points.length - 1);
  const y = (mood: number) => h - 12 - ((mood - 1) * (h - 24)) / 4;
  const path = points.map((c, i) => `${i ? "L" : "M"}${x(i)},${y(c.mood!)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-24 w-full" role="img" aria-label="Mood over recent calls">
      {[1, 3, 5].map((m) => (
        <line key={m} x1="0" x2={w} y1={y(m)} y2={y(m)} stroke="var(--sig-rule-strong)" strokeDasharray="3 4" />
      ))}
      <path d={path} fill="none" stroke="var(--chart-1)" strokeWidth="2.5" strokeLinejoin="round" />
      {points.map((c, i) => (
        <circle
          key={c.id}
          cx={x(i)}
          cy={y(c.mood!)}
          r="4.5"
          fill={c.concern === "urgent" ? "var(--sig-error)" : c.concern === "watch" ? "var(--gold-500)" : "var(--chart-1)"}
        />
      ))}
    </svg>
  );
}
