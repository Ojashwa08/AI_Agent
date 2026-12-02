import dotenv from "dotenv";
import path from "path";
import { TRUSTED_SOURCES } from "../config/sources";
import { fetchTinyFishBatch } from "../lib/tinyfish";

dotenv.config({ path: path.resolve(process.cwd(), ".env.local") });
dotenv.config({ path: path.resolve(process.cwd(), ".env") });

async function main() {
  if (!process.env.TINYFISH_API_KEY) {
    console.error("Error: TINYFISH_API_KEY is missing in .env.local");
    process.exit(1);
  }

  console.log(`Testing ${TRUSTED_SOURCES.length} trusted sources with TinyFish Fetch...\n`);

  const urls = TRUSTED_SOURCES.map((s) => s.url);
  const res = await fetchTinyFishBatch(urls, { bypassCache: true });

  const byUrl = new Map(res.results.map((r) => [r.url, r]));
  const errByUrl = new Map(res.errors.map((e) => [e.url, e.error]));

  const rows = TRUSTED_SOURCES.map((src) => {
    const page = byUrl.get(src.url);
    const err = errByUrl.get(src.url);

    let status = "failed";
    let chars = 0;
    let preview = err ? `ERROR: ${err}` : "No data returned";

    if (page && !err) {
      chars = page.text.length;
      status = chars >= 500 ? "ok" : "thin";
      preview = page.text.replace(/\s+/g, " ").trim().slice(0, 120);
    }

    return {
      Name: src.name,
      Category: src.category,
      jsHeavy: src.jsHeavy ? "yes" : "no",
      Status: status,
      Chars: chars,
      Preview: preview,
    };
  });

  console.table(rows);

  const okCount = rows.filter((r) => r.Status === "ok").length;
  const thinCount = rows.filter((r) => r.Status === "thin").length;
  const failedCount = rows.filter((r) => r.Status === "failed").length;
  console.log(`\nSummary: ${okCount} ok, ${thinCount} thin, ${failedCount} failed.`);
}

main().catch((err) => {
  console.error("test:sources failed:", err);
  process.exit(1);
});
