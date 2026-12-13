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
from datetime import datetime, timedelta, timezone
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
    terms = cfg.get("terms", [])[: 2 if quick else None]
    places = cfg.get("locations", [])[: 2 if quick else None]
    jobs = []
    for loc in places:
        for term in terms:
            jobs.append({"term": term, "area": loc["location"], "location": loc["location"], "linkedin": loc.get("linkedin", loc["location"]),
                         "country": loc.get("country", "india"), "remote": None})
    for r in [] if quick else cfg.get("remote", []):
        jobs.append({"term": r["term"], "area": "", "location": r["location"], "linkedin": r["location"],
                     "country": r.get("country", "india"), "remote": True})
    return jobs


# What a site says when it is rate limiting us rather than having nothing to show.
BLOCKED = re.compile(r"\b(429|503|406|403|blocked|recaptcha|captcha|rate)\b", re.I)


def fetch(scrape_jobs, site: str, s: dict, cfg: dict, proxies):
    """One search on one site. A block (HTTP 429/503) is retried after a pause that grows each time,
    because these sites recover within a minute or two; only repeated blocks count as a failure."""
    waits = cfg.get("retry_waits", {}).get(site, [45, 120])
    for attempt in range(len(waits) + 1):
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
        except Exception as e:
            return None, f"error: {e}"
        err = (getattr(df, "attrs", {}).get("errors") or {}).get(site)
        if len(df) > 0 or not (err and BLOCKED.search(str(err))):
            return df, err  # results, or a genuine "nothing matches"
        if attempt < len(waits):
            print(f"wait  {site}: {str(err)[:60]}; retrying in {waits[attempt]}s", flush=True)
            time.sleep(waits[attempt])
    return df, err


def run_site(scrape_jobs, site: str, searches: list[dict], cfg: dict, proxies) -> dict:
    """Walk every search for one site, politely. Sites run in parallel with each other, never with themselves."""
    pause = float(cfg.get("pause_seconds", {}).get(site, 1.5))
    give_up = int(cfg.get("give_up_after", 4))
    found: dict[str, dict] = {}
    done: list[str] = []
    streak = failed = 0
    for s in searches:
        label = f'{s["term"]} · {s["area"] or s["location"]} · {site}'
        df, err = fetch(scrape_jobs, site, s, cfg, proxies)
        time.sleep(pause)
        if df is None or len(df) == 0:
            failed += 1
            streak += 1
            print(f"empty {label}: {str(err or 'no results')[:80]}", flush=True)
            if streak >= give_up:
                print(f"stop  {site}: {give_up} empty answers in a row, skipping the rest of its searches", flush=True)
                break
            continue
        streak = 0
        kept = 0
        for _, row in df.iterrows():
            job = to_job(row, s["area"])
            if job and job["id"] not in found:
                found[job["id"]] = job
                kept += 1
        print(f"ok    {label}: {len(df)} found, {kept} new", flush=True)
        done.append(label)
    return {"jobs": found, "searched": done, "failed": failed, "total": len(searches)}


def load_previous() -> dict[str, dict]:
    """The last snapshot's jobs by id. Entries from before `seenAt` existed count as seen when it was written."""
    try:
        old = json.loads(OUT.read_text(encoding="utf-8"))
        written = str(old.get("generatedAt", ""))[:10]
        out = {}
        for j in old.get("jobs", []):
            if isinstance(j, dict) and j.get("id"):
                j.setdefault("seenAt", written)
                out[j["id"]] = j
        return out
    except Exception:
        return {}


def load_previous_status() -> dict[str, dict]:
    """Per-site results from the last run, so a run of one site (--only=linkedin) does not erase the others."""
    try:
        st = json.loads(OUT.read_text(encoding="utf-8")).get("status", {})
        return {k: v for k, v in st.items() if isinstance(v, dict)}
    except Exception:
        return {}


def main(argv: list[str]) -> int:
    from concurrent.futures import ThreadPoolExecutor
    from jobspy import scrape_jobs  # imported late so --help style failures stay readable

    only = None
    for a in argv:
        if a.startswith("--only="):
            only = set(a.split("=", 1)[1].split(","))
    quick = "--quick" in argv
    # Optional: comma-separated proxies (user:pass@host:port). LinkedIn in particular blocks cloud IPs.
    proxies = [x.strip() for x in os.environ.get("SCRAPER_PROXIES", "").split(",") if x.strip()] or None

    cfg = json.loads(CONFIG.read_text(encoding="utf-8"))
    sites = [x for x in cfg.get("sites", ["indeed", "linkedin", "glassdoor", "naukri"]) if not only or x in only]
    searches = plan(cfg, only, quick)
    now = datetime.now(timezone.utc)

    with ThreadPoolExecutor(max_workers=max(1, len(sites))) as pool:
        futures = {site: pool.submit(run_site, scrape_jobs, site, searches, cfg, proxies) for site in sites}
        results = {site: f.result() for site, f in futures.items()}

    fresh: dict[str, dict] = {}
    for r in results.values():
        fresh.update(r["jobs"])
    stamp = now.strftime("%Y-%m-%d")
    for j in fresh.values():
        j["seenAt"] = stamp

    # Merge into the last snapshot instead of replacing it. A site that was blocked today keeps its
    # earlier jobs; a job only leaves once it has not been seen for `keep_days`.
    keep_days = int(cfg.get("keep_days", 14))
    oldest = (now - timedelta(days=keep_days)).strftime("%Y-%m-%d")
    merged: dict[str, dict] = dict(fresh)
    carried = dropped = 0
    for jid, j in load_previous().items():
        if jid in fresh:
            continue
        if str(j.get("seenAt", "")) >= oldest:
            merged[jid] = j
            carried += 1
        else:
            dropped += 1

    if not merged:
        print("nothing scraped and nothing to keep; leaving the snapshot untouched", file=sys.stderr)
        return 0

    by_site: dict[str, int] = {}
    for j in merged.values():
        by_site[j["source"]] = by_site.get(j["source"], 0) + 1
    status = load_previous_status()  # sites not run this time keep their last known result
    status.update({
        site: {"searched": len(r["searched"]), "of": r["total"], "newJobs": len(r["jobs"]),
               "state": "ok" if r["searched"] and r["failed"] <= r["total"] * 0.25 else ("partial" if r["searched"] else "blocked")}
        for site, r in results.items()
    })
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(
        json.dumps({"generatedAt": now.isoformat(timespec="seconds"), "bySite": by_site, "status": status,
                    "searches": [x for r in results.values() for x in r["searched"]], "jobs": list(merged.values())},
                   ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    print(f"wrote {len(merged)} jobs ({len(fresh)} fresh, {carried} kept from before, {dropped} too old) to {OUT.relative_to(ROOT)}")
    for site, st in status.items():
        print(f"  {site:10} {st['state']:8} {st['searched']}/{st['of']} searches, {st['newJobs']} jobs")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
