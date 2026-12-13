# Scraper

One search across job boards, company career pages and remote job feeds, tuned for India, plus a resume builder that tailors an ATS-safe resume to each posting. It runs in the browser and is hosted free on GitHub Pages.

## What you can search by

- **Country and city**, with **No preference**. India is the default and lists 22 cities. Chennai also matches "Madras" and "Chennai, TN, India"; Bengaluru matches "Bangalore" and "IN-Bangalore"; Delhi NCR groups Gurugram, Noida and Delhi. Remote roles open to your country (or the world) are kept.
- **Stream**: the kind of work, such as 2D Art & Graphics, 3D/VFX & Animation, IT & Software, Accounts & Finance, Sales, Marketing, HR, Customer Support. Each chip shows how many jobs it would give. Streams are inferred from the job title, then the team, and a job that fits none has no stream rather than a guess (`src/lib/streams.ts`).
- Experience level, work mode, job type, posted date, minimum pay (in rupees for India, shown as LPA), words a job must or must not mention, and which sources to include.

## On a phone

The layout adapts at three widths. On a phone (up to 640 px) navigation is a bar under your thumb, a job opens full screen with Apply, Save and Tailor pinned at the bottom, Filters open as a bottom sheet you can drag down to close, the stream chips scroll sideways in one row, and the Tracker stacks its stages. The phone's Back gesture closes a job or the filter sheet instead of leaving the page. Resume has an Edit and a Preview switch, so the form and the page are never squeezed side by side. Text fields are 16 px so iPhones do not zoom in when you tap one, and every control is at least 44 px tall. Checked from 320 px (small iPhone SE) up to tablets and phones turned sideways.

## Where the jobs come from

A web page cannot call LinkedIn, Indeed or Glassdoor directly: they send no CORS headers and block bots. So the app has two paths.

| Path | Sources | How |
| --- | --- | --- |
| Live, in your browser | Company career pages (Greenhouse, Lever, Ashby, SmartRecruiters), Remotive, Remote OK, Jobicy, Arbeitnow | Public JSON APIs that allow browser requests, fetched every time you open the app. |
| Snapshot file | Indeed, Glassdoor, Naukri, LinkedIn | [JobSpy](https://github.com/speedyapply/JobSpy) runs on a computer and writes `public/data/jobs.json`. The page loads it as a static file. |

The built-in India employers are Paytm, Swiggy, Meesho, Freshworks, InMobi, Zeta, Groww, Mindtickle, CRED, Atlan, HackerRank and others that hire heavily in India (Okta, MongoDB, Zscaler, Databricks, Stripe, Rubrik). Every one was checked live and returns CORS-open data. Add any other company from the **Studios** tab by pasting a link to one of its jobs.

## Making LinkedIn, Naukri, Indeed and Glassdoor work

Tested from the computer this was built on (a normal home or office connection, not a cloud server):

| Site | Result | What it needs |
| --- | --- | --- |
| Indeed (India) | **Works** | Nothing special. 25 jobs per search, salary in rupees, full description. |
| Glassdoor (India) | **Works** | Nothing special. Same. |
| Naukri | **Works when paced** | It answers 406 or 503 when requests come in a burst. With 5 seconds between searches, all 73 searches in the full run were answered (1,150 jobs). |
| LinkedIn | **Works with pacing and retries, best with a proxy** | It answers 429 ("blocked, use a proxy") when asked too fast. With 20 seconds between searches and a 45 s then 120 s wait before retrying, 71 of 73 searches succeeded from a home connection (1,159 jobs). |

One full run from this computer produced **6,035 jobs: Indeed 1,819, Glassdoor 1,666, LinkedIn 1,400, Naukri 1,150**.

So Naukri and LinkedIn were never blocked outright. They rate-limit bursts. The script now waits between searches for each site separately, retries a limited search after a pause, and runs the four sites side by side so the slow ones do not hold up the fast ones. The settings are in `scraper/searches.json` (`pause_seconds`, `retry_waits`, `give_up_after`).

**Run it on your own computer. That is the reliable way.**

```bash
pip install -r scraper/requirements.txt
npm run scrape            # every search in scraper/searches.json (73 per site with the defaults)
python scraper/scrape_boards.py --quick                  # 2 cities x 2 terms, a few minutes at most
python scraper/scrape_boards.py --only=indeed,glassdoor  # skip the slow sites
python scraper/scrape_boards.py --only=linkedin          # one site on its own
```

A full run takes about half an hour, almost all of it LinkedIn's 20 second pause. Then commit `public/data/jobs.json` and push. The deploy workflow keeps whichever snapshot is newer (yours or the live one) and publishes it.

**A scrape never wipes the list.** Each run is merged into the previous `jobs.json`: a job stays for `keep_days` (14) after it was last seen, so a site that was blocked on one run keeps its older jobs instead of vanishing. The file also records, per site, how many searches were answered, and the page tells you when a site came back short.

**On GitHub Actions** the same script runs twice a day, but GitHub's servers are datacenter addresses, and none of the four sites has been tested from them yet. LinkedIn is the one most likely to block them. Check the first scheduled run's log (the Actions tab) to see which sites answered. To make LinkedIn reliable there, add a residential or rotating proxy: in the repository go to **Settings → Secrets and variables → Actions** and add a secret named `SCRAPER_PROXIES` containing comma-separated proxies (`user:pass@host:port`). The workflow passes it to JobSpy. Without it, the run still keeps your last good LinkedIn jobs for 14 days.

If a site answers nothing four times in a row, the script stops asking it for the rest of that run, so a block never turns into a long, pointless crawl.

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
- `public/data/jobs.json` is about 7 MB for 6,000 jobs (about 1.5 MB once the host compresses it) and ships to every visitor. Fewer searches or a shorter `keep_days` means a smaller, faster page.
- Streams and city matching are rule-based, so a few jobs land in the wrong stream or none. A job with no stream still shows when no stream is selected.
- Your resume, tracker and added companies are stored in this browser only. Use **Back up** on the Resume page and **Export CSV** on the Tracker page.

## Credits

Built on ideas from [JobSpy](https://github.com/speedyapply/JobSpy) (board scraping and the job schema), [freehire](https://github.com/strelov1/freehire) (ATS detection, deterministic CV scoring, the "invents nothing" rule) and [boss-zhipin-scraper](https://github.com/eatmoreduck/boss-zhipin-scraper) (aggregate job analysis).
