# Scraper

One search across job boards, company career pages and remote job feeds, tuned for India, plus a resume builder that tailors an ATS-safe resume to each posting. It runs in the browser and is hosted free on GitHub Pages.

## What you can search by

- **Country and city**, with **No preference**. India is the default and lists 22 cities. Chennai also matches "Madras" and "Chennai, TN, India"; Bengaluru matches "Bangalore" and "IN-Bangalore"; Delhi NCR groups Gurugram, Noida and Delhi. Remote roles open to your country (or the world) are kept.
- **Stream**: the kind of work, such as 2D Art & Graphics, 3D/VFX & Animation, IT & Software, Accounts & Finance, Sales, Marketing, HR, Customer Support. Each chip shows how many jobs it would give. Streams are inferred from the job title, then the team, and a job that fits none has no stream rather than a guess (`src/lib/streams.ts`).
- Experience level, work mode, job type, posted date, minimum pay (in rupees for India, shown as LPA), words a job must or must not mention, and which sources to include.

## Where the jobs come from

A web page cannot call LinkedIn, Indeed or Glassdoor directly: they send no CORS headers and block bots. So the app has two paths.

| Path | Sources | How |
| --- | --- | --- |
| Live, in your browser | Company career pages (Greenhouse, Lever, Ashby, SmartRecruiters), Remotive, Remote OK, Jobicy, Arbeitnow | Public JSON APIs that allow browser requests, fetched every time you open the app. |
| Snapshot file | Indeed, Glassdoor, LinkedIn | [JobSpy](https://github.com/speedyapply/JobSpy) runs on a computer and writes `public/data/jobs.json`. The page loads it as a static file. |

The built-in India employers are Paytm, Swiggy, Meesho, Freshworks, InMobi, Zeta, Groww, Mindtickle, CRED, Atlan, HackerRank and others that hire heavily in India (Okta, MongoDB, Zscaler, Databricks, Stripe, Rubrik). Every one was checked live and returns CORS-open data. Add any other company from the **Studios** tab by pasting a link to one of its jobs.

## Making LinkedIn, Indeed and Glassdoor work

Tested from the computer this was built on (a normal home or office connection, not a cloud server):

| Site | Result | Notes |
| --- | --- | --- |
| Indeed (India) | **Works** | 25 jobs per search, with salary in rupees and a full description. |
| Glassdoor (India) | **Works** | Same. |
| LinkedIn | **Partly** | Answers some searches, then HTTP 429 ("blocked, use a proxy") for others. Without a proxy, expect gaps. |
| Naukri | **Blocked** | JobSpy's Naukri scraper got HTTP 503 every time. It is off by default. |

The first full run (219 searches: 6 cities x 12 job types x 3 sites) produced **3,694 jobs: 1,440 from Indeed, 1,394 from Glassdoor and 860 from LinkedIn**, about 600 per city.

**Run it on your own computer. That is the reliable way.**

```bash
pip install -r scraper/requirements.txt
npm run scrape            # every search in scraper/searches.json (219 requests with the defaults)
python scraper/scrape_boards.py --quick                # 2 cities x 2 terms, a few minutes at most
python scraper/scrape_boards.py --only=indeed,glassdoor  # skip LinkedIn
```

Then commit `public/data/jobs.json` and push. The deploy workflow keeps whichever snapshot is newer (yours or the live one) and publishes it.

**On GitHub Actions** the same script runs twice a day, but GitHub's servers are datacenter addresses and LinkedIn in particular blocks them. Indeed and Glassdoor usually still answer. To make LinkedIn reliable there, add a residential or rotating proxy: in the repository go to **Settings → Secrets and variables → Actions** and add a secret named `SCRAPER_PROXIES` containing comma-separated proxies (`user:pass@host:port`). The workflow passes it to JobSpy.

If a site answers nothing four times in a row, the script stops asking it for the rest of that run, so a block never turns into a long, pointless crawl. A failed run keeps the last good snapshot.

Edit `scraper/searches.json` to change cities, job titles and sites.

## Career pages (the studio feature)

Many game and art studios list openings only on their own careers page. The **Studios** tab reads those boards straight from the studio's hiring system. Paste a link to any job on a careers page and the app detects which system it uses (ported from [freehire](https://github.com/strelov1/freehire)'s `atsdetect`). Added companies are kept in your browser.

To add one for everyone, append it to `public/data/studios.json`:

```json
[{ "provider": "lever", "slug": "studio-name", "company": "Studio Name" }]
```

Supported providers: `greenhouse`, `lever`, `ashby`, `smartrecruiters`. Greenhouse and SmartRecruiters job text is fetched when you open a job, which keeps the first load light.

## Resume tailoring

Enter your experience once. For a chosen posting the app:

1. Reads the posting's required and preferred skills from its own headings.
2. Scores your match out of 100 (requirements 40, keywords 30, title 20, seniority 10). A category that cannot be judged is left out of the score instead of counting as zero.
3. Reorders and trims **your own** bullets, projects and skills by relevance to the posting.
4. Checks the result against ATS rules (single column, standard headings, dates, length, measurable results).

It never invents a claim. Every bullet is your original text, and a skill appears only if you listed or described it. Export as PDF (browser print dialog) or plain text.

## Develop

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests
npm run build      # production build in dist/
```

## Deploy

1. Push to `main`.
2. In the repository, **Settings → Pages → Source: GitHub Actions**.
3. The workflow in `.github/workflows/deploy.yml` builds, tests, scrapes and publishes. It reruns at 05:17 and 17:17 UTC.

The site is then at `https://<your-username>.github.io/<repo-name>/`.

## Limits worth knowing

- Scraping LinkedIn, Indeed and Glassdoor can conflict with their terms of service. This is for personal job searching; do not use it for resale or high-volume collection. The script pauses between searches and gives up on a blocked site instead of hammering it.
- `public/data/jobs.json` is about 5 MB for 3,700 jobs and ships to every visitor. Fewer searches means a smaller, faster page.
- Streams and city matching are rule-based, so a few jobs land in the wrong stream or none. A job with no stream still shows when no stream is selected.
- Your resume, tracker and added companies are stored in this browser only. Use **Back up** on the Resume page and **Export CSV** on the Tracker page.

## Credits

Built on ideas from [JobSpy](https://github.com/speedyapply/JobSpy) (board scraping and the job schema), [freehire](https://github.com/strelov1/freehire) (ATS detection, deterministic CV scoring, the "invents nothing" rule) and [boss-zhipin-scraper](https://github.com/eatmoreduck/boss-zhipin-scraper) (aggregate job analysis).
