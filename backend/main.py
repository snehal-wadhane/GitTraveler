"""
Git History Time Traveller — Backend API
FastAPI server that fetches and processes GitHub repository data
"""

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
import httpx
import asyncio
import json
import os
import math
from collections import defaultdict
from datetime import datetime, timezone
from typing import Optional
from dotenv import load_dotenv

load_dotenv()

app = FastAPI(
    title="Git History Time Traveller API",
    description="Production API for analyzing GitHub repository history",
    version="1.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

GITHUB_TOKEN = os.getenv("GITHUB_TOKEN", "")
GITHUB_API = "https://api.github.com"

def github_headers():
    headers = {
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
    }
    if GITHUB_TOKEN:
        headers["Authorization"] = f"Bearer {GITHUB_TOKEN}"
    return headers


# ─── HELPERS ──────────────────────────────────────────────────────────────────

def parse_repo_url(url: str) -> tuple[str, str]:
    """Extract owner and repo from various GitHub URL formats."""
    url = url.strip().rstrip("/")
    url = url.replace("https://github.com/", "").replace("http://github.com/", "")
    url = url.replace("github.com/", "")
    parts = url.split("/")
    if len(parts) < 2:
        raise HTTPException(400, "Invalid GitHub URL. Use: github.com/owner/repo")
    return parts[0], parts[1]


def calculate_complexity_score(additions: int, deletions: int, files_changed: int) -> float:
    """Heuristic complexity score for a commit."""
    churn = additions + deletions
    if churn == 0:
        return 0.0
    return round(min(100, math.log1p(churn) * files_changed * 2), 2)


def detect_commit_type(message: str) -> str:
    """Classify commit by conventional commit prefix or keywords."""
    msg = message.lower()
    if any(msg.startswith(p) for p in ["feat:", "feature:", "add ", "new "]):
        return "feature"
    if any(msg.startswith(p) for p in ["fix:", "bug:", "hotfix:", "patch:"]):
        return "fix"
    if any(msg.startswith(p) for p in ["refactor:", "refact:", "cleanup:", "clean:"]):
        return "refactor"
    if any(msg.startswith(p) for p in ["test:", "spec:", "tests:"]):
        return "test"
    if any(msg.startswith(p) for p in ["docs:", "doc:", "readme:", "documentation:"]):
        return "docs"
    if any(msg.startswith(p) for p in ["chore:", "ci:", "build:", "release:", "version:"]):
        return "chore"
    if any(msg.startswith(p) for p in ["perf:", "optim:", "performance:"]):
        return "perf"
    if any(msg.startswith(p) for p in ["security:", "sec:", "auth:", "vuln:"]):
        return "security"
    return "other"


def get_file_category(filepath: str) -> str:
    """Categorize file by its path/extension."""
    if not filepath:
        return "other"
    ext = filepath.split(".")[-1].lower() if "." in filepath else ""
    path = filepath.lower()

    if any(x in path for x in ["test", "spec", "__tests__", ".test.", ".spec."]):
        return "test"
    if any(x in path for x in ["docs/", "documentation/", ".md", "readme"]):
        return "docs"
    if any(x in path for x in [".github/", "ci/", ".yml", ".yaml", "dockerfile", ".env"]):
        return "config"
    if ext in ["js", "ts", "jsx", "tsx", "py", "go", "rs", "java", "cpp", "c", "cs", "rb", "php"]:
        return "source"
    if ext in ["css", "scss", "sass", "less", "html", "svg"]:
        return "style"
    return "other"


def calculate_bus_factor(file_ownership: dict) -> dict:
    """
    For each file, find what % of changes one person owns.
    Returns risk assessment per file.
    """
    bus_risk = {}
    for filepath, owners in file_ownership.items():
        total = sum(owners.values())
        if total == 0:
            continue
        top_owner, top_count = max(owners.items(), key=lambda x: x[1])
        dominance = top_count / total
        bus_risk[filepath] = {
            "top_owner": top_owner,
            "dominance": round(dominance, 3),
            "risk": "HIGH" if dominance > 0.7 else "MEDIUM" if dominance > 0.5 else "LOW",
            "total_changes": total,
        }
    return bus_risk


def calculate_technical_debt_score(file_stats: dict, max_churn: int) -> float:
    """Score 0-100: higher = more technical debt."""
    if max_churn == 0:
        return 0
    churn_ratio = file_stats["churn"] / max_churn
    commit_frequency = min(1.0, file_stats["commits"] / 50)
    recency_weight = 1.0  # Could weight recent changes higher
    score = (churn_ratio * 0.5 + commit_frequency * 0.5) * 100 * recency_weight
    return round(score, 1)


# ─── API ENDPOINTS ─────────────────────────────────────────────────────────────

@app.get("/")
async def root():
    return {"status": "online", "service": "Git History Time Traveller API", "version": "1.0.0"}


@app.get("/api/repo/meta")
async def get_repo_meta(url: str = Query(..., description="GitHub repo URL")):
    """Fetch basic repository metadata."""
    owner, repo = parse_repo_url(url)
    async with httpx.AsyncClient() as client:
        resp = await client.get(f"{GITHUB_API}/repos/{owner}/{repo}", headers=github_headers())
        if resp.status_code == 404:
            raise HTTPException(404, f"Repository '{owner}/{repo}' not found or is private")
        if resp.status_code == 403:
            raise HTTPException(403, "GitHub API rate limit exceeded. Set GITHUB_TOKEN in .env")
        resp.raise_for_status()
        data = resp.json()
    return {
        "owner": owner,
        "repo": repo,
        "full_name": data["full_name"],
        "description": data.get("description", ""),
        "stars": data["stargazers_count"],
        "forks": data["forks_count"],
        "language": data.get("language", "Unknown"),
        "default_branch": data["default_branch"],
        "created_at": data["created_at"],
        "updated_at": data["updated_at"],
        "open_issues": data["open_issues_count"],
        "size_kb": data["size"],
        "topics": data.get("topics", []),
        "homepage": data.get("homepage", ""),
        "license": data.get("license", {}).get("name", "None") if data.get("license") else "None",
    }


@app.get("/api/repo/commits")
async def get_commits(
    url: str = Query(...),
    per_page: int = Query(100, ge=1, le=100),
    page: int = Query(1, ge=1),
    since: Optional[str] = Query(None, description="ISO date filter e.g. 2023-01-01"),
    author: Optional[str] = Query(None, description="Filter by GitHub username"),
):
    """Fetch paginated commits with stats."""
    owner, repo = parse_repo_url(url)
    params = {"per_page": per_page, "page": page}
    if since:
        params["since"] = since
    if author:
        params["author"] = author

    async with httpx.AsyncClient(timeout=30) as client:
        resp = await client.get(
            f"{GITHUB_API}/repos/{owner}/{repo}/commits",
            headers=github_headers(),
            params=params,
        )
        if resp.status_code == 409:
            return {"commits": [], "has_more": False, "total_fetched": 0}
        resp.raise_for_status()
        raw_commits = resp.json()

    # Fetch stats for each commit in parallel (batched)
    async def fetch_commit_detail(client: httpx.AsyncClient, sha: str):
        r = await client.get(
            f"{GITHUB_API}/repos/{owner}/{repo}/commits/{sha}",
            headers=github_headers(),
        )
        if r.status_code != 200:
            return None
        return r.json()

    commits = []
    async with httpx.AsyncClient(timeout=30) as client:
        # Process in batches of 5 to avoid rate limiting
        for i in range(0, len(raw_commits), 5):
            batch = raw_commits[i:i+5]
            tasks = [fetch_commit_detail(client, c["sha"]) for c in batch]
            details = await asyncio.gather(*tasks, return_exceptions=True)

            for raw, detail in zip(batch, details):
                if isinstance(detail, Exception) or detail is None:
                    continue

                stats = detail.get("stats", {})
                files = detail.get("files", [])
                message = raw["commit"]["message"].split("\n")[0]  # First line only
                author_info = raw["commit"]["author"]
                committer = raw.get("author") or {}

                commit_obj = {
                    "sha": raw["sha"][:7],
                    "sha_full": raw["sha"],
                    "message": message,
                    "type": detect_commit_type(message),
                    "author": {
                        "name": author_info["name"],
                        "email": author_info["email"],
                        "username": committer.get("login", author_info["name"]),
                        "avatar": committer.get("avatar_url", ""),
                    },
                    "date": author_info["date"],
                    "additions": stats.get("additions", 0),
                    "deletions": stats.get("deletions", 0),
                    "total_changes": stats.get("total", 0),
                    "files_changed": len(files),
                    "complexity_score": calculate_complexity_score(
                        stats.get("additions", 0),
                        stats.get("deletions", 0),
                        len(files),
                    ),
                    "files": [
                        {
                            "path": f["filename"],
                            "name": f["filename"].split("/")[-1],
                            "category": get_file_category(f["filename"]),
                            "additions": f.get("additions", 0),
                            "deletions": f.get("deletions", 0),
                            "changes": f.get("changes", 0),
                            "status": f.get("status", "modified"),
                        }
                        for f in files[:20]  # Cap at 20 files per commit
                    ],
                    "url": f"https://github.com/{owner}/{repo}/commit/{raw['sha']}",
                }
                commits.append(commit_obj)

    return {
        "commits": commits,
        "has_more": len(raw_commits) == per_page,
        "page": page,
        "per_page": per_page,
        "total_fetched": len(commits),
    }


@app.get("/api/repo/analysis")
async def get_full_analysis(
    url: str = Query(...),
    max_commits: int = Query(200, ge=10, le=500),
):
    """
    Full repository analysis: file churn, contributor stats,
    technical debt scores, bus factor, velocity trends.
    Fetches up to max_commits commits and aggregates all metrics.
    """
    owner, repo = parse_repo_url(url)

    # 1. Fetch commits list
    all_commits_raw = []
    async with httpx.AsyncClient(timeout=30) as client:
        for page in range(1, 6):  # Max 5 pages × 100 = 500 commits
            params = {"per_page": 100, "page": page}
            resp = await client.get(
                f"{GITHUB_API}/repos/{owner}/{repo}/commits",
                headers=github_headers(),
                params=params,
            )
            if resp.status_code in (409, 204):
                break
            if not resp.is_success:
                break
            data = resp.json()
            if not data:
                break
            all_commits_raw.extend(data)
            if len(all_commits_raw) >= max_commits or len(data) < 100:
                break

    all_commits_raw = all_commits_raw[:max_commits]
    total_commits = len(all_commits_raw)

    # 2. Fetch detailed stats for each commit (batched, rate-limit safe)
    file_churn = defaultdict(lambda: {"additions": 0, "deletions": 0, "commits": 0, "authors": set()})
    contributor_stats = defaultdict(lambda: {
        "name": "", "email": "", "username": "", "avatar": "",
        "commits": 0, "additions": 0, "deletions": 0,
        "files_touched": set(), "commit_types": defaultdict(int),
        "first_commit": None, "last_commit": None,
    })
    file_ownership = defaultdict(lambda: defaultdict(int))
    weekly_velocity = defaultdict(int)
    monthly_additions = defaultdict(int)
    commit_type_dist = defaultdict(int)
    language_churn = defaultdict(int)

    async def fetch_detail(client, sha):
        r = await client.get(
            f"{GITHUB_API}/repos/{owner}/{repo}/commits/{sha}",
            headers=github_headers(),
        )
        return r.json() if r.status_code == 200 else None

    processed_commits = []
    async with httpx.AsyncClient(timeout=60) as client:
        for i in range(0, len(all_commits_raw), 5):
            batch = all_commits_raw[i:i+5]
            tasks = [fetch_detail(client, c["sha"]) for c in batch]
            results = await asyncio.gather(*tasks, return_exceptions=True)

            for raw, detail in zip(batch, results):
                if isinstance(detail, Exception) or not detail:
                    continue
                stats = detail.get("stats", {})
                files = detail.get("files", [])
                author_info = raw["commit"]["author"]
                committer = raw.get("author") or {}
                date_str = author_info["date"]
                date = datetime.fromisoformat(date_str.replace("Z", "+00:00"))
                username = committer.get("login", author_info["name"])
                message = raw["commit"]["message"].split("\n")[0]
                commit_type = detect_commit_type(message)
                additions = stats.get("additions", 0)
                deletions = stats.get("deletions", 0)

                # Per-commit record
                processed_commits.append({
                    "sha": raw["sha"][:7],
                    "sha_full": raw["sha"],
                    "message": message,
                    "type": commit_type,
                    "date": date_str,
                    "author": {
                        "name": author_info["name"],
                        "username": username,
                        "avatar": committer.get("avatar_url", ""),
                    },
                    "additions": additions,
                    "deletions": deletions,
                    "files_changed": len(files),
                    "complexity_score": calculate_complexity_score(additions, deletions, len(files)),
                    "files": [f["filename"] for f in files[:10]],
                })

                # Aggregate contributor
                c = contributor_stats[username]
                c["name"] = author_info["name"]
                c["email"] = author_info["email"]
                c["username"] = username
                c["avatar"] = committer.get("avatar_url", "")
                c["commits"] += 1
                c["additions"] += additions
                c["deletions"] += deletions
                c["commit_types"][commit_type] += 1
                if c["first_commit"] is None or date_str < c["first_commit"]:
                    c["first_commit"] = date_str
                if c["last_commit"] is None or date_str > c["last_commit"]:
                    c["last_commit"] = date_str

                # File churn
                for f in files:
                    fp = f["filename"]
                    fc = file_churn[fp]
                    fc["additions"] += f.get("additions", 0)
                    fc["deletions"] += f.get("deletions", 0)
                    fc["commits"] += 1
                    fc["authors"].add(username)
                    file_ownership[fp][username] += f.get("changes", 0)
                    c["files_touched"].add(fp)
                    lang_churn = get_file_category(fp)
                    language_churn[lang_churn] += f.get("changes", 0)

                # Velocity (weekly buckets)
                week_key = date.strftime("%Y-W%W")
                weekly_velocity[week_key] += 1
                month_key = date.strftime("%Y-%m")
                monthly_additions[month_key] += additions
                commit_type_dist[commit_type] += 1

            await asyncio.sleep(0.1)  # Gentle rate limiting

    # 3. Compute derived metrics
    max_churn = max(
        (v["additions"] + v["deletions"] for v in file_churn.values()), default=1
    )

    # File stats list
    file_stats_list = []
    for filepath, stats in file_churn.items():
        churn = stats["additions"] + stats["deletions"]
        fs = {
            "path": filepath,
            "name": filepath.split("/")[-1],
            "directory": "/".join(filepath.split("/")[:-1]) or "root",
            "category": get_file_category(filepath),
            "churn": churn,
            "additions": stats["additions"],
            "deletions": stats["deletions"],
            "commits": stats["commits"],
            "unique_authors": len(stats["authors"]),
            "authors": list(stats["authors"]),
            "churn_ratio": round(churn / max_churn, 4),
            "debt_score": calculate_technical_debt_score(
                {"churn": churn, "commits": stats["commits"]}, max_churn
            ),
        }
        file_stats_list.append(fs)

    file_stats_list.sort(key=lambda x: x["churn"], reverse=True)

    # Bus factor
    bus_factor = calculate_bus_factor(
        {k: dict(v) for k, v in file_ownership.items()}
    )
    high_risk_files = [
        {"path": k, **v}
        for k, v in bus_factor.items()
        if v["risk"] == "HIGH"
    ]

    # Contributor list
    contributors_list = []
    for username, stats in contributor_stats.items():
        stats["files_touched"] = list(stats["files_touched"])
        stats["commit_types"] = dict(stats["commit_types"])
        # Top files
        owned_files = sorted(
            [(fp, file_ownership[fp].get(username, 0)) for fp in stats["files_touched"]],
            key=lambda x: x[1], reverse=True
        )[:10]
        stats["top_files"] = [{"path": fp, "changes": ch} for fp, ch in owned_files]
        contributors_list.append(stats)

    contributors_list.sort(key=lambda x: x["commits"], reverse=True)

    # Velocity analysis
    sorted_weeks = sorted(weekly_velocity.keys())
    velocities = [weekly_velocity[w] for w in sorted_weeks]
    avg_velocity = sum(velocities) / len(velocities) if velocities else 0
    peak_week = max(weekly_velocity, key=weekly_velocity.get) if weekly_velocity else None
    recent_weeks = sorted_weeks[-8:] if len(sorted_weeks) >= 8 else sorted_weeks
    recent_velocity = sum(weekly_velocity[w] for w in recent_weeks) / len(recent_weeks) if recent_weeks else 0
    velocity_trend = "declining" if recent_velocity < avg_velocity * 0.7 else \
                     "accelerating" if recent_velocity > avg_velocity * 1.3 else "stable"

    # Test coverage signal
    test_files = [f for f in file_churn if get_file_category(f) == "test"]
    source_files = [f for f in file_churn if get_file_category(f) == "source"]
    test_ratio = len(test_files) / max(len(source_files), 1)

    # AI Insights generation
    hotspot_files = [f for f in file_stats_list if f["debt_score"] > 60][:5]
    insights = {
        "summary": f"Repository has {total_commits} commits across {len(contributors_list)} contributors. "
                   f"{len(hotspot_files)} files show high technical debt indicators.",
        "velocity_trend": velocity_trend,
        "avg_weekly_commits": round(avg_velocity, 1),
        "recent_weekly_commits": round(recent_velocity, 1),
        "peak_week": peak_week,
        "test_ratio": round(test_ratio, 3),
        "test_coverage_signal": "LOW" if test_ratio < 0.2 else "MEDIUM" if test_ratio < 0.5 else "GOOD",
        "bus_factor_files": len(high_risk_files),
        "hotspot_files": hotspot_files[:5],
        "recommendations": _generate_recommendations(
            hotspot_files, high_risk_files, test_ratio,
            velocity_trend, contributors_list
        ),
        "commit_type_distribution": dict(commit_type_dist),
        "language_churn": dict(language_churn),
        "high_risk_bus_factor_files": high_risk_files[:10],
    }

    return {
        "meta": {"owner": owner, "repo": repo, "total_commits_analyzed": total_commits},
        "commits": processed_commits,
        "file_stats": file_stats_list[:100],  # Top 100 files by churn
        "contributors": contributors_list,
        "velocity": {
            "weekly": {w: weekly_velocity[w] for w in sorted_weeks},
            "monthly_additions": dict(sorted(monthly_additions.items())),
        },
        "insights": insights,
    }


def _generate_recommendations(hotspots, bus_risk_files, test_ratio, velocity_trend, contributors):
    recs = []
    if hotspots:
        recs.append({
            "priority": "HIGH",
            "category": "Technical Debt",
            "action": f"Refactor {hotspots[0]['path']}",
            "reason": f"Highest churn file with debt score {hotspots[0]['debt_score']}/100. "
                      f"Changed in {hotspots[0]['commits']} commits — likely violates Single Responsibility Principle.",
        })
    if bus_risk_files:
        recs.append({
            "priority": "HIGH",
            "category": "Bus Factor",
            "action": f"Distribute knowledge for {bus_risk_files[0]['path']}",
            "reason": f"{bus_risk_files[0]['top_owner']} owns {round(bus_risk_files[0]['dominance']*100)}% "
                      f"of changes. Schedule pair programming sessions.",
        })
    if test_ratio < 0.2:
        recs.append({
            "priority": "MEDIUM",
            "category": "Test Coverage",
            "action": "Add unit tests for core modules",
            "reason": f"Detected test-to-source ratio of {round(test_ratio*100)}%. "
                      f"Recommend targeting 70%+ coverage.",
        })
    if velocity_trend == "declining":
        recs.append({
            "priority": "MEDIUM",
            "category": "Team Velocity",
            "action": "Investigate velocity decline",
            "reason": "Recent commit velocity is 30%+ below historical average. "
                      "Possible causes: tech debt tax, team changes, or external blockers.",
        })
    if len(contributors) == 1:
        recs.append({
            "priority": "HIGH",
            "category": "Single Contributor Risk",
            "action": "Grow the contributor base",
            "reason": "Only 1 contributor detected. Entire project knowledge is centralized.",
        })
    if not recs:
        recs.append({
            "priority": "LOW",
            "category": "Maintenance",
            "action": "Continue current practices",
            "reason": "No major risk signals detected. Monitor churn trends quarterly.",
        })
    return recs


@app.get("/api/repo/contributors")
async def get_contributors(url: str = Query(...)):
    """Get GitHub contributors list with commit counts."""
    owner, repo = parse_repo_url(url)
    async with httpx.AsyncClient(timeout=15) as client:
        resp = await client.get(
            f"{GITHUB_API}/repos/{owner}/{repo}/contributors",
            headers=github_headers(),
            params={"per_page": 30},
        )
        resp.raise_for_status()
    return {"contributors": resp.json()}


@app.get("/api/health")
async def health():
    token_set = bool(GITHUB_TOKEN)
    return {
        "status": "healthy",
        "github_token_configured": token_set,
        "rate_limit_tier": "authenticated (5000 req/hr)" if token_set else "anonymous (60 req/hr)",
    }
