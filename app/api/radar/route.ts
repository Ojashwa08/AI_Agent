import { NextRequest } from "next/server";
import {
  ALL_CATEGORIES,
  TRUSTED_SOURCES,
  type OpportunityCategory,
  type SourceConfig,
} from "@/config/sources";
import { mapWithLimit } from "@/lib/concurrency";
import {
  extractOpportunitiesFromPage,
  triageSearchResults,
  understandProfile,
} from "@/lib/gemini";
import {
  fetchTinyFishBatch,
  friendlyErrorMessage,
  resetFirstSearchLog,
  searchTinyFish,
  type TinySearchResultItem,
} from "@/lib/tinyfish";
import type {
  Opportunity,
  RadarSSEEvent,
  SourceStatus,
  SourceStatusState,
} from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 300;

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function getDaysAgoIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

function slugifyKeyword(kw: string): string {
  return kw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function getDomain(urlStr: string): string {
  try {
    return new URL(urlStr).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

function normalizeKey(title: string, org: string): string {
  const clean = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  return `${clean(title)}::${clean(org)}`;
}

function infoRichness(opp: Opportunity): number {
  let score = 0;
  if (opp.deadline_iso) score += 3;
  if (opp.stipend_or_prize) score += 2;
  if (opp.evidence) score += opp.evidence.length / 50;
  if (opp.eligibility) score += 1;
  if (opp.link) score += 1;
  return score;
}

function findSourceForUrl(urlStr: string, sources: SourceConfig[]): SourceConfig | undefined {
  const host = getDomain(urlStr);
  return sources.find(
    (s) =>
      urlStr.startsWith(s.url) ||
      host === s.domain.replace(/^www\./, "") ||
      host.endsWith("." + s.domain.replace(/^www\./, ""))
  );
}

export async function POST(req: NextRequest) {
  let body: {
    lookingFor?: string;
    profile?: string;
    categories?: string[];
  };

  try {
    body = await req.json();
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON request body" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const lookingFor = (body.lookingFor || "").trim();
  const profile = (body.profile || "").trim();
  const requestedCategories = Array.isArray(body.categories)
    ? body.categories.filter((c): c is OpportunityCategory =>
        ALL_CATEGORIES.includes(c as OpportunityCategory)
      )
    : [];

  if (!lookingFor) {
    return new Response(
      JSON.stringify({ error: "Please describe what opportunities you are looking for." }),
      { status: 400, headers: { "Content-Type": "application/json" } }
    );
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: RadarSSEEvent) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
        } catch {
          // Stream may be closed by client
        }
      };

      try {
        resetFirstSearchLog();
        const today = getTodayIso();
        const afterDate = getDaysAgoIso(60);

        // STEP 1: UNDERSTAND
        send({
          type: "step",
          step: "understand",
          message: "Understanding your profile and goals...",
        });

        const understood = await understandProfile({
          lookingFor,
          profile,
          selectedCategories: requestedCategories,
          today,
        });

        console.log("[Radar][Step 1 - Understand]", {
          categories: understood.categories,
          keywords: understood.keywords,
          level: understood.level,
          location_preference: understood.location_preference,
          search_queries: understood.search_queries,
        });

        send({
          type: "keywords",
          keywords: understood.keywords,
          categories: understood.categories,
          level: understood.level,
          location_preference: understood.location_preference,
        });

        // STEP 2: GATHER (A and B in parallel)
        send({
          type: "step",
          step: "search",
          message: "Searching trusted sites...",
        });

        const activeSources = TRUSTED_SOURCES.filter((s) =>
          understood.categories.includes(s.category)
        );
        const includeDomains = Array.from(new Set(activeSources.map((s) => s.domain)));

        const excludeDomains = [
          "instagram.com",
          "facebook.com",
          "x.com",
          "twitter.com",
          "linkedin.com",
          "youtube.com",
          "reddit.com",
          "pinterest.com",
          "quora.com",
          "medium.com",
        ];

        // 2A: Keyword search on trusted sites + 1 open-web search
        const searchPromise = (async () => {
          const trustedSearchPromises = understood.search_queries.map((q) =>
            searchTinyFish({
              query: q,
              location: "IN",
              language: "en",
              after_date: afterDate,
              include_domains: includeDomains,
            })
          );

          const openWebQuery = understood.search_queries[0] || lookingFor;
          const openWebPromise = searchTinyFish({
            query: openWebQuery,
            location: "IN",
            language: "en",
            after_date: afterDate,
            exclude_domains: excludeDomains,
          });

          const allSearchArrays = await Promise.all([
            ...trustedSearchPromises,
            openWebPromise,
          ]);

          const merged: TinySearchResultItem[] = [];
          const seenUrls = new Set<string>();
          const domainCounts = new Map<string, number>();

          for (const arr of allSearchArrays) {
            for (const item of arr) {
              if (!item.url || seenUrls.has(item.url)) continue;
              const dom = getDomain(item.url);
              const count = domainCounts.get(dom) || 0;
              if (count >= 3) continue;
              seenUrls.add(item.url);
              domainCounts.set(dom, count + 1);
              merged.push(item);
            }
          }

          console.log(
            `[Radar][Step 2A - Search] Found ${merged.length} unique results (max 3/domain).`
          );
          return merged;
        })();

        // 2B: Source listing pages + Internshala keyword URLs
        const listingUrls: Array<{ url: string; label: string; source: SourceConfig; optional?: boolean }> =
          activeSources.map((s) => ({
            url: s.url,
            label: s.name,
            source: s,
          }));

        const internshalaSource = activeSources.find((s) => s.name === "Internshala");
        if (internshalaSource && understood.keywords.length > 0) {
          for (const kw of understood.keywords.slice(0, 2)) {
            const slug = slugifyKeyword(kw);
            if (slug) {
              listingUrls.push({
                url: `https://internshala.com/internships/${slug}-internship/`,
                label: `Internshala (${kw})`,
                source: internshalaSource,
                optional: true,
              });
            }
          }
        }

        const searchResults = await searchPromise;

        // STEP 3: TRIAGE SEARCH RESULTS (Gemini)
        const triaged = await triageSearchResults({
          results: searchResults,
          keywords: understood.keywords,
          today,
        });

        console.log("[Radar][Step 3 - Triage] Picked URLs:", triaged);

        // Combine listing URLs and triaged URLs (deduped)
        const urlMap = new Map<
          string,
          { url: string; label: string; sourceName: string; optional?: boolean }
        >();

        for (const item of listingUrls) {
          urlMap.set(item.url, {
            url: item.url,
            label: item.label,
            sourceName: item.source.name,
            optional: item.optional,
          });
        }

        for (const t of triaged) {
          if (!urlMap.has(t.url)) {
            const matchedSource = findSourceForUrl(t.url, TRUSTED_SOURCES);
            const domain = getDomain(t.url) || "Web";
            urlMap.set(t.url, {
              url: t.url,
              label: matchedSource ? `${matchedSource.name} (Match)` : domain,
              sourceName: matchedSource ? matchedSource.name : domain,
            });
          }
        }

        const pagesToFetch = Array.from(urlMap.values());

        // STEP 4: FETCH
        send({
          type: "step",
          step: "fetch",
          message: `Reading ${pagesToFetch.length} pages...`,
        });

        send({
          type: "reading",
          pages: pagesToFetch.map((p) => ({
            url: p.url,
            label: p.label,
            status: "reading",
          })),
        });

        const fetchRes = await fetchTinyFishBatch(pagesToFetch.map((p) => p.url));

        const fetchedByUrl = new Map(fetchRes.results.map((r) => [r.url, r]));
        const errorByUrl = new Map(fetchRes.errors.map((e) => [e.url, e.error]));

        const readingUpdates = pagesToFetch.map((p) => {
          const page = fetchedByUrl.get(p.url);
          const err = errorByUrl.get(p.url);
          let status: "ok" | "thin" | "failed" = "failed";
          if (page && !err) {
            status = page.text.length >= 500 ? "ok" : "thin";
          }
          console.log(
            `[Radar][Step 4 - Fetch] ${p.label} (${p.url}): ${status}, ${page?.text.length ?? 0} chars${err ? ` | error: ${err}` : ""}`
          );
          return {
            url: p.url,
            label: p.label,
            status,
          };
        });

        send({
          type: "reading",
          pages: readingUpdates,
        });

        // Build extractable pages list
        const extractTargets = pagesToFetch
          .map((p) => {
            const page = fetchedByUrl.get(p.url);
            if (!page) return null;
            // Ignore optional Internshala keyword URLs if thin (< 500 chars)
            if (p.optional && page.text.length < 500) return null;
            if (page.text.length < 200) return null;
            return {
              url: p.url,
              sourceName: p.sourceName,
              text: page.text,
            };
          })
          .filter((x): x is NonNullable<typeof x> => x !== null);

        // STEP 5: EXTRACT AND MATCH (Gemini, max 4 parallel)
        send({
          type: "step",
          step: "match",
          message: `Analyzing ${extractTargets.length} pages for open opportunities...`,
        });

        const extractedPerPage = await mapWithLimit(
          extractTargets,
          4,
          async (target) => {
            const items = await extractOpportunitiesFromPage({
              pageText: target.text,
              pageUrl: target.url,
              sourceName: target.sourceName,
              today,
              keywords: understood.keywords,
              profile,
            });
            console.log(
              `[Radar][Step 5 - Extract] ${target.sourceName} (${target.url}): ${items.length} items extracted`
            );
            return items;
          }
        );

        const allExtracted = extractedPerPage.flat();

        // STEP 6: VALIDATE AND RANK (in code, not AI)
        let droppedExpired = 0;
        const validItems: Opportunity[] = [];

        for (const opp of allExtracted) {
          if (opp.deadline_iso && opp.deadline_iso < today) {
            droppedExpired++;
            continue;
          }
          if (!opp.deadline_iso) {
            opp.deadline_text = "Deadline not listed - check link";
          }
          validItems.push(opp);
        }

        console.log(
          `[Radar][Step 6 - Validate] Extracted: ${allExtracted.length}, Dropped expired: ${droppedExpired}, Remaining: ${validItems.length}`
        );

        // Dedupe by normalized title + organization
        const dedupedMap = new Map<string, Opportunity>();
        for (const opp of validItems) {
          const key = normalizeKey(opp.title, opp.organization);
          const existing = dedupedMap.get(key);
          if (!existing || infoRichness(opp) > infoRichness(existing)) {
            dedupedMap.set(key, opp);
          }
        }

        const ranked = Array.from(dedupedMap.values())
          .sort((a, b) => {
            if (b.fit_score !== a.fit_score) {
              return b.fit_score - a.fit_score;
            }
            if (a.deadline_iso && b.deadline_iso) {
              return a.deadline_iso.localeCompare(b.deadline_iso);
            }
            if (a.deadline_iso) return -1;
            if (b.deadline_iso) return 1;
            return 0;
          })
          .slice(0, 30);

        // Build per-source status across all 20 sources
        const countBySource = new Map<string, number>();
        for (const opp of ranked) {
          countBySource.set(
            opp.source_name,
            (countBySource.get(opp.source_name) || 0) + 1
          );
        }

        const activeSourceNames = new Set(activeSources.map((s) => s.name));
        const sourceStatuses: SourceStatus[] = TRUSTED_SOURCES.map((s) => {
          if (!activeSourceNames.has(s.name)) {
            return {
              ...s,
              status: "unused" as SourceStatusState,
              chars: 0,
              opportunitiesFound: 0,
            };
          }
          const page = fetchedByUrl.get(s.url);
          const err = errorByUrl.get(s.url);
          let status: SourceStatusState = "failed";
          if (page && !err) {
            status = page.text.length >= 500 ? "ok" : "thin";
          }
          return {
            ...s,
            status,
            chars: page?.text.length ?? 0,
            opportunitiesFound: countBySource.get(s.name) || 0,
          };
        });

        send({
          type: "step",
          step: "done",
          message: "Done!",
        });

        send({
          type: "result",
          opportunities: ranked,
          sources: sourceStatuses,
          meta: {
            totalExtracted: allExtracted.length,
            droppedExpired,
            totalReturned: ranked.length,
          },
        });
      } catch (err) {
        console.error("[Radar] Pipeline error:", err);
        const friendly = friendlyErrorMessage(err);
        send({
          type: "error",
          message: friendly.message,
          code: friendly.code,
        });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
