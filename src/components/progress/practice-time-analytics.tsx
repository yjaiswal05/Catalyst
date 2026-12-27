import { Card } from "@/components/ui/card";
import { formatActiveTime, formatDuration } from "@/lib/practice/time-format";
import type { PracticeTimeAnalytics } from "@/lib/progress/time-analytics";
import { ResumePracticeSessionButton } from "./resume-practice-session-button";

export function PracticeTimeAnalyticsPanel({ data }: { data: PracticeTimeAnalytics }) {
  const totalTime = formatDuration(data.total_active_milliseconds);
  const averageTime = formatDuration(data.average_active_milliseconds_per_attempted_question);

  return (
    <section className="mt-8" aria-labelledby="practice-time-heading">
      <h2 id="practice-time-heading" className="mb-3 text-lg font-semibold">Practice time</h2>
      <p className="mb-4 text-sm text-[#686a7c]">
        Active time counts only visible question practice. Wall-clock duration includes time between starting and ending a session.
      </p>
      <div className="grid gap-3 md:grid-cols-2">
        <Card className="gap-2 rounded-2xl bg-white p-5">
          <h3 className="text-sm font-semibold">Total active practice</h3>
          <p className="text-2xl font-semibold">{totalTime ?? "No tracked time yet"}</p>
        </Card>
        <Card className="gap-2 rounded-2xl bg-white p-5">
          <h3 className="text-sm font-semibold">Average active time per attempted question</h3>
          <p className="text-2xl font-semibold">{averageTime ?? "Not enough tracked data"}</p>
          <p className="text-xs text-[#686a7c]">Average across distinct attempted questions; questions without recorded time count as zero.</p>
        </Card>
      </div>

      <h3 className="mt-6 mb-3 text-base font-semibold">Active time by section</h3>
      {data.section_times.length ? (
        <div className="grid gap-3 md:grid-cols-3">
          {data.section_times.map((section) => (
            <Card key={section.section_id} className="gap-2 rounded-2xl bg-white p-5">
              <h4 className="font-semibold">{section.section_name}</h4>
              <p className="font-mono text-lg tabular-nums">
                {formatActiveTime(section.active_milliseconds) ?? "—"}
              </p>
            </Card>
          ))}
        </div>
      ) : <p className="rounded-2xl bg-white p-5 text-sm text-[#686a7c]">No section time recorded yet.</p>}

      <h3 className="mt-6 mb-3 text-base font-semibold">Recent practice sessions</h3>
      {data.recent_sessions.length ? (
        <ul className="space-y-2">
          {data.recent_sessions.map((session) => (
            <li key={session.session_id}>
              <Card className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-4">
                <div>
                  <p className="text-sm font-semibold">
                    {session.section_name ?? "Practice session"}
                    <span className="ml-2 text-xs font-medium text-[#686a7c]">{session.status.toLowerCase()}</span>
                  </p>
                  <time className="mt-1 block text-xs text-[#686a7c]" dateTime={session.started_at}>
                    Started {new Intl.DateTimeFormat("en", {
                      dateStyle: "medium",
                      timeStyle: "short",
                    }).format(new Date(session.started_at))}
                  </time>
                </div>
                <div className="flex items-center gap-4 text-xs text-[#686a7c]">
                  <dl><dt>Active</dt><dd className="mt-1 font-semibold text-[#414356]">{formatDuration(session.active_milliseconds) ?? "Not recorded"}</dd></dl>
                  <dl><dt>Wall-clock</dt><dd className="mt-1 font-semibold text-[#414356]">{formatDuration(session.wall_milliseconds) ?? "—"}</dd></dl>
                  {session.recoverable && (
                    <ResumePracticeSessionButton sessionId={session.session_id} />
                  )}
                </div>
              </Card>
            </li>
          ))}
        </ul>
      ) : <p className="rounded-2xl bg-white p-5 text-sm text-[#686a7c]">No practice sessions yet. Open a question to start one.</p>}
    </section>
  );
}
