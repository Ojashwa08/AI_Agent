"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Radar,
  Search,
  Sparkles,
  Moon,
  Sun,
  AlertCircle,
  Clock,
  ArrowUpDown,
} from "lucide-react";
import { ALL_CATEGORIES, type OpportunityCategory } from "@/config/sources";
import type {
  Opportunity,
  OpportunityType,
  PipelineStepId,
  RadarSSEEvent,
  SourceStatus,
} from "@/lib/types";
import { OpportunityCard } from "@/components/OpportunityCard";
import {
  ProgressTracker,
  type ReadingPagePill,
} from "@/components/ProgressTracker";
import { SourcesPanel } from "@/components/SourcesPanel";

const EXAMPLES = [
  {
    label: "Paid AI/ML internship, 3rd year B.Tech",
    lookingFor: "Paid AI/ML internship, remote or Bengaluru",
    profile:
      "3rd year B.Tech CSE student in India, skills in Python, PyTorch, NLP, and FastAPI.",
    categories: ["Internships"] as OpportunityCategory[],
  },
  {
    label: "Hackathons for beginners in web dev",
    lookingFor: "Online or hybrid hackathons for beginners in web development",
    profile:
      "2nd year engineering student, knows React, Next.js, TypeScript, and Tailwind CSS.",
    categories: ["Hackathons"] as OpportunityCategory[],
  },
  {
    label: "Scholarships for engineering students",
    lookingFor: "Merit or need-based scholarships and fellowships for Indian engineering students",
    profile:
      "1st year B.Tech student in India, strong academic record, interested in research.",
    categories: ["Scholarships", "Fellowships"] as OpportunityCategory[],
  },
];

const OPPORTUNITY_TYPES: OpportunityType[] = [
  "Internship",
  "Hackathon",
  "Competition",
  "Scholarship",
  "Fellowship",
  "Open Source",
];

function isClosingSoon(deadlineIso: string | null): boolean {
  if (!deadlineIso) return false;
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const target = new Date(deadlineIso + "T00:00:00");
  const diffDays = (target.getTime() - now.getTime()) / (1000 * 60 * 60 * 24);
  return diffDays >= 0 && diffDays <= 14;
}

export default function HomePage() {
  const [darkMode, setDarkMode] = useState(false);
  const [lookingFor, setLookingFor] = useState("");
  const [profile, setProfile] = useState("");
  const [selectedCategories, setSelectedCategories] = useState<OpportunityCategory[]>([]);

  const [loading, setLoading] = useState(false);
  const [currentStep, setCurrentStep] = useState<PipelineStepId | null>(null);
  const [statusMessage, setStatusMessage] = useState("");
  const [keywords, setKeywords] = useState<string[]>([]);
  const [readingPages, setReadingPages] = useState<ReadingPagePill[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [sources, setSources] = useState<SourceStatus[] | null>(null);
  const [hasSearched, setHasSearched] = useState(false);

  // Result filters
  const [typeFilter, setTypeFilter] = useState<OpportunityType | "All">("All");
  const [closingSoonOnly, setClosingSoonOnly] = useState(false);
  const [sortBy, setSortBy] = useState<"fit" | "deadline">("fit");

  useEffect(() => {
    const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    setDarkMode(prefersDark);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", darkMode);
  }, [darkMode]);

  const toggleCategory = (cat: OpportunityCategory) => {
    setSelectedCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const applyExample = (ex: (typeof EXAMPLES)[number]) => {
    setLookingFor(ex.lookingFor);
    setProfile(ex.profile);
    setSelectedCategories(ex.categories);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lookingFor.trim() || loading) return;

    setLoading(true);
    setErrorMsg(null);
    setOpportunities([]);
    setKeywords([]);
    setReadingPages([]);
    setCurrentStep("understand");
    setStatusMessage("Starting radar...");
    setHasSearched(true);
    setTypeFilter("All");
    setClosingSoonOnly(false);

    try {
      const res = await fetch("/api/radar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lookingFor,
          profile,
          categories: selectedCategories,
        }),
      });

      if (!res.ok || !res.body) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || "Could not start Opportunity Radar.");
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split("\n\n");
        buffer = lines.pop() || "";

        for (const chunk of lines) {
          const dataLine = chunk
            .split("\n")
            .find((l) => l.startsWith("data: "));
          if (!dataLine) continue;

          const event = JSON.parse(dataLine.slice(6)) as RadarSSEEvent;
          if (event.type === "step") {
            setCurrentStep(event.step);
            setStatusMessage(event.message);
          } else if (event.type === "keywords") {
            setKeywords(event.keywords);
          } else if (event.type === "reading") {
            setReadingPages(event.pages);
          } else if (event.type === "result") {
            setOpportunities(event.opportunities);
            setSources(event.sources);
          } else if (event.type === "error") {
            setErrorMsg(event.message);
            setCurrentStep(null);
          }
        }
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Something went wrong while searching."
      );
      setCurrentStep(null);
    } finally {
      setLoading(false);
    }
  };

  const filteredOpportunities = useMemo(() => {
    let list = opportunities;
    if (typeFilter !== "All") {
      list = list.filter((o) => o.type === typeFilter);
    }
    if (closingSoonOnly) {
      list = list.filter((o) => isClosingSoon(o.deadline_iso));
    }
    return [...list].sort((a, b) => {
      if (sortBy === "deadline") {
        if (a.deadline_iso && b.deadline_iso) {
          return a.deadline_iso.localeCompare(b.deadline_iso);
        }
        if (a.deadline_iso) return -1;
        if (b.deadline_iso) return 1;
        return b.fit_score - a.fit_score;
      }
      return b.fit_score - a.fit_score;
    });
  }, [opportunities, typeFilter, closingSoonOnly, sortBy]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 transition-colors dark:bg-slate-950 dark:text-slate-100">
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        {/* Top bar */}
        <header className="mb-8 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
              <Radar className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
                Opportunity Radar
              </h1>
              <p className="text-xs text-slate-500 sm:text-sm dark:text-slate-400">
                Live opportunities from 20 trusted sources, matched to you
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setDarkMode((v) => !v)}
            aria-label="Toggle dark mode"
            className="rounded-xl border border-slate-200 bg-white p-2.5 text-slate-600 shadow-xs transition hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </header>

        {/* Search Form */}
        <form
          onSubmit={handleSubmit}
          className="mb-6 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label
                htmlFor="lookingFor"
                className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-200"
              >
                What are you looking for?
              </label>
              <textarea
                id="lookingFor"
                rows={3}
                required
                value={lookingFor}
                onChange={(e) => setLookingFor(e.target.value)}
                placeholder="e.g. Paid ML internship, remote, or AI hackathons with cash prizes"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100 dark:placeholder-slate-500 dark:focus:bg-slate-800"
              />
            </div>

            <div>
              <label
                htmlFor="profile"
                className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-200"
              >
                About you
              </label>
              <textarea
                id="profile"
                rows={3}
                value={profile}
                onChange={(e) => setProfile(e.target.value)}
                placeholder="Course, year, college/city, skills, interests (e.g. 3rd year B.Tech CSE in Pune, Python, React, ML)"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100 dark:placeholder-slate-500 dark:focus:bg-slate-800"
              />
            </div>
          </div>

          {/* Category chips */}
          <div className="mt-4">
            <span className="mb-2 block text-xs font-medium text-slate-500 dark:text-slate-400">
              Categories (leave on All to let AI decide)
            </span>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setSelectedCategories([])}
                className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                  selectedCategories.length === 0
                    ? "bg-indigo-600 text-white shadow-xs"
                    : "border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                }`}
              >
                All
              </button>
              {ALL_CATEGORIES.map((cat) => {
                const active = selectedCategories.includes(cat);
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => toggleCategory(cat)}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                      active
                        ? "bg-indigo-600 text-white shadow-xs"
                        : "border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Example presets + Submit button */}
          <div className="mt-5 flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                <Sparkles className="h-3.5 w-3.5" />
                Try:
              </span>
              {EXAMPLES.map((ex) => (
                <button
                  key={ex.label}
                  type="button"
                  onClick={() => applyExample(ex)}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-600 transition hover:border-indigo-300 hover:text-indigo-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-indigo-700 dark:hover:text-indigo-300"
                >
                  {ex.label}
                </button>
              ))}
            </div>

            <button
              type="submit"
              disabled={loading || !lookingFor.trim()}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-indigo-500 dark:hover:bg-indigo-600"
            >
              <Search className="h-4 w-4" />
              {loading ? "Scanning live sources..." : "Find opportunities"}
            </button>
          </div>
        </form>

        {/* Live Progress Tracker */}
        <div className="mb-6">
          <ProgressTracker
            currentStep={currentStep}
            statusMessage={statusMessage}
            keywords={keywords}
            readingPages={readingPages}
          />
        </div>

        {/* Friendly Error Banner */}
        {errorMsg && (
          <div className="mb-6 flex items-center gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
            <AlertCircle className="h-5 w-5 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Filters + Results */}
        {hasSearched && !loading && !errorMsg && (
          <section className="mb-8">
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              {/* Type filter chips */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setTypeFilter("All")}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                    typeFilter === "All"
                      ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                      : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                  }`}
                >
                  All ({opportunities.length})
                </button>
                {OPPORTUNITY_TYPES.map((t) => {
                  const count = opportunities.filter((o) => o.type === t).length;
                  if (count === 0) return null;
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTypeFilter(t)}
                      className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                        typeFilter === t
                          ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                          : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                      }`}
                    >
                      {t} ({count})
                    </button>
                  );
                })}
              </div>

              {/* Closing soon toggle & Sort */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setClosingSoonOnly((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                    closingSoonOnly
                      ? "border-red-300 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/50 dark:text-red-300"
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                  }`}
                >
                  <Clock className="h-3.5 w-3.5" />
                  Closing soon
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setSortBy((s) => (s === "fit" ? "deadline" : "fit"))
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                >
                  <ArrowUpDown className="h-3.5 w-3.5" />
                  Sort: {sortBy === "fit" ? "Best match" : "Deadline"}
                </button>
              </div>
            </div>

            {filteredOpportunities.length > 0 ? (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {filteredOpportunities.map((opp, idx) => (
                  <OpportunityCard
                    key={`${opp.link}-${opp.title}-${idx}`}
                    opportunity={opp}
                  />
                ))}
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-700 dark:bg-slate-900">
                <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                  No currently open opportunities matched those filters.
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Try broadening your keywords, selecting &ldquo;All&rdquo; categories,
                  or turning off the &ldquo;Closing soon&rdquo; filter.
                </p>
              </div>
            )}
          </section>
        )}

        {/* Collapsible Sources Panel */}
        <SourcesPanel sources={sources} />
      </div>
    </div>
  );
}
