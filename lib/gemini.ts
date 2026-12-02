import { GoogleGenAI } from "@google/genai";
import { ALL_CATEGORIES, type OpportunityCategory } from "@/config/sources";
import type { Opportunity, UnderstandResult } from "./types";
import type { TinySearchResultItem } from "./tinyfish";

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseJsonResponse<T>(rawText: string): T {
  const text = rawText.trim() || "{}";
  try {
    return JSON.parse(text) as T;
  } catch {
    const cleaned = text
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/```$/i, "")
      .trim();
    try {
      return JSON.parse(cleaned) as T;
    } catch {
      // Extract first JSON array or object if surrounded by prose
      const firstBracket = cleaned.search(/[\[{]/);
      const lastObj = cleaned.lastIndexOf("}");
      const lastArr = cleaned.lastIndexOf("]");
      const lastBracket = Math.max(lastObj, lastArr);
      if (firstBracket !== -1 && lastBracket > firstBracket) {
        return JSON.parse(cleaned.slice(firstBracket, lastBracket + 1)) as T;
      }
      throw new Error("Model returned invalid JSON");
    }
  }
}

function isRetryableOrFallbackError(err: unknown): { retry: boolean; fallback: boolean } {
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  if (
    msg.includes("404") ||
    msg.includes("not_found") ||
    msg.includes("no longer available") ||
    msg.includes("no endpoints found")
  ) {
    return { retry: false, fallback: true };
  }
  if (
    msg.includes("503") ||
    msg.includes("502") ||
    msg.includes("unavailable") ||
    msg.includes("high demand") ||
    msg.includes("429") ||
    msg.includes("rate limit") ||
    msg.includes("resource_exhausted")
  ) {
    return { retry: true, fallback: true };
  }
  return { retry: false, fallback: false };
}

async function generateJsonWithOpenRouter<T>(prompt: string, apiKey: string): Promise<T> {
  const configuredModel = process.env.OPENROUTER_MODEL?.trim();
  const fallbackModels = Array.from(
    new Set(
      [
        configuredModel,
        "openrouter/free",
        "meta-llama/llama-3.3-70b-instruct:free",
        "google/gemma-3-27b-it:free",
      ].filter((m): m is string => Boolean(m))
    )
  );

  let lastError: unknown;

  for (const candidateModel of fallbackModels) {
    let useResponseFormat = true;

    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const body: Record<string, unknown> = {
          model: candidateModel,
          messages: [{ role: "user", content: prompt }],
        };
        if (useResponseFormat) {
          body.response_format = { type: "json_object" };
        }

        const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
            "HTTP-Referer": "http://localhost:3000",
            "X-Title": "Opportunity Radar",
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(60_000),
        });

        if (!res.ok) {
          const errText = await res.text().catch(() => "");
          // Some free models reject response_format; retry once without it
          if (res.status === 400 && useResponseFormat) {
            useResponseFormat = false;
            continue;
          }
          throw new Error(`OpenRouter HTTP ${res.status}: ${errText.slice(0, 300)}`);
        }

        const data = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const content = data.choices?.[0]?.message?.content || "";
        return parseJsonResponse<T>(content);
      } catch (err) {
        lastError = err;
        const { retry, fallback } = isRetryableOrFallbackError(err);
        if (!fallback) {
          throw err;
        }
        if (!retry) {
          console.warn(`[OpenRouter] ${candidateModel} unavailable, trying next model...`);
          break;
        }
        console.warn(
          `[OpenRouter] ${candidateModel} transient error (attempt ${attempt + 1}), retrying...`
        );
        await sleep(1500 * (attempt + 1));
      }
    }
  }

  throw lastError;
}

async function generateJsonWithGemini<T>(prompt: string, apiKey: string): Promise<T> {
  const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash";
  const ai = new GoogleGenAI({ apiKey });
  const fallbackModels = Array.from(
    new Set([model, "gemini-3.5-flash", "gemini-3.5-flash-lite"])
  );

  let lastError: unknown;

  for (const candidateModel of fallbackModels) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await ai.models.generateContent({
          model: candidateModel,
          contents: prompt,
          config: {
            responseMimeType: "application/json",
          },
        });

        return parseJsonResponse<T>(response.text || "{}");
      } catch (err) {
        lastError = err;
        const { retry, fallback } = isRetryableOrFallbackError(err);
        if (!fallback) {
          throw err;
        }
        if (!retry) {
          console.warn(`[Gemini] ${candidateModel} unavailable (404), trying next model...`);
          break;
        }
        console.warn(
          `[Gemini] ${candidateModel} transient error (attempt ${attempt + 1}), retrying...`
        );
        await sleep(1500 * (attempt + 1));
      }
    }
  }

  throw lastError;
}

async function generateJson<T>(prompt: string): Promise<T> {
  const openRouterKey = process.env.OPENROUTER_API_KEY?.trim();
  if (openRouterKey) {
    return generateJsonWithOpenRouter<T>(prompt, openRouterKey);
  }

  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (geminiKey) {
    return generateJsonWithGemini<T>(prompt, geminiKey);
  }

  throw new Error("OPENROUTER_API_KEY or GEMINI_API_KEY is not configured (401).");
}

export async function understandProfile(params: {
  lookingFor: string;
  profile: string;
  selectedCategories: OpportunityCategory[];
  today: string;
}): Promise<UnderstandResult> {
  const categoryHint =
    params.selectedCategories.length > 0 &&
    params.selectedCategories.length < ALL_CATEGORIES.length
      ? `The student selected these categories: ${params.selectedCategories.join(", ")}.`
      : `Choose relevant categories from: ${ALL_CATEGORIES.join(", ")}.`;

  const prompt = `You are helping an Indian college student find currently open opportunities.
Today's date: ${params.today}
What the student is looking for: ${params.lookingFor}
Student profile: ${params.profile || "Indian college student"}
${categoryHint}

Return ONLY valid JSON matching this exact schema:
{
  "categories": ["one or more from: Internships, Hackathons, Competitions, Scholarships, Fellowships, Open Source"],
  "keywords": ["5-8 specific keywords, e.g. machine learning, NLP, Python, stipend"],
  "skills": ["extracted technical or domain skills"],
  "level": "1st year | 2nd year | 3rd year | final year | graduate",
  "location_preference": "remote | <city> | any",
  "search_queries": ["5 short, specific search queries combining keywords with opportunity words like internship apply, hackathon registration open, scholarship 2026-27 last date, fellowship 2027 apply"]
}`;

  const parsed = await generateJson<Partial<UnderstandResult>>(prompt);

  const validCategories = (parsed.categories || []).filter((c): c is OpportunityCategory =>
    ALL_CATEGORIES.includes(c as OpportunityCategory)
  );

  return {
    categories:
      params.selectedCategories.length > 0 &&
      params.selectedCategories.length < ALL_CATEGORIES.length
        ? params.selectedCategories
        : validCategories.length > 0
          ? validCategories
          : ["Internships", "Hackathons"],
    keywords: Array.isArray(parsed.keywords) ? parsed.keywords.slice(0, 8) : [],
    skills: Array.isArray(parsed.skills) ? parsed.skills : [],
    level: parsed.level || "3rd year",
    location_preference: parsed.location_preference || "any",
    search_queries: Array.isArray(parsed.search_queries)
      ? parsed.search_queries.slice(0, 5)
      : [params.lookingFor],
  };
}

export interface TriagedUrl {
  url: string;
  reason: string;
}

export async function triageSearchResults(params: {
  results: TinySearchResultItem[];
  keywords: string[];
  today: string;
}): Promise<TriagedUrl[]> {
  if (params.results.length === 0) return [];

  const compactResults = params.results.map((r, i) => ({
    index: i,
    title: r.title,
    snippet: r.snippet,
    url: r.url,
    date: r.date || null,
  }));

  const prompt = `You are triaging search results for an Indian college student looking for: ${params.keywords.join(", ")}.
Today's date: ${params.today}

Pick up to 8 most promising URLs that look like a SPECIFIC opportunity page or a live listing page.
REJECT listicles ("top 10", "best", "how to", "tips"), news recaps, winners/results pages, and anything clearly past its date.

Search results:
${JSON.stringify(compactResults, null, 2)}

Return ONLY a JSON array of objects:
[{ "url": "...", "reason": "short reason why this is promising" }]`;

  try {
    const parsed = await generateJson<TriagedUrl[]>(prompt);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.url === "string" && item.url.startsWith("http"))
      .slice(0, 8);
  } catch (err) {
    console.warn("[Gemini] Triage parse failed:", err);
    return [];
  }
}

export async function extractOpportunitiesFromPage(params: {
  pageText: string;
  pageUrl: string;
  sourceName: string;
  today: string;
  keywords: string[];
  profile: string;
}): Promise<Opportunity[]> {
  const truncatedText = params.pageText.slice(0, 20_000);

  const prompt = `Today's date: ${params.today}
Page URL: ${params.pageUrl}
Source name: ${params.sourceName}
Student keywords: ${params.keywords.join(", ")}
Student profile: ${params.profile || "Indian college student"}

Extract ONLY real, specific opportunities that are currently open or upcoming as of today.
Ignore ads, navigation, and expired items. If the page only shows past dates or the program is between cycles, return an empty array. NEVER invent or guess deadlines.

Return a JSON array, max 10 items:
[{
  "title": "string",
  "organization": "string",
  "type": "Internship|Hackathon|Competition|Scholarship|Fellowship|Open Source",
  "mode": "Online|In-person|Hybrid|Remote|Unknown",
  "location": "string",
  "deadline_text": "string",
  "deadline_iso": "YYYY-MM-DD or null",
  "eligibility": "one line",
  "stipend_or_prize": "string or null",
  "link": "the specific opportunity URL if present in the page, otherwise the page URL",
  "evidence": "short quote from the page showing the deadline or open status",
  "keyword_matches": ["which user keywords it matches"],
  "fit_score": 1,
  "why_it_fits": "one sentence written directly to the student"
}]

Note: fit_score must be an integer 1-10 based on keywords, skills, level, location.

Page text:
${truncatedText}`;

  try {
    const parsed = await generateJson<Array<Omit<Opportunity, "source_name">>>(prompt);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, 10).map((item) => ({
      title: String(item.title || "Untitled Opportunity").trim(),
      organization: String(item.organization || params.sourceName).trim(),
      type: item.type || "Internship",
      mode: item.mode || "Unknown",
      location: String(item.location || "India / Remote").trim(),
      deadline_text: String(item.deadline_text || "Not specified").trim(),
      deadline_iso:
        typeof item.deadline_iso === "string" && /^\d{4}-\d{2}-\d{2}$/.test(item.deadline_iso)
          ? item.deadline_iso
          : null,
      eligibility: String(item.eligibility || "Check link for eligibility").trim(),
      stipend_or_prize: item.stipend_or_prize ? String(item.stipend_or_prize).trim() : null,
      link:
        typeof item.link === "string" && item.link.startsWith("http")
          ? item.link
          : params.pageUrl,
      evidence: String(item.evidence || "").trim(),
      keyword_matches: Array.isArray(item.keyword_matches) ? item.keyword_matches : [],
      fit_score: Math.max(1, Math.min(10, Math.round(Number(item.fit_score) || 5))),
      why_it_fits: String(item.why_it_fits || "Matches your profile and interests.").trim(),
      source_name: params.sourceName,
    }));
  } catch (err) {
    console.warn(`[Gemini] Extraction failed for ${params.pageUrl}:`, err);
    return [];
  }
}
