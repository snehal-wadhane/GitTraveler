# 🔭 Git History Time Traveller

> **Cinematic, interactive git repository visualizer.**  
> Transform boring `git log` into animated timelines, file heatmaps, contributor networks, and AI-powered technical debt insights — all powered by the GitHub API.

---

## ✨ Features

| Feature | Description |
|---|---|
| ⏱ **Cinematic Timeline** | Commits animate onto a canvas chart. Play/pause, scrub, filter by author |
| 🔥 **File Heatmap** | Every file ranked by churn. Hotspot detection with debt scoring 0–100 |
| 👥 **Contributor Graph** | Per-engineer breakdown: commits, lines, file ownership, commit type distribution |
| 🕸 **Network Graph** | D3 force-directed graph — contributors linked to files they own |
| 💡 **AI Insights** | Technical debt hotspots, bus factor risk, velocity trends, actionable recommendations |
| 📄 **Commit Detail Panel** | Click any commit/file/contributor for deep-dive sidebar |

---

## 🚀 Quick Start

### Prerequisites
- Python 3.11+
- Node.js 18+
- A GitHub Personal Access Token (strongly recommended)

### 1. Clone & Setup

```bash
git clone <this-repo>
cd gittravel
```

### 2. Backend Setup

```bash
cd backend

# Create virtual environment
python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate

# Install dependencies
pip install -r requirements.txt

# Configure GitHub token
cp .env.example .env
# Edit .env and add your GITHUB_TOKEN
# Get one at: https://github.com/settings/tokens → Generate new token (classic)
# Required scopes: public_repo

# Start backend
uvicorn main:app --reload --port 8000
# API docs available at: http://localhost:8000/docs
```

### 3. Frontend Setup

```bash
cd frontend

# Install dependencies
npm install

# Start frontend
npm run dev
# Open: http://localhost:5173
```

### 4. Analyze a Repository

1. Open `http://localhost:5173`
2. Enter any public GitHub repo URL, e.g. `facebook/react`
3. Press **Analyze →**
4. Wait ~15–30 seconds while up to 200 commits are fetched and analyzed
5. Explore all 5 visualization tabs

---

## 🏗 Architecture

```
┌─────────────────────────────────────────────────────┐
│  Browser (React + D3 + Canvas)                      │
│  localhost:5173                                     │
└─────────────────────┬───────────────────────────────┘
                      │ HTTP (Vite proxy)
┌─────────────────────▼───────────────────────────────┐
│  FastAPI Backend                                    │
│  localhost:8000                                     │
│                                                     │
│  /api/repo/meta       → repo metadata               │
│  /api/repo/commits    → paginated commit details    │
│  /api/repo/analysis   → full analysis + insights    │
│  /api/repo/contributors → contributor list          │
└─────────────────────┬───────────────────────────────┘
                      │ HTTPS
┌─────────────────────▼───────────────────────────────┐
│  GitHub REST API v3                                 │
│  api.github.com                                     │
│                                                     │
│  /repos/{owner}/{repo}         → repo metadata      │
│  /repos/{owner}/{repo}/commits → commit list        │
│  /repos/{owner}/{repo}/commits/{sha} → file stats   │
└─────────────────────────────────────────────────────┘
```

---

## 📡 API Reference

### `GET /api/repo/meta?url={github_url}`
Returns repository metadata (stars, language, license, etc.)

### `GET /api/repo/analysis?url={github_url}&max_commits=200`
Full analysis endpoint. Returns:
- `commits[]` — processed commit list with types, complexity scores
- `file_stats[]` — per-file churn, debt scores, ownership
- `contributors[]` — per-contributor stats, top files, commit type breakdown
- `velocity{}` — weekly/monthly commit velocity
- `insights{}` — AI recommendations, bus factor risk, hotspot files

### `GET /api/repo/commits?url={github_url}&page=1&per_page=100`
Paginated commits with file-level stats.

---

## ⚙️ Configuration

### GitHub Token (Required for large repos)

Without a token: 60 API requests/hour (enough for ~5 small repos)  
With a token: 5,000 requests/hour (enough for ~100 large repos)

```bash
# backend/.env
GITHUB_TOKEN=ghp_your_token_here
```

Get a token: https://github.com/settings/tokens  
Required scopes: `public_repo`

---

## 📊 Metrics Explained

### Churn Ratio
```
churn = file_additions + file_deletions (across all commits)
churn_ratio = file_churn / max_churn_in_repo
```
Higher churn = more frequently modified = potential maintenance burden.

### Debt Score (0–100)
```
debt_score = (churn_ratio × 0.5 + commit_frequency_ratio × 0.5) × 100
```
Files with debt_score > 70 are flagged as technical debt hotspots.

### Bus Factor
```
dominance = top_contributor_changes / total_file_changes
HIGH risk: dominance > 0.70
MEDIUM risk: dominance > 0.50
```

### Commit Types (auto-detected)
| Type | Detected by |
|---|---|
| `feature` | feat:, add , new  |
| `fix` | fix:, bug:, hotfix: |
| `refactor` | refactor:, cleanup: |
| `test` | test:, spec: |
| `docs` | docs:, readme: |
| `chore` | chore:, ci:, build: |
| `perf` | perf:, optim: |
| `security` | security:, vuln: |

---

## 🚀 Production Deployment

### Backend (Docker)

```dockerfile
FROM python:3.11-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install -r requirements.txt
COPY main.py .
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
```

```bash
docker build -t gittravel-api .
docker run -e GITHUB_TOKEN=your_token -p 8000:8000 gittravel-api
```

### Frontend (Static)

```bash
cd frontend
npm run build
# Serve dist/ with any static host (Vercel, Netlify, Nginx)
```

Set `VITE_API_URL` to your deployed backend URL before building.

---

## 🗺️ Roadmap

- [ ] Export timeline as GIF/MP4 (canvas recording)
- [ ] GitHub App OAuth (analyze private repos)
- [ ] Commit diff viewer with syntax highlighting
- [ ] CSV/JSON export of all metrics
- [ ] WebSocket streaming for real-time repo updates
- [ ] GitLab & Bitbucket support

---

## 🛠 Tech Stack

| Layer | Technology |
|---|---|
| Frontend framework | React 18 |
| Visualization (canvas) | HTML5 Canvas API |
| Visualization (network) | D3.js v7 |
| Build tool | Vite |
| Backend framework | FastAPI |
| HTTP client | httpx (async) |
| Data source | GitHub REST API v3 |

---

## SDG Alignment

**Primary: SDG 9 — Industry, Innovation & Infrastructure**  
Making software development infrastructure more transparent and efficient.

**Secondary: SDG 4 — Quality Education**  
Helping developers learn from project history, accelerating onboarding.

**Secondary: SDG 8 — Decent Work & Economic Growth**  
Reducing wasted developer time on invisible technical debt.
