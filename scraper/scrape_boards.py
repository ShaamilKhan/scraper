"""Scheduled scrape of the big job boards, run by GitHub Actions.

Why this exists: LinkedIn, Indeed and Glassdoor do not allow requests from a browser page
(no CORS, bot protection), so the hosted site cannot call them directly. This script runs
server-side on a schedule via JobSpy, normalises every posting into the same shape the web
app uses, and writes public/data/jobs.json, which the site loads as a static file.

Reads searches.json for what to look for. A board that fails is logged and skipped, so one
blocked site never loses the others' results.

Run it yourself (no GitHub needed):  pip install -r scraper/requirements.txt && python scraper/scrape_boards.py
Pass --only indeed,glassdoor to limit the sites, or --quick for a small test run.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONFIG = ROOT / "scraper" / "searches.json"
OUT = ROOT / "public" / "data" / "jobs.json"

# Annualisation matches src/lib/text.ts so the same salary filter works on both paths.
INTERVAL = {"yearly": "year", "monthly": "month", "hourly": "hour", "weekly": "year", "daily": "year"}
ANNUAL = {"weekly": 52, "daily": 260}


def clean(v):
    """JobSpy returns pandas NaN for missing values; JSON needs None."""
    try:
        if v is None or v != v:
            return None
    except Exception:
        pass
    return v


def seniority(title: str, level: str | None) -> str:
    t = f"{title} {level or ''}".lower()
    if re.search(r"\b(intern|internship|working student|co-?op|apprentice)\b", t): return "intern"
    if re.search(r"\b(director|head of|vp|vice president|chief)\b", t): return "director"
    if re.search(r"\b(lead|principal|staff|architect|manager)\b", t): return "lead"
    if re.search(r"\b(senior|sr\.?)\b", t): return "senior"
    if re.search(r"\b(junior|jr\.?|graduate|entry[- ]level|associate)\b", t): return "junior"
    if re.search(r"\b(mid|intermediate)\b", t): return "mid"
    return "unknown"


def work_mode(row) -> str:
    text = f"{clean(row.get('location')) or ''} {clean(row.get('work_from_home_type')) or ''}".lower()
    if "hybrid" in text: return "hybrid"
    if clean(row.get("is_remote")) is True or re.search(r"\bremote\b", text): return "remote"
    return "unknown"


def job_type(raw) -> str:
    t = str(clean(raw) or "").lower()
    return {"fulltime": "fulltime", "parttime": "parttime", "contract": "contract", "internship": "internship", "temporary": "temporary"}.get(t, "unknown")


def https_only(url) -> str:
    u = str(clean(url) or "")
    return u if u.startswith(("https://", "http://")) else ""


def place(raw, area: str) -> str:
    """Indeed often says only "TN, India" for a Chennai result. The search area is where it was
    found, so keep it in the text: that is what lets the site's city filter match it."""
    loc = str(raw or "").strip()
    if area and area.lower() not in loc.lower():
        return f"{area}, {loc}" if loc else area
    return loc


def to_job(row, area: str = "") -> dict | None:
    url = https_only(row.get("job_url_direct")) or https_only(row.get("job_url"))
    title, company = clean(row.get("title")), clean(row.get("company"))
    if not (url and title and company):
        return None
    site = str(clean(row.get("site")) or "indeed")
    interval = str(clean(row.get("interval")) or "")
    lo, hi = clean(row.get("min_amount")), clean(row.get("max_amount"))
    factor = ANNUAL.get(interval, 1)
    posted = clean(row.get("date_posted"))
    job = {
        "id": f"{site}:{clean(row.get('id')) or hashlib.sha1(url.encode()).hexdigest()[:12]}",
        "source": site,
        "origin": site.replace("_", " ").title(),
        "title": str(title),
        "company": str(company),
        "location": place(clean(row.get("location")), area),
        "workMode": work_mode(row),
        "jobType": job_type(row.get("job_type")),
        "seniority": seniority(str(title), clean(row.get("job_level"))),
        "postedAt": f"{posted}T00:00:00Z" if posted else None,
        "url": url,
        # Keep descriptions bounded: the snapshot ships to every visitor.
        "description": str(clean(row.get("description")) or "")[:6000],
        "tags": [s.strip().lower() for s in str(clean(row.get("skills")) or "").split(",") if s.strip()][:12],
    }
    if lo is not None or hi is not None:
        job["salaryMin"] = lo * factor if lo is not None else None
        job["salaryMax"] = hi * factor if hi is not None else None
        job["currency"] = clean(row.get("currency")) or ("INR" if str(clean(row.get("site")) or "") == "naukri" else "USD")
        job["salaryInterval"] = INTERVAL.get(interval, "year")
    return {k: v for k, v in job.items() if v is not None}


def plan(cfg: dict, only: set[str] | None, quick: bool) -> list[dict]:
    sites = [x for x in cfg.get("sites", ["indeed", "linkedin", "glassdoor"]) if not only or x in only]
    terms = cfg.get("terms", [])[: 2 if quick else None]
    places = cfg.get("locations", [])[: 2 if quick else None]
    jobs = []
    for loc in places:
        for term in terms:
            jobs.append({"term": term, "area": loc["location"], "location": loc["location"], "linkedin": loc.get("linkedin", loc["location"]),
                         "country": loc.get("country", "india"), "remote": None, "sites": sites})
    for r in [] if quick else cfg.get("remote", []):
        jobs.append({"term": r["term"], "area": "", "location": r["location"], "linkedin": r["location"],
                     "country": r.get("country", "india"), "remote": True, "sites": sites})
    # Legacy shape: a flat list of searches.
    for r in cfg.get("searches", []):
        jobs.append({"term": r["term"], "area": "", "location": r.get("location"), "linkedin": r.get("location"),
                     "country": r.get("country", "usa"), "remote": r.get("remote") or None, "sites": sites})
    return jobs


def main(argv: list[str]) -> int:
    from jobspy import scrape_jobs  # imported late so --help style failures stay readable

    only = None
    for a in argv:
        if a.startswith("--only="):
            only = set(a.split("=", 1)[1].split(","))
    quick = "--quick" in argv
    # Optional: comma-separated proxies (user:pass@host:port). LinkedIn in particular blocks cloud IPs.
    proxies = [x.strip() for x in os.environ.get("SCRAPER_PROXIES", "").split(",") if x.strip()] or None

    # Show progress as it happens, even when output is redirected to a file.
    try:
        sys.stdout.reconfigure(line_buffering=True, encoding="utf-8")
    except Exception:
        pass

    cfg = json.loads(CONFIG.read_text(encoding="utf-8"))
    seen: dict[str, dict] = {}
    searched: list[str] = []
    blocked: dict[str, int] = {}
    streak: dict[str, int] = {}  # consecutive empty results per site
    GIVE_UP_AFTER = 4  # a site that answers nothing four times running is blocking us: stop asking
    for s in plan(cfg, only, quick):
        for site in s["sites"]:
            if streak.get(site, 0) >= GIVE_UP_AFTER:
                continue
            label = f'{s["term"]} · {s["area"] or s["location"]} · {site}'
            try:
                df = scrape_jobs(
                    site_name=[site],
                    search_term=s["term"],
                    location=s["linkedin"] if site == "linkedin" else s["location"],
                    results_wanted=cfg.get("results_per_search", 25),
                    hours_old=cfg.get("hours_old", 24 * 14),
                    country_indeed=s["country"],
                    is_remote=s["remote"],
                    description_format="plain",
                    proxies=proxies,
                    verbose=0,
                )
            except Exception as e:  # one blocked board must not sink the run
                print(f"skip  {label}: {e}", file=sys.stderr)
                blocked[site] = blocked.get(site, 0) + 1
                streak[site] = streak.get(site, 0) + 1
                continue
            finally:
                time.sleep(float(cfg.get("pause_seconds", 1.5)))
            kept = 0
            for _, row in df.iterrows():
                job = to_job(row, s["area"])
                if job and job["id"] not in seen:
                    seen[job["id"]] = job
                    kept += 1
            if len(df) == 0:
                blocked[site] = blocked.get(site, 0) + 1
                streak[site] = streak.get(site, 0) + 1
                if streak[site] == GIVE_UP_AFTER:
                    print(f"stop  {site}: {GIVE_UP_AFTER} empty answers in a row, skipping it for the rest of this run", file=sys.stderr)
            else:
                streak[site] = 0
            print(f"ok    {label}: {len(df)} found, {kept} new")
            searched.append(label)

    for site, n in blocked.items():
        print(f"note  {site}: {n} searches returned nothing (blocked or no results)", file=sys.stderr)
    jobs = list(seen.values())
    if not jobs:
        # Keep yesterday's snapshot rather than publishing an empty one over it.
        print("no jobs scraped; leaving the existing snapshot untouched", file=sys.stderr)
        return 0
    by_site: dict[str, int] = {}
    for j in jobs:
        by_site[j["source"]] = by_site.get(j["source"], 0) + 1
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(
        json.dumps({"generatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"), "searches": searched, "bySite": by_site, "jobs": jobs},
                   ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    print(f"wrote {len(jobs)} jobs to {OUT.relative_to(ROOT)}  {by_site}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
