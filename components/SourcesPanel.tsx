"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, ExternalLink } from "lucide-react";
import { TRUSTED_SOURCES } from "@/config/sources";
import type { SourceStatus } from "@/lib/types";

const STATUS_DOT: Record<SourceStatus["status"], string> = {
  ok: "bg-emerald-500",
  thin: "bg-amber-500",
  failed: "bg-red-500",
  unused: "bg-slate-300 dark:bg-slate-600",
};

const STATUS_LABEL: Record<SourceStatus["status"], string> = {
  ok: "OK",
  thin: "Thin text",
  failed: "Failed",
  unused: "Not used",
};

export function SourcesPanel({ sources }: { sources: SourceStatus[] | null }) {
  const [open, setOpen] = useState(false);

  const list: SourceStatus[] =
    sources && sources.length > 0
      ? sources
      : TRUSTED_SOURCES.map((s) => ({
          ...s,
          status: "unused",
          chars: 0,
          opportunitiesFound: 0,
        }));

  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-5 py-4 text-left"
      >
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Trusted Sources ({list.length})
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Live status and opportunities found per source
          </p>
        </div>
        {open ? (
          <ChevronUp className="h-4 w-4 text-slate-400" />
        ) : (
          <ChevronDown className="h-4 w-4 text-slate-400" />
        )}
      </button>

      {open && (
        <div className="border-t border-slate-100 px-5 py-4 dark:border-slate-800">
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {list.map((src) => (
              <div
                key={src.name}
                className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-800/40"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    title={STATUS_LABEL[src.status]}
                    className={`h-2.5 w-2.5 shrink-0 rounded-full ${STATUS_DOT[src.status]}`}
                  />
                  <div className="min-w-0">
                    <a
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 truncate font-medium text-slate-800 hover:text-indigo-600 dark:text-slate-200 dark:hover:text-indigo-400"
                    >
                      <span className="truncate">{src.name}</span>
                      <ExternalLink className="h-3 w-3 shrink-0 opacity-60" />
                    </a>
                    <p className="text-[11px] text-slate-400 dark:text-slate-500">
                      {src.category} · {STATUS_LABEL[src.status]}
                    </p>
                  </div>
                </div>

                <span className="ml-2 shrink-0 rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 shadow-xs dark:bg-slate-900 dark:text-slate-300">
                  {src.opportunitiesFound}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
