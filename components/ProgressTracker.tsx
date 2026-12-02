"use client";

import { CheckCircle2, Circle, Loader2 } from "lucide-react";
import type { PipelineStepId } from "@/lib/types";

const STEPS: { id: PipelineStepId; label: string }[] = [
  { id: "understand", label: "Understanding you" },
  { id: "search", label: "Searching trusted sites" },
  { id: "fetch", label: "Reading pages" },
  { id: "match", label: "Matching" },
  { id: "done", label: "Done" },
];

export interface ReadingPagePill {
  url: string;
  label: string;
  status: "reading" | "ok" | "thin" | "failed";
}

interface ProgressTrackerProps {
  currentStep: PipelineStepId | null;
  statusMessage: string;
  keywords: string[];
  readingPages: ReadingPagePill[];
}

export function ProgressTracker({
  currentStep,
  statusMessage,
  keywords,
  readingPages,
}: ProgressTrackerProps) {
  if (!currentStep) return null;

  const currentIdx = STEPS.findIndex((s) => s.id === currentStep);

  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 sm:gap-4">
          {STEPS.map((step, idx) => {
            const isCompleted =
              currentStep === "done" ? true : idx < currentIdx;
            const isActive = currentStep !== "done" && idx === currentIdx;

            return (
              <div key={step.id} className="flex items-center gap-1.5 text-xs">
                {isCompleted ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                ) : isActive ? (
                  <Loader2 className="h-4 w-4 animate-spin text-indigo-600 dark:text-indigo-400" />
                ) : (
                  <Circle className="h-4 w-4 text-slate-300 dark:text-slate-700" />
                )}
                <span
                  className={
                    isCompleted
                      ? "font-medium text-slate-700 dark:text-slate-200"
                      : isActive
                        ? "font-semibold text-indigo-600 dark:text-indigo-400"
                        : "text-slate-400 dark:text-slate-600"
                  }
                >
                  {step.label}
                </span>
                {idx < STEPS.length - 1 && (
                  <span className="ml-1 hidden text-slate-300 sm:inline dark:text-slate-700">
                    →
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {statusMessage && (
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {statusMessage}
          </span>
        )}
      </div>

      {/* Extracted keyword chips */}
      {keywords.length > 0 && (
        <div className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800">
          <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-slate-400 dark:text-slate-500">
            Understood keywords
          </p>
          <div className="flex flex-wrap gap-1.5">
            {keywords.map((kw) => (
              <span
                key={kw}
                className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300"
              >
                {kw}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Pills for pages being read */}
      {readingPages.length > 0 && (
        <div className="mt-3 border-t border-slate-100 pt-3 dark:border-slate-800">
          <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-slate-400 dark:text-slate-500">
            Pages scanned ({readingPages.length})
          </p>
          <div className="flex flex-wrap gap-1.5">
            {readingPages.map((p) => {
              const dotClass =
                p.status === "ok"
                  ? "bg-emerald-500"
                  : p.status === "thin"
                    ? "bg-amber-500"
                    : p.status === "failed"
                      ? "bg-red-500"
                      : "bg-indigo-500 animate-pulse";

              return (
                <span
                  key={p.url}
                  title={p.url}
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} />
                  {p.label}
                </span>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
