# Opportunity Radar

**Opportunity Radar** helps Indian college students discover **currently open** internships, hackathons, competitions, scholarships, fellowships, and open-source programs matched to their profile using live web data.

It combines **TinyFish Search & Fetch** for live web retrieval across 20 trusted Indian and global student portals with **Google Gemini (`@google/genai`)** for profile understanding, result triage, opportunity extraction, and fit scoring. Expired opportunities are filtered out in code before results are ranked and streamed to the UI over Server-Sent Events (SSE).

---

## Setup (4 Steps)

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Add your API keys to `.env.local`**
   Copy `.env.example` to `.env.local` and fill in your keys:
   ```env
   TINYFISH_API_KEY=your_tinyfish_api_key_here
   OPENROUTER_API_KEY=your_openrouter_api_key_here
   OPENROUTER_MODEL=openrouter/free
   ```
   *(Or use `GEMINI_API_KEY` + `GEMINI_MODEL=gemini-3.5-flash` if using Gemini directly.)*

3. **Test the 20 trusted sources**
   ```bash
   npm run test:sources
   ```
   This fetches all 20 source URLs via TinyFish Fetch and prints a table showing each source's status (`ok`, `thin`, or `failed`), character count, and a 120-character text preview.

4. **Run the development server**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## Adding or Removing Sources

All 20 trusted portals live in [`config/sources.ts`](config/sources.ts). Each entry has:

```ts
{
  name: "Devfolio",
  url: "https://devfolio.co/hackathons",
  domain: "devfolio.co",
  category: "Hackathons", // Internships | Hackathons | Competitions | Scholarships | Fellowships | Open Source
  jsHeavy: false,
}
```

- **To add a source:** Append a new object to `TRUSTED_SOURCES` in `config/sources.ts`.
- **To remove a source:** Delete its entry from `TRUSTED_SOURCES`.

> **Note on `jsHeavy` sources:** Sources marked `jsHeavy: true` (such as Hack2skill, DoraHacks, Unstop, Kaggle, and Buddy4Study) rely heavily on client-side JavaScript rendering and may return thin text (`< 500` chars) with TinyFish Fetch. They are prime candidates for upgrading to the **TinyFish Agent API** in a future version.
