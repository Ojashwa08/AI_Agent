"use client";

import { ExternalLink, MapPin, Calendar, Award, Users } from "lucide-react";
import type { Opportunity, OpportunityType } from "@/lib/types";

const TYPE_BADGE_STYLES: Record<OpportunityType, string> = {
  Internship:
    "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800",
  Hackathon:
    "bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800",
  Competition:
    "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800",
  Scholarship:
    "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800",
  Fellowship:
    "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800",
  "Open Source":
    "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800",
};

function isWithin7Days(deadlineIso: string | null): boolean {
  if (!deadlineIso) return false;
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const target = new Date(deadlineIso + "T00:00:00");
  const diffDays = (target.getTime() - now.getTime()) / (1000 * 60 * 60 * 24);
  return diffDays >= 0 && diffDays <= 7;
}

function getScoreCircleStyle(score: number): string {
  if (score >= 8) {
    return "bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-700";
  }
  if (score >= 5) {
    return "bg-amber-50 text-amber-700 border-amber-300 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-700";
  }
  return "bg-slate-100 text-slate-600 border-slate-300 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700";
}

export function OpportunityCard({ opportunity }: { opportunity: Opportunity }) {
  const closingSoon = isWithin7Days(opportunity.deadline_iso);
  const badgeStyle =
    TYPE_BADGE_STYLES[opportunity.type] || TYPE_BADGE_STYLES.Internship;

  return (
    <article className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm transition hover:shadow-md dark:border-slate-800 dark:bg-slate-900">
      <div>
        {/* Top row: Type badge + Fit score circle */}
        <div className="mb-3 flex items-start justify-between gap-3">
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${badgeStyle}`}
          >
            {opportunity.type}
          </span>

          <div
            title={`Fit score: ${opportunity.fit_score}/10`}
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border text-sm font-bold ${getScoreCircleStyle(
              opportunity.fit_score
            )}`}
          >
            {opportunity.fit_score}
          </div>
        </div>

        {/* Title & Organization */}
        <h3 className="text-base font-semibold leading-snug text-slate-900 dark:text-slate-100">
          {opportunity.title}
        </h3>
        <p className="mt-1 text-sm font-medium text-slate-600 dark:text-slate-400">
          {opportunity.organization}
        </p>

        {/* Metadata */}
        <div className="mt-3 space-y-1.5 text-xs text-slate-600 dark:text-slate-400">
          <div className="flex items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <span>
              {opportunity.mode}
              {opportunity.location ? ` · ${opportunity.location}` : ""}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <Calendar className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            {opportunity.deadline_iso ? (
              <span
                className={
                  closingSoon
                    ? "font-semibold text-red-600 dark:text-red-400"
                    : "text-slate-700 dark:text-slate-300"
                }
              >
                {opportunity.deadline_text} ({opportunity.deadline_iso})
                {closingSoon ? " · Closing soon" : ""}
              </span>
            ) : (
              <span className="text-slate-400 dark:text-slate-500">
                Deadline not listed - check link
              </span>
            )}
          </div>

          {opportunity.stipend_or_prize && (
            <div className="flex items-center gap-1.5">
              <Award className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
              <span className="font-medium text-slate-800 dark:text-slate-200">
                {opportunity.stipend_or_prize}
              </span>
            </div>
          )}

          <div className="flex items-start gap-1.5">
            <Users className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
            <span>{opportunity.eligibility}</span>
          </div>
        </div>

        {/* Why it fits */}
        <p className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-xs italic leading-relaxed text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
          &ldquo;{opportunity.why_it_fits}&rdquo;
        </p>

        {/* Matched keyword chips */}
        {opportunity.keyword_matches.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {opportunity.keyword_matches.slice(0, 5).map((kw) => (
              <span
                key={kw}
                className="rounded-md bg-indigo-50/80 px-2 py-0.5 text-[11px] font-medium text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300"
              >
                {kw}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800">
        <span className="text-xs text-slate-400 dark:text-slate-500">
          via {opportunity.source_name}
        </span>

        <a
          href={opportunity.link}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-600"
        >
          Apply / View
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
      </div>
    </article>
  );
}
