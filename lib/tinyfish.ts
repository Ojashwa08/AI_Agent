import { createLimiter } from "./concurrency";

export class TinyFishError extends Error {
  status?: number;
  isNetwork: boolean;

  constructor(message: string, status?: number, isNetwork = false) {
    super(message);
    this.name = "TinyFishError";
    this.status = status;
    this.isNetwork = isNetwork;
  }
}

export interface TinySearchResultItem {
  position?: number;
  title: string;
  snippet: string;
  url: string;
  site_name?: string;
  date?: string;
}

export interface TinySearchResponse {
  results: TinySearchResultItem[];
}

export interface TinyFetchPage {
  url: string;
  final_url?: string;
  title?: string;
  text: string;
}

export interface TinyFetchErrorItem {
  url: string;
  error: string;
}

export interface TinyFetchResponse {
  results: TinyFetchPage[];
  errors: TinyFetchErrorItem[];
}

// Max 4 parallel TinyFish calls across search & fetch
const tinyFishLimiter = createLimiter(4);

// 30-minute in-memory cache for fetched pages (key = URL)
const CACHE_TTL_MS = 30 * 60 * 1000;
const fetchCache = new Map<string, { page: TinyFetchPage; expiresAt: number }>();

let hasLoggedFirstSearch = false;

export function resetFirstSearchLog() {
  hasLoggedFirstSearch = false;
}

function getApiKey(): string {
  const key = process.env.TINYFISH_API_KEY?.trim();
  if (!key) {
    throw new TinyFishError("TINYFISH_API_KEY is not configured.", 401);
  }
  return key;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const runOnce = async () => {
    try {
      return await fetch(url, {
        ...init,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      throw new TinyFishError(
        err instanceof Error ? err.message : "Network error reaching TinyFish",
        undefined,
        true
      );
    }
  };

  let res = await runOnce();
  if (res.status === 429) {
    console.warn("[TinyFish] 429 rate limited, retrying once after 3 seconds...");
    await sleep(3000);
    res = await runOnce();
  }

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new TinyFishError(
      `TinyFish HTTP ${res.status}: ${body.slice(0, 200)}`,
      res.status
    );
  }

  return res;
}

export interface TinySearchParams {
  query: string;
  location?: string;
  language?: string;
  after_date?: string;
  include_domains?: string[];
  exclude_domains?: string[];
}

export async function searchTinyFish(
  params: TinySearchParams
): Promise<TinySearchResultItem[]> {
  return tinyFishLimiter(async () => {
    const apiKey = getApiKey();
    const url = new URL("https://api.search.tinyfish.ai");
    url.searchParams.set("query", params.query);
    url.searchParams.set("location", params.location ?? "IN");
    url.searchParams.set("language", params.language ?? "en");
    if (params.after_date) {
      url.searchParams.set("after_date", params.after_date);
    }
    if (params.include_domains && params.include_domains.length > 0) {
      url.searchParams.set("include_domains", params.include_domains.join(","));
    }
    if (params.exclude_domains && params.exclude_domains.length > 0) {
      url.searchParams.set("exclude_domains", params.exclude_domains.join(","));
    }

    const res = await fetchWithRetry(
      url.toString(),
      {
        method: "GET",
        headers: {
          "X-API-Key": apiKey,
        },
      },
      15_000
    );

    const data = (await res.json()) as TinySearchResponse;
    if (!hasLoggedFirstSearch) {
      hasLoggedFirstSearch = true;
      console.log(
        "[TinyFish] Raw response of first search call:",
        JSON.stringify(data, null, 2).slice(0, 2000)
      );
    }

    return Array.isArray(data.results) ? data.results : [];
  });
}

export async function fetchTinyFishBatch(
  urls: string[],
  options?: { bypassCache?: boolean }
): Promise<TinyFetchResponse> {
  if (urls.length === 0) {
    return { results: [], errors: [] };
  }

  const now = Date.now();
  const results: TinyFetchPage[] = [];
  const errors: TinyFetchErrorItem[] = [];
  const uncached: string[] = [];

  for (const u of urls) {
    if (!options?.bypassCache) {
      const cached = fetchCache.get(u);
      if (cached && cached.expiresAt > now) {
        results.push(cached.page);
        continue;
      }
    }
    uncached.push(u);
  }

  // Split uncached URLs into batches of max 10
  const batches: string[][] = [];
  for (let i = 0; i < uncached.length; i += 10) {
    batches.push(uncached.slice(i, i + 10));
  }

  const batchResponses = await Promise.all(
    batches.map((batch) =>
      tinyFishLimiter(async () => {
        const apiKey = getApiKey();
        const res = await fetchWithRetry(
          "https://api.fetch.tinyfish.ai",
          {
            method: "POST",
            headers: {
              "X-API-Key": apiKey,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ urls: batch }),
          },
          150_000
        );
        return (await res.json()) as Partial<TinyFetchResponse>;
      })
    )
  );

  for (const data of batchResponses) {
    if (Array.isArray(data.results)) {
      for (const page of data.results) {
        const normalized: TinyFetchPage = {
          url: page.url,
          final_url: page.final_url,
          title: page.title,
          text: typeof page.text === "string" ? page.text : "",
        };
        results.push(normalized);
        fetchCache.set(page.url, {
          page: normalized,
          expiresAt: Date.now() + CACHE_TTL_MS,
        });
      }
    }
    if (Array.isArray(data.errors)) {
      for (const err of data.errors) {
        errors.push({
          url: err.url,
          error: err.error || "Unknown fetch error",
        });
      }
    }
  }

  return { results, errors };
}

export function friendlyErrorMessage(err: unknown): {
  message: string;
  code?: number;
} {
  if (err instanceof TinyFishError) {
    if (err.status === 401) {
      return { message: "Your API key looks wrong", code: 401 };
    }
    if (err.status === 429) {
      return { message: "Too many requests, wait a minute", code: 429 };
    }
    if (err.status === 402) {
      return { message: "Daily free limit reached", code: 402 };
    }
    if (err.isNetwork) {
      return { message: "Couldn't reach TinyFish" };
    }
    return { message: err.message, code: err.status };
  }

  if (err instanceof Error) {
    const msg = err.message.toLowerCase();
    if (msg.includes("401") || msg.includes("api key") || msg.includes("unauthorized")) {
      return { message: "Your API key looks wrong", code: 401 };
    }
    if (msg.includes("503") || msg.includes("unavailable") || msg.includes("high demand")) {
      return {
        message: "AI model is temporarily experiencing high demand. Please try again in a few seconds.",
        code: 503,
      };
    }
    if (msg.includes("429") || msg.includes("rate limit") || msg.includes("quota")) {
      return { message: "Too many requests, wait a minute", code: 429 };
    }
    if (msg.includes("402")) {
      return { message: "Daily free limit reached", code: 402 };
    }
    if (msg.includes("fetch failed") || msg.includes("enotfound") || msg.includes("network")) {
      return { message: "Couldn't reach TinyFish" };
    }
    return { message: err.message };
  }

  return { message: "Something went wrong while searching for opportunities." };
}
