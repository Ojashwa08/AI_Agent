import type { OpportunityCategory } from "@/config/sources";

export type OpportunityType =
  | "Internship"
  | "Hackathon"
  | "Competition"
  | "Scholarship"
  | "Fellowship"
  | "Open Source";

export type OpportunityMode =
  | "Online"
  | "In-person"
  | "Hybrid"
  | "Remote"
  | "Unknown";

export interface UnderstandResult {
  categories: OpportunityCategory[];
  keywords: string[];
  skills: string[];
  level: string;
  location_preference: string;
  search_queries: string[];
}

export interface Opportunity {
  title: string;
  organization: string;
  type: OpportunityType;
  mode: OpportunityMode;
  location: string;
  deadline_text: string;
  deadline_iso: string | null;
  eligibility: string;
  stipend_or_prize: string | null;
  link: string;
  evidence: string;
  keyword_matches: string[];
  fit_score: number;
  why_it_fits: string;
  source_name: string;
}

export type SourceStatusState = "ok" | "thin" | "failed" | "unused";

export interface SourceStatus {
  name: string;
  url: string;
  domain: string;
  category: OpportunityCategory;
  jsHeavy: boolean;
  status: SourceStatusState;
  chars: number;
  opportunitiesFound: number;
}

export type PipelineStepId =
  | "understand"
  | "search"
  | "fetch"
  | "match"
  | "done";

export type RadarSSEEvent =
  | {
      type: "step";
      step: PipelineStepId;
      message: string;
    }
  | {
      type: "keywords";
      keywords: string[];
      categories: OpportunityCategory[];
      level: string;
      location_preference: string;
    }
  | {
      type: "reading";
      pages: { url: string; label: string; status: "reading" | "ok" | "thin" | "failed" }[];
    }
  | {
      type: "result";
      opportunities: Opportunity[];
      sources: SourceStatus[];
      meta: {
        totalExtracted: number;
        droppedExpired: number;
        totalReturned: number;
      };
    }
  | {
      type: "error";
      message: string;
      code?: number;
    };
