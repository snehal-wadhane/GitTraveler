import { useState, useEffect, useRef, useCallback } from "react";
import * as d3 from "d3";

// ─── API CLIENT ───────────────────────────────────────────────────────────────
const API = import.meta.env.VITE_API_URL || "http://localhost:8000";

async function apiFetch(path) {
  const res = await fetch(`${API}${path}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail || "API Error");
  }
  return res.json();
}

// ─── COLOR SYSTEM ─────────────────────────────────────────────────────────────
const COMMIT_TYPE_COLORS = {
  feature: "#00F5D4", fix: "#FF6B6B", refactor: "#C3A6FF",
  test: "#FFD166", docs: "#4ECDC4", chore: "#A8A8B3",
  perf: "#F8C8A0", security: "#FF4444", other: "#64748B",
};
const CONTRIBUTOR_PALETTE = [
  "#00F5D4","#FF6B6B","#C3A6FF","#FFD166","#4ECDC4",
  "#F8C8A0","#A8E6CF","#FF8B94","#B5EAD7","#FFDAC1",
];
function churnColor(ratio) {
  if (ratio > 0.75) return "#FF4444";
  if (ratio > 0.5)  return "#FF8C00";
  if (ratio > 0.25) return "#FFD700";
  return "#4ECDC4";
}
function debtColor(score) {
  if (score > 70) return "#FF4444";
  if (score > 45) return "#FF8C00";
  if (score > 20) return "#FFD700";
  return "#4ECDC4";
}

// ─── STYLES ───────────────────────────────────────────────────────────────────
const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Space+Mono:ital,wght@0,400;0,700;1,400&family=Syne:wght@400;600;700;800&display=swap');

*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
:root{
  --bg:#07090F;--s1:#0D1117;--s2:#161B22;--s3:#1C2333;
  --border:#21262D;--border2:#30363D;
  --text:#E6EDF3;--muted:#8B949E;--dim:#484F58;
  --accent:#00F5D4;--accent2:#FF6B6B;--accent3:#C3A6FF;--accent4:#FFD166;
  --mono:'Space Mono',monospace;--display:'Syne',sans-serif;
  --radius:8px;
}
html,body,#root{height:100%;overflow:hidden}
body{background:var(--bg);color:var(--text);font-family:var(--mono);font-size:13px;-webkit-font-smoothing:antialiased}

/* SCROLLBARS */
::-webkit-scrollbar{width:4px;height:4px}
::-webkit-scrollbar-track{background:transparent}
::-webkit-scrollbar-thumb{background:var(--border2);border-radius:4px}

/* LAYOUT */
.app{display:flex;flex-direction:column;height:100vh;overflow:hidden}
.topbar{display:flex;align-items:center;gap:16px;padding:10px 20px;background:var(--s1);border-bottom:1px solid var(--border);flex-shrink:0;z-index:200}
.logo{font-family:var(--display);font-weight:800;font-size:17px;color:var(--accent);letter-spacing:-0.5px;white-space:nowrap}
.logo em{color:var(--accent2);font-style:normal}
.body{display:flex;flex:1;overflow:hidden}
.sidebar{width:280px;flex-shrink:0;display:flex;flex-direction:column;border-right:1px solid var(--border);background:var(--s1)}
.main{flex:1;display:flex;flex-direction:column;overflow:hidden}
.panel-right{width:300px;flex-shrink:0;border-left:1px solid var(--border);background:var(--s1);overflow-y:auto}

/* REPO INPUT */
.repo-input-bar{display:flex;gap:8px;flex:1;max-width:600px}
.repo-input{flex:1;background:var(--s2);border:1px solid var(--border2);color:var(--text);padding:7px 12px;border-radius:var(--radius);font-family:var(--mono);font-size:12px;outline:none;transition:border .2s}
.repo-input:focus{border-color:var(--accent)}
.repo-input::placeholder{color:var(--dim)}
.btn{padding:7px 16px;border-radius:var(--radius);border:none;cursor:pointer;font-family:var(--mono);font-size:12px;font-weight:700;transition:all .15s;white-space:nowrap;display:inline-flex;align-items:center;gap:6px}
.btn-primary{background:var(--accent);color:#000}
.btn-primary:hover{background:#00DEC0}
.btn-primary:disabled{opacity:.5;cursor:not-allowed}
.btn-ghost{background:var(--s2);border:1px solid var(--border2);color:var(--muted)}
.btn-ghost:hover{border-color:var(--accent);color:var(--accent)}
.btn-ghost.active{border-color:var(--accent);color:var(--accent);background:rgba(0,245,212,.08)}

/* TABS */
.tabs{display:flex;border-bottom:1px solid var(--border);background:var(--s2);flex-shrink:0}
.tab{padding:10px 18px;cursor:pointer;font-size:11px;color:var(--muted);border-bottom:2px solid transparent;transition:all .2s;background:none;border-top:none;border-left:none;border-right:none;font-family:var(--mono);letter-spacing:.3px}
.tab:hover{color:var(--text)}
.tab.on{color:var(--accent);border-bottom-color:var(--accent)}

/* CONTROLS */
.controls{display:flex;align-items:center;gap:10px;padding:10px 16px;background:var(--s2);border-bottom:1px solid var(--border);flex-shrink:0;flex-wrap:wrap}
.speed-sel{background:var(--s3);border:1px solid var(--border2);color:var(--text);padding:5px 8px;border-radius:6px;font-family:var(--mono);font-size:11px;cursor:pointer}
.progress-wrap{flex:1;display:flex;align-items:center;gap:8px;min-width:120px}
.progress-track{flex:1;height:3px;background:var(--border2);border-radius:3px;cursor:pointer;position:relative}
.progress-fill{height:100%;background:linear-gradient(90deg,var(--accent),var(--accent3));border-radius:3px;pointer-events:none}
.progress-lbl{font-size:10px;color:var(--muted);min-width:70px}
.filter-sel{background:var(--s3);border:1px solid var(--border2);color:var(--text);padding:5px 8px;border-radius:6px;font-family:var(--mono);font-size:11px;cursor:pointer;max-width:160px}

/* SIDEBAR ITEMS */
.sb-header{padding:12px 14px;font-size:9px;letter-spacing:2px;color:var(--dim);text-transform:uppercase;border-bottom:1px solid var(--border)}
.commit-list{flex:1;overflow-y:auto}
.commit-item{padding:9px 14px;cursor:pointer;border-left:2px solid transparent;transition:all .15s}
.commit-item:hover{background:var(--s2)}
.commit-item.active{background:var(--s2);border-left-color:var(--accent)}
.ci-sha{font-size:10px;color:var(--accent);margin-bottom:2px;display:flex;align-items:center;gap:6px}
.ci-dot{width:6px;height:6px;border-radius:50%;flex-shrink:0}
.ci-type-badge{font-size:9px;padding:1px 5px;border-radius:3px;text-transform:uppercase;letter-spacing:.5px}
.ci-msg{font-size:11px;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-bottom:2px}
.ci-meta{font-size:10px;color:var(--muted);display:flex;gap:8px}

/* STAT PILLS */
.stat-pills{display:flex;gap:8px;flex-wrap:wrap;padding:10px 14px;border-bottom:1px solid var(--border)}
.pill{background:var(--s2);border:1px solid var(--border2);padding:4px 10px;border-radius:20px;font-size:10px;color:var(--muted)}
.pill strong{color:var(--accent);margin-right:3px}

/* CANVAS AREA */
.canvas-wrap{flex:1;position:relative;overflow:hidden;background:radial-gradient(ellipse at 15% 40%,rgba(0,245,212,.04) 0%,transparent 60%)}
canvas{width:100%;height:100%;display:block}
.canvas-empty{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;color:var(--muted);pointer-events:none}
.canvas-empty-icon{font-size:48px;opacity:.3}
.canvas-empty-text{font-family:var(--display);font-size:14px}

/* LEGEND */
.legend{display:flex;gap:12px;padding:8px 16px;border-top:1px solid var(--border);background:var(--s2);flex-wrap:wrap;flex-shrink:0}
.legend-item{display:flex;align-items:center;gap:4px;font-size:10px;color:var(--muted)}
.legend-dot{width:7px;height:7px;border-radius:50%;flex-shrink:0}

/* HEATMAP */
.heatmap-scroll{flex:1;overflow-y:auto;padding:20px}
.heatmap-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px}
.hm-card{background:var(--s2);border:1px solid var(--border);border-radius:var(--radius);padding:12px;cursor:pointer;transition:all .2s;position:relative;overflow:hidden}
.hm-card:hover{transform:translateY(-2px)}
.hm-bar{height:3px;border-radius:3px;margin-bottom:10px}
.hm-name{font-size:11px;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-bottom:3px}
.hm-path{font-size:9px;color:var(--muted);margin-bottom:8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hm-stats{display:flex;gap:10px}
.hm-stat{font-size:10px;color:var(--muted)}
.hm-stat strong{font-size:13px;display:block}
.hm-badge{position:absolute;top:10px;right:10px;font-size:9px;padding:2px 6px;border-radius:10px}
.badge-hot{background:rgba(255,68,68,.15);border:1px solid rgba(255,68,68,.4);color:#FF4444}
.badge-warm{background:rgba(255,140,0,.15);border:1px solid rgba(255,140,0,.4);color:#FF8C00}
.badge-stable{background:rgba(78,205,196,.15);border:1px solid rgba(78,205,196,.4);color:#4ECDC4}
.hm-cat-tag{display:inline-block;font-size:9px;padding:1px 5px;border-radius:3px;margin-top:4px;text-transform:uppercase;letter-spacing:.5px}

/* CONTRIBUTOR GRAPH */
.contrib-scroll{flex:1;overflow-y:auto;padding:20px;display:grid;grid-template-columns:1fr 1fr;gap:14px;align-content:start}
.contrib-card{background:var(--s2);border:1px solid var(--border);border-radius:var(--radius);padding:16px}
.contrib-head{display:flex;align-items:center;gap:10px;margin-bottom:14px}
.avatar{width:38px;height:38px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:700;color:#000;font-family:var(--display);flex-shrink:0;background:var(--accent)}
.avatar img{width:100%;height:100%;border-radius:50%;object-fit:cover}
.contrib-name{font-family:var(--display);font-size:13px;font-weight:600}
.contrib-meta{font-size:10px;color:var(--muted);margin-top:2px}
.bar-row{display:flex;align-items:center;gap:6px;margin-bottom:5px}
.bar-label{font-size:10px;color:var(--muted);width:90px;flex-shrink:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bar-track{flex:1;height:5px;background:var(--border2);border-radius:3px;overflow:hidden}
.bar-fill{height:100%;border-radius:3px;transition:width .6s ease}
.bar-val{font-size:10px;color:var(--muted);width:28px;text-align:right}
.type-chips{display:flex;flex-wrap:wrap;gap:4px;margin-top:10px}
.type-chip{font-size:9px;padding:2px 6px;border-radius:3px;background:var(--s3)}

/* D3 NETWORK */
.network-wrap{flex:1;overflow:hidden;position:relative}
.network-wrap svg{width:100%;height:100%}
.node-label{font-family:var(--mono);font-size:10px;fill:var(--muted);pointer-events:none}
.link{stroke:var(--border2);stroke-opacity:.6}

/* INSIGHTS */
.insights-scroll{flex:1;overflow-y:auto;padding:20px;display:grid;grid-template-columns:1fr 1fr;gap:14px;align-content:start}
.ins-card{background:var(--s2);border:1px solid var(--border);border-radius:var(--radius);padding:18px;transition:border-color .2s}
.ins-card:hover{border-color:var(--accent)}
.ins-card.full{grid-column:span 2}
.ins-icon{font-size:22px;margin-bottom:8px}
.ins-title{font-family:var(--display);font-size:13px;font-weight:600;color:var(--accent);margin-bottom:8px}
.ins-body{font-size:11px;color:var(--muted);line-height:1.8}
.ins-body strong{color:var(--text)}
.risk-tag{display:inline-block;padding:2px 8px;border-radius:10px;font-size:9px;margin:2px}
.risk-H{background:rgba(255,68,68,.15);border:1px solid rgba(255,68,68,.5);color:#FF4444}
.risk-M{background:rgba(255,140,0,.15);border:1px solid rgba(255,140,0,.5);color:#FF8C00}
.risk-L{background:rgba(78,205,196,.15);border:1px solid rgba(78,205,196,.5);color:#4ECDC4}
.rec-item{padding:10px;background:var(--s3);border-radius:6px;margin-bottom:6px;border-left:3px solid}

/* DETAIL PANEL */
.dp-title{font-family:var(--display);font-size:12px;font-weight:600;color:var(--accent);padding:12px 14px;border-bottom:1px solid var(--border)}
.dp-section{padding:12px 14px;border-bottom:1px solid var(--border)}
.dp-label{font-size:9px;letter-spacing:1.5px;color:var(--dim);text-transform:uppercase;margin-bottom:4px}
.dp-val{font-size:11px;color:var(--text)}
.dp-mono{font-family:var(--mono);font-size:11px;color:var(--accent)}
.file-item{padding:5px 0;border-bottom:1px solid var(--border)}
.file-item:last-child{border:none}
.fi-name{font-size:11px;color:var(--text)}
.fi-path{font-size:9px;color:var(--muted)}
.fi-stats{font-size:10px;margin-top:2px}
.add{color:#4ECDC4}.del{color:#FF6B6B}

/* LOADING / ERROR */
.loading-overlay{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;background:rgba(7,9,15,.85);z-index:100;backdrop-filter:blur(4px)}
.spinner{width:40px;height:40px;border:2px solid var(--border2);border-top-color:var(--accent);border-radius:50%;animation:spin .7s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}
.loading-text{font-family:var(--display);font-size:13px;color:var(--muted)}
.error-box{background:rgba(255,68,68,.1);border:1px solid rgba(255,68,68,.4);color:#FF6B6B;padding:10px 14px;border-radius:var(--radius);font-size:11px;max-width:400px;text-align:center}

/* REPO QUICK SUGGESTIONS */
.suggestions{display:flex;gap:6px;flex-wrap:wrap}
.sug-btn{font-size:10px;padding:3px 8px;border-radius:4px;background:var(--s3);border:1px solid var(--border2);color:var(--muted);cursor:pointer;transition:all .15s;font-family:var(--mono)}
.sug-btn:hover{border-color:var(--accent);color:var(--accent)}

/* VELOCITY CHART */
.velocity-chart{width:100%;height:120px}

/* ANIMATIONS */
@keyframes fadeUp{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}
.fade-up{animation:fadeUp .3s ease both}
@keyframes pulse{0%,100%{opacity:1}50%{opacity:.4}}
.pulse{animation:pulse 1.5s infinite}

/* MISC */
.section-header{font-family:var(--display);font-size:15px;font-weight:700;margin-bottom:6px}
.section-sub{font-size:11px;color:var(--muted);margin-bottom:16px}
.divider{height:1px;background:var(--border);margin:0 14px}
.tag{font-size:9px;padding:2px 6px;border-radius:3px;background:var(--s3);color:var(--muted);border:1px solid var(--border2)}
`;

// ─── HOOKS ────────────────────────────────────────────────────────────────────
function useContributorColors(contributors) {
  const map = {};
  contributors.forEach((c, i) => {
    map[c.username] = CONTRIBUTOR_PALETTE[i % CONTRIBUTOR_PALETTE.length];
  });
  return map;
}

// ─── SUB-COMPONENTS ───────────────────────────────────────────────────────────

function Avatar({ contributor, size = 38, colorMap }) {
  const color = colorMap?.[contributor?.username] || CONTRIBUTOR_PALETTE[0];
  const initials = (contributor?.name || contributor?.username || "?")
    .split(" ").map(w => w[0]).join("").toUpperCase().slice(0, 2);
  return (
    <div className="avatar" style={{ width: size, height: size, background: color, flexShrink: 0 }}>
      {contributor?.avatar
        ? <img src={contributor.avatar} alt={contributor.name} onError={e => { e.target.style.display = "none"; }} />
        : <span style={{ fontSize: size * 0.34 }}>{initials}</span>
      }
    </div>
  );
}

function CommitTypeBadge({ type }) {
  return (
    <span className="ci-type-badge" style={{
      background: `${COMMIT_TYPE_COLORS[type] || "#64748B"}22`,
      color: COMMIT_TYPE_COLORS[type] || "#64748B",
      border: `1px solid ${COMMIT_TYPE_COLORS[type] || "#64748B"}44`,
    }}>{type}</span>
  );
}

// ─── TIMELINE CANVAS ─────────────────────────────────────────────────────────
function TimelineCanvas({ commits, currentIdx, selectedCommit, onSelectCommit, colorMap }) {
  const canvasRef = useRef(null);
  const tooltipRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const parent = canvas.parentElement;
    const dpr = window.devicePixelRatio || 1;
    const W = parent.clientWidth;
    const H = parent.clientHeight;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    canvas.style.width = W + "px";
    canvas.style.height = H + "px";
    const ctx = canvas.getContext("2d");
    ctx.scale(dpr, dpr);

    const PAD = { top: 40, right: 40, bottom: 50, left: 60 };
    const cW = W - PAD.left - PAD.right;
    const cH = H - PAD.top - PAD.bottom;

    ctx.clearRect(0, 0, W, H);

    // Background grid
    ctx.strokeStyle = "rgba(33,38,45,0.8)";
    ctx.lineWidth = 1;
    for (let x = PAD.left; x <= W - PAD.right; x += cW / 8) {
      ctx.beginPath(); ctx.moveTo(x, PAD.top); ctx.lineTo(x, H - PAD.bottom); ctx.stroke();
    }
    for (let y = PAD.top; y <= H - PAD.bottom; y += cH / 5) {
      ctx.beginPath(); ctx.moveTo(PAD.left, y); ctx.lineTo(W - PAD.right, y); ctx.stroke();
    }

    if (!commits.length || currentIdx < 0) return;

    const visible = commits.slice(0, currentIdx + 1);
    if (visible.length < 1) return;

    const dates = visible.map(c => new Date(c.date).getTime());
    const minDate = Math.min(...dates);
    const maxDate = Math.max(...dates) || minDate + 86400000;
    const maxAdd = Math.max(...visible.map(c => c.additions), 1);

    const xScale = d => PAD.left + ((d - minDate) / (maxDate - minDate)) * cW;
    const yScale = a => H - PAD.bottom - (a / maxAdd) * cH * 0.85;

    // Draw gradient area
    if (visible.length > 1) {
      ctx.beginPath();
      ctx.moveTo(xScale(dates[0]), H - PAD.bottom);
      visible.forEach((c, i) => ctx.lineTo(xScale(dates[i]), yScale(c.additions)));
      ctx.lineTo(xScale(dates[dates.length - 1]), H - PAD.bottom);
      ctx.closePath();
      const grad = ctx.createLinearGradient(0, PAD.top, 0, H);
      grad.addColorStop(0, "rgba(0,245,212,0.1)");
      grad.addColorStop(1, "rgba(0,245,212,0)");
      ctx.fillStyle = grad;
      ctx.fill();

      // Draw line
      ctx.beginPath();
      visible.forEach((c, i) => {
        const x = xScale(dates[i]), y = yScale(c.additions);
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      });
      ctx.strokeStyle = "rgba(0,245,212,0.35)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Draw dots
    visible.forEach((commit, i) => {
      const x = xScale(dates[i]);
      const y = yScale(commit.additions);
      const isActive = i === visible.length - 1;
      const isSelected = selectedCommit?.sha_full === commit.sha_full;
      const color = colorMap[commit.author?.username] || CONTRIBUTOR_PALETTE[0];
      const r = isActive ? 8 : isSelected ? 6 : 4;

      if (isActive || isSelected) {
        ctx.beginPath();
        ctx.arc(x, y, r + 8, 0, Math.PI * 2);
        const glow = ctx.createRadialGradient(x, y, 0, x, y, r + 8);
        glow.addColorStop(0, `${color}33`);
        glow.addColorStop(1, "transparent");
        ctx.fillStyle = glow;
        ctx.fill();
      }

      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();

      if (isActive) {
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 2;
        ctx.stroke();

        // Current commit label
        ctx.fillStyle = "rgba(0,245,212,0.9)";
        ctx.font = "bold 10px Space Mono";
        ctx.textAlign = x > W - 120 ? "right" : "left";
        ctx.fillText(commit.sha, x > W - 120 ? x - 12 : x + 12, y - 12);
      }
    });

    // X-axis labels
    ctx.fillStyle = "#484F58";
    ctx.font = "10px Space Mono";
    ctx.textAlign = "center";
    const monthsSeen = new Set();
    visible.forEach((c, i) => {
      const d = new Date(c.date);
      const key = `${d.getFullYear()}-${d.getMonth()}`;
      if (!monthsSeen.has(key)) {
        monthsSeen.add(key);
        const x = xScale(dates[i]);
        ctx.fillText(d.toLocaleDateString("en-US", { month: "short", year: "2-digit" }), x, H - PAD.bottom + 18);
      }
    });

    // Y-axis labels
    ctx.textAlign = "right";
    for (let i = 0; i <= 4; i++) {
      const val = Math.round((maxAdd / 4) * i);
      const y = H - PAD.bottom - (i / 4) * cH * 0.85;
      ctx.fillStyle = "#484F58";
      ctx.fillText(val > 999 ? `${(val/1000).toFixed(1)}k` : val, PAD.left - 8, y + 4);
    }

    // Axes
    ctx.strokeStyle = "#21262D";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(PAD.left, PAD.top);
    ctx.lineTo(PAD.left, H - PAD.bottom);
    ctx.lineTo(W - PAD.right, H - PAD.bottom);
    ctx.stroke();

  }, [commits, currentIdx, selectedCommit, colorMap]);

  // Click to select commit
  const handleClick = useCallback((e) => {
    const canvas = canvasRef.current;
    if (!canvas || !commits.length || currentIdx < 0) return;
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const W = rect.width, H = rect.height;
    const PAD = { top: 40, right: 40, bottom: 50, left: 60 };
    const cW = W - PAD.left - PAD.right;

    const visible = commits.slice(0, currentIdx + 1);
    const dates = visible.map(c => new Date(c.date).getTime());
    const minDate = Math.min(...dates);
    const maxDate = Math.max(...dates) || minDate + 86400000;
    const xScale = d => PAD.left + ((d - minDate) / (maxDate - minDate)) * cW;

    let closest = null, minDist = Infinity;
    visible.forEach((c, i) => {
      const dist = Math.abs(xScale(dates[i]) - mx);
      if (dist < minDist) { minDist = dist; closest = c; }
    });
    if (closest && minDist < 30) onSelectCommit(closest);
  }, [commits, currentIdx, onSelectCommit]);

  return (
    <div className="canvas-wrap">
      <canvas ref={canvasRef} onClick={handleClick} style={{ cursor: "crosshair" }} />
      {currentIdx <= 0 && (
        <div className="canvas-empty">
          <div className="canvas-empty-icon">▶</div>
          <div className="canvas-empty-text">Press Play to travel through history</div>
          <div style={{ fontSize: 11, color: "var(--dim)" }}>or drag the scrub bar</div>
        </div>
      )}
    </div>
  );
}

// ─── HEATMAP VIEW ─────────────────────────────────────────────────────────────
function HeatmapView({ fileStats, onSelectFile }) {
  const CAT_COLORS = { source: "#00F5D4", test: "#FFD166", docs: "#4ECDC4", config: "#C3A6FF", style: "#FF6B6B", other: "#8B949E" };

  return (
    <div className="heatmap-scroll">
      <div className="section-header">File Churn Heatmap</div>
      <div className="section-sub">Files ranked by total churn (additions + deletions). Red = maintenance hotspot.</div>
      <div className="heatmap-grid">
        {fileStats.map((f, i) => {
          const color = churnColor(f.churn_ratio);
          const badge = f.churn_ratio > 0.75 ? ["🔥 HOT", "badge-hot"] :
                        f.churn_ratio > 0.4  ? ["⚡ WARM", "badge-warm"] :
                                               ["✓ stable", "badge-stable"];
          return (
            <div key={f.path} className="hm-card fade-up" onClick={() => onSelectFile(f)}
              style={{ animationDelay: `${i * 15}ms`, borderColor: `${color}33` }}>
              <div className="hm-bar" style={{ background: `linear-gradient(90deg,${color},${color}44)`, width: `${f.churn_ratio * 100}%` }} />
              <span className={`hm-badge ${badge[1]}`}>{badge[0]}</span>
              <div className="hm-name">{f.name}</div>
              <div className="hm-path">{f.directory}/</div>
              <span className="hm-cat-tag" style={{ background: `${CAT_COLORS[f.category]}15`, color: CAT_COLORS[f.category], border: `1px solid ${CAT_COLORS[f.category]}44` }}>
                {f.category}
              </span>
              <div className="hm-stats" style={{ marginTop: 8 }}>
                <div className="hm-stat"><strong style={{ color }}>{f.commits}</strong>commits</div>
                <div className="hm-stat"><strong style={{ color: "#4ECDC4" }}>+{f.additions}</strong>added</div>
                <div className="hm-stat"><strong style={{ color: "#FF6B6B" }}>-{f.deletions}</strong>deleted</div>
              </div>
              {f.debt_score > 60 && (
                <div style={{ marginTop: 8, fontSize: 10, color: "#FF8C00" }}>
                  ⚠ Debt Score: {f.debt_score}/100
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── CONTRIBUTOR GRAPH ────────────────────────────────────────────────────────
function ContributorView({ contributors, colorMap, onSelectContrib }) {
  const maxCommits = Math.max(...contributors.map(c => c.commits), 1);
  const maxAdd = Math.max(...contributors.map(c => c.additions), 1);

  return (
    <div className="contrib-scroll">
      {contributors.map((c, i) => {
        const color = colorMap[c.username] || CONTRIBUTOR_PALETTE[i % CONTRIBUTOR_PALETTE.length];
        const types = Object.entries(c.commit_types || {}).sort((a, b) => b[1] - a[1]);
        return (
          <div key={c.username} className="contrib-card fade-up" style={{ animationDelay: `${i * 60}ms` }}
            onClick={() => onSelectContrib(c)}>
            <div className="contrib-head">
              <Avatar contributor={c} size={38} colorMap={colorMap} />
              <div>
                <div className="contrib-name">{c.name || c.username}</div>
                <div className="contrib-meta">
                  {c.commits} commits &nbsp;·&nbsp; +{c.additions.toLocaleString()} / -{c.deletions.toLocaleString()}
                </div>
              </div>
            </div>

            <div style={{ marginBottom: 8 }}>
              <div className="bar-row">
                <div className="bar-label">Commits</div>
                <div className="bar-track"><div className="bar-fill" style={{ width: `${(c.commits / maxCommits) * 100}%`, background: color }} /></div>
                <div className="bar-val">{c.commits}</div>
              </div>
              <div className="bar-row">
                <div className="bar-label">Lines Added</div>
                <div className="bar-track"><div className="bar-fill" style={{ width: `${(c.additions / maxAdd) * 100}%`, background: "#4ECDC4" }} /></div>
                <div className="bar-val">{c.additions > 999 ? `${(c.additions/1000).toFixed(1)}k` : c.additions}</div>
              </div>
            </div>

            {c.top_files?.length > 0 && (
              <div style={{ marginBottom: 8 }}>
                <div style={{ fontSize: 9, color: "var(--dim)", letterSpacing: 1.5, textTransform: "uppercase", marginBottom: 6 }}>Top files</div>
                {c.top_files.slice(0, 4).map(({ path, changes }) => {
                  const name = path.split("/").pop();
                  return (
                    <div key={path} className="bar-row">
                      <div className="bar-label">{name}</div>
                      <div className="bar-track">
                        <div className="bar-fill" style={{ width: `${Math.min(100, (changes / (c.additions || 1)) * 100)}%`, background: `${color}99` }} />
                      </div>
                      <div className="bar-val">{changes}</div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="type-chips">
              {types.map(([type, count]) => (
                <span key={type} className="type-chip" style={{ color: COMMIT_TYPE_COLORS[type] || "#64748B" }}>
                  {type}: {count}
                </span>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ─── NETWORK GRAPH (D3) ───────────────────────────────────────────────────────
function NetworkGraph({ contributors, fileStats, colorMap }) {
  const svgRef = useRef(null);

  useEffect(() => {
    if (!contributors.length || !fileStats.length) return;
    const el = svgRef.current;
    if (!el) return;

    const W = el.clientWidth || 800;
    const H = el.clientHeight || 500;

    d3.select(el).selectAll("*").remove();

    const svg = d3.select(el)
      .attr("viewBox", [0, 0, W, H]);

    svg.append("defs").append("marker")
      .attr("id", "arrow").attr("viewBox", "0 -5 10 10")
      .attr("refX", 20).attr("refY", 0)
      .attr("markerWidth", 6).attr("markerHeight", 6)
      .attr("orient", "auto")
      .append("path").attr("d", "M0,-5L10,0L0,5").attr("fill", "#30363D");

    // Build nodes: contributors + top files
    const topFiles = fileStats.slice(0, Math.min(20, fileStats.length));
    const nodes = [
      ...contributors.map(c => ({
        id: c.username, label: c.name || c.username, type: "contributor",
        size: 10 + Math.min(20, c.commits / 3),
        color: colorMap[c.username] || "#00F5D4",
      })),
      ...topFiles.map(f => ({
        id: f.path, label: f.name, type: "file",
        size: 6 + Math.min(14, f.debt_score / 8),
        color: churnColor(f.churn_ratio),
      })),
    ];

    const links = [];
    contributors.forEach(c => {
      c.top_files?.slice(0, 5).forEach(({ path, changes }) => {
        if (topFiles.find(f => f.path === path)) {
          links.push({ source: c.username, target: path, strength: Math.min(3, changes / 200) });
        }
      });
    });

    const sim = d3.forceSimulation(nodes)
      .force("link", d3.forceLink(links).id(d => d.id).distance(90).strength(0.3))
      .force("charge", d3.forceManyBody().strength(-180))
      .force("center", d3.forceCenter(W / 2, H / 2))
      .force("collision", d3.forceCollide().radius(d => d.size + 10));

    const g = svg.append("g");

    const link = g.append("g").selectAll("line").data(links).enter().append("line")
      .attr("stroke", "#21262D").attr("stroke-width", d => d.strength + 0.5).attr("stroke-opacity", 0.7);

    const node = g.append("g").selectAll("g").data(nodes).enter().append("g")
      .style("cursor", "pointer")
      .call(d3.drag()
        .on("start", (e, d) => { if (!e.active) sim.alphaTarget(0.3).restart(); d.fx = d.x; d.fy = d.y; })
        .on("drag", (e, d) => { d.fx = e.x; d.fy = e.y; })
        .on("end", (e, d) => { if (!e.active) sim.alphaTarget(0); d.fx = null; d.fy = null; })
      );

    node.append("circle")
      .attr("r", d => d.size)
      .attr("fill", d => d.color + "33")
      .attr("stroke", d => d.color)
      .attr("stroke-width", d => d.type === "contributor" ? 2 : 1);

    node.append("text")
      .attr("class", "node-label")
      .attr("dy", d => d.size + 12)
      .attr("text-anchor", "middle")
      .text(d => d.label.length > 14 ? d.label.slice(0, 14) + "…" : d.label);

    // Tooltip on hover
    node.on("mouseover", function (e, d) {
      d3.select(this).select("circle").attr("stroke-width", 3);
    }).on("mouseout", function (e, d) {
      d3.select(this).select("circle").attr("stroke-width", d.type === "contributor" ? 2 : 1);
    });

    // Zoom
    svg.call(d3.zoom().scaleExtent([0.3, 3]).on("zoom", e => g.attr("transform", e.transform)));

    sim.on("tick", () => {
      link.attr("x1", d => d.source.x).attr("y1", d => d.source.y)
          .attr("x2", d => d.target.x).attr("y2", d => d.target.y);
      node.attr("transform", d => `translate(${d.x},${d.y})`);
    });

    return () => sim.stop();
  }, [contributors, fileStats, colorMap]);

  return (
    <div className="network-wrap">
      <div style={{ position: "absolute", top: 14, left: 14, zIndex: 10 }}>
        <div className="section-header" style={{ fontSize: 13 }}>Contributor × File Network</div>
        <div style={{ fontSize: 10, color: "var(--muted)" }}>Nodes = contributors (large) & files (small) · Drag to explore · Scroll to zoom</div>
      </div>
      <svg ref={svgRef} style={{ width: "100%", height: "100%" }} />
    </div>
  );
}

// ─── INSIGHTS VIEW ────────────────────────────────────────────────────────────
function InsightsView({ insights, meta }) {
  if (!insights) return null;
  const PRIORITY_COLORS = { HIGH: "#FF4444", MEDIUM: "#FF8C00", LOW: "#4ECDC4" };

  return (
    <div className="insights-scroll">
      {/* Summary */}
      <div className="ins-card full fade-up">
        <div className="ins-icon">🤖</div>
        <div className="ins-title">AI Analysis — {meta?.owner}/{meta?.repo}</div>
        <div className="ins-body">{insights.summary}</div>
        <div style={{ display: "flex", gap: 12, marginTop: 12, flexWrap: "wrap" }}>
          <div className="tag">📈 Velocity: <strong style={{ color: "var(--text)" }}>{insights.velocity_trend}</strong></div>
          <div className="tag">🧪 Tests: <strong style={{ color: "var(--text)" }}>{insights.test_coverage_signal}</strong></div>
          <div className="tag">🚌 Bus Risk Files: <strong style={{ color: "var(--text)" }}>{insights.bus_factor_files}</strong></div>
          <div className="tag">⚡ Avg {insights.avg_weekly_commits} commits/wk</div>
        </div>
      </div>

      {/* Commit type distribution */}
      <div className="ins-card fade-up">
        <div className="ins-icon">📊</div>
        <div className="ins-title">Commit Type Distribution</div>
        <div className="ins-body">
          {Object.entries(insights.commit_type_distribution || {})
            .sort((a, b) => b[1] - a[1])
            .map(([type, count]) => {
              const total = Object.values(insights.commit_type_distribution).reduce((a, b) => a + b, 0);
              const pct = Math.round((count / total) * 100);
              return (
                <div key={type} style={{ marginBottom: 6 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 2 }}>
                    <span style={{ color: COMMIT_TYPE_COLORS[type] || "#64748B" }}>{type}</span>
                    <span>{pct}% ({count})</span>
                  </div>
                  <div style={{ height: 4, background: "var(--border2)", borderRadius: 3 }}>
                    <div style={{ height: "100%", width: `${pct}%`, background: COMMIT_TYPE_COLORS[type] || "#64748B", borderRadius: 3 }} />
                  </div>
                </div>
              );
            })}
        </div>
      </div>

      {/* Technical Debt Hotspots */}
      <div className="ins-card fade-up">
        <div className="ins-icon">🔥</div>
        <div className="ins-title">Technical Debt Hotspots</div>
        <div className="ins-body">
          {insights.hotspot_files?.length > 0 ? insights.hotspot_files.map(f => (
            <div key={f.path} style={{ marginBottom: 8, padding: "6px 8px", background: "var(--s3)", borderRadius: 4, borderLeft: `3px solid ${debtColor(f.debt_score)}` }}>
              <div style={{ color: "var(--text)", fontSize: 11 }}>{f.name}</div>
              <div style={{ fontSize: 9, color: "var(--muted)" }}>{f.path}</div>
              <div style={{ fontSize: 10, color: debtColor(f.debt_score), marginTop: 3 }}>
                Debt Score: {f.debt_score}/100 · {f.commits} commits · {f.unique_authors} authors
              </div>
            </div>
          )) : <span>No major hotspots detected.</span>}
        </div>
      </div>

      {/* Bus Factor */}
      <div className="ins-card fade-up">
        <div className="ins-icon">🚌</div>
        <div className="ins-title">Bus Factor Risk</div>
        <div className="ins-body">
          {insights.high_risk_bus_factor_files?.length > 0
            ? insights.high_risk_bus_factor_files.slice(0, 6).map(f => (
              <div key={f.path} style={{ marginBottom: 6 }}>
                <span className="risk-tag risk-H">{f.risk}</span>
                <strong> {f.top_owner}</strong> owns {Math.round(f.dominance * 100)}% of{" "}
                <span style={{ color: "var(--accent)", fontFamily: "var(--mono)", fontSize: 10 }}>{f.path.split("/").pop()}</span>
              </div>
            ))
            : <span style={{ color: "var(--accent)" }}>✓ No high bus factor risk detected.</span>
          }
        </div>
      </div>

      {/* Velocity */}
      <div className="ins-card fade-up">
        <div className="ins-icon">📈</div>
        <div className="ins-title">Velocity Analysis</div>
        <div className="ins-body">
          Trend: <strong style={{ color: insights.velocity_trend === "declining" ? "#FF4444" : insights.velocity_trend === "accelerating" ? "#4ECDC4" : "#FFD166" }}>
            {insights.velocity_trend}
          </strong>
          <br />Average: <strong>{insights.avg_weekly_commits} commits/week</strong>
          <br />Recent: <strong>{insights.recent_weekly_commits} commits/week</strong>
          {insights.peak_week && <><br />Peak week: <strong>{insights.peak_week}</strong></>}
        </div>
      </div>

      {/* Recommendations */}
      <div className="ins-card full fade-up">
        <div className="ins-icon">🚀</div>
        <div className="ins-title">Recommended Actions</div>
        {insights.recommendations?.map((rec, i) => (
          <div key={i} className="rec-item" style={{ borderLeftColor: PRIORITY_COLORS[rec.priority] || "#64748B" }}>
            <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 4 }}>
              <span className={`risk-tag risk-${rec.priority[0]}`}>{rec.priority}</span>
              <span style={{ fontSize: 10, color: "var(--muted)" }}>{rec.category}</span>
            </div>
            <div style={{ fontSize: 12, color: "var(--text)", marginBottom: 4 }}>{rec.action}</div>
            <div style={{ fontSize: 10, color: "var(--muted)" }}>{rec.reason}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── DETAIL PANEL ─────────────────────────────────────────────────────────────
function DetailPanel({ selectedCommit, selectedFile, selectedContrib, colorMap }) {
  if (selectedContrib) {
    const color = colorMap[selectedContrib.username] || CONTRIBUTOR_PALETTE[0];
    return (
      <div className="panel-right fade-up">
        <div className="dp-title">👤 Contributor Detail</div>
        <div className="dp-section">
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
            <Avatar contributor={selectedContrib} size={44} colorMap={colorMap} />
            <div>
              <div style={{ fontFamily: "var(--display)", fontWeight: 600 }}>{selectedContrib.name}</div>
              <div style={{ fontSize: 10, color: "var(--muted)" }}>@{selectedContrib.username}</div>
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            {[["Commits", selectedContrib.commits], ["Files Touched", selectedContrib.files_touched?.length],
              ["Lines Added", selectedContrib.additions?.toLocaleString()], ["Lines Deleted", selectedContrib.deletions?.toLocaleString()]].map(([label, val]) => (
              <div key={label}>
                <div className="dp-label">{label}</div>
                <div className="dp-val" style={{ color }}>{val}</div>
              </div>
            ))}
          </div>
        </div>
        {selectedContrib.first_commit && (
          <div className="dp-section">
            <div className="dp-label">First Commit</div>
            <div className="dp-val">{new Date(selectedContrib.first_commit).toLocaleDateString()}</div>
            <div className="dp-label" style={{ marginTop: 8 }}>Last Commit</div>
            <div className="dp-val">{new Date(selectedContrib.last_commit).toLocaleDateString()}</div>
          </div>
        )}
        <div className="dp-section">
          <div className="dp-label">Top Files</div>
          {selectedContrib.top_files?.slice(0, 8).map(({ path, changes }) => (
            <div key={path} className="file-item">
              <div className="fi-name">{path.split("/").pop()}</div>
              <div className="fi-path">{path}</div>
              <div className="fi-stats"><span className="add">{changes} changes</span></div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (selectedFile) {
    const color = churnColor(selectedFile.churn_ratio);
    return (
      <div className="panel-right fade-up">
        <div className="dp-title">📄 File Detail</div>
        <div className="dp-section">
          <div className="dp-label">File</div>
          <div className="dp-val">{selectedFile.name}</div>
          <div style={{ fontSize: 9, color: "var(--muted)", marginTop: 2 }}>{selectedFile.path}</div>
        </div>
        <div className="dp-section">
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            {[["Churn Score", `${Math.round(selectedFile.churn_ratio * 100)}%`],
              ["Debt Score", `${selectedFile.debt_score}/100`],
              ["Commits", selectedFile.commits],
              ["Authors", selectedFile.unique_authors],
              ["Lines Added", `+${selectedFile.additions}`],
              ["Lines Deleted", `-${selectedFile.deletions}`]].map(([l, v]) => (
              <div key={l}>
                <div className="dp-label">{l}</div>
                <div className="dp-val" style={{ color: l.includes("Debt") || l.includes("Churn") ? color : "var(--text)" }}>{v}</div>
              </div>
            ))}
          </div>
        </div>
        <div className="dp-section">
          <div className="dp-label">Contributors</div>
          {selectedFile.authors?.map(username => (
            <div key={username} style={{ fontSize: 11, color: colorMap[username] || "var(--muted)", marginBottom: 3 }}>
              ◦ {username}
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (!selectedCommit) {
    return (
      <div className="panel-right" style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div style={{ textAlign: "center", color: "var(--dim)", fontSize: 11 }}>
          <div style={{ fontSize: 32, marginBottom: 8 }}>👆</div>
          Click any commit dot,<br />file card, or contributor
        </div>
      </div>
    );
  }

  return (
    <div className="panel-right fade-up">
      <div className="dp-title">Commit Detail</div>
      <div className="dp-section">
        <div className="dp-label">SHA</div>
        <div className="dp-mono">{selectedCommit.sha}</div>
      </div>
      <div className="dp-section">
        <div className="dp-label">Message</div>
        <div className="dp-val">{selectedCommit.message}</div>
        <div style={{ marginTop: 6 }}><CommitTypeBadge type={selectedCommit.type} /></div>
      </div>
      <div className="dp-section">
        <div className="dp-label">Author</div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 4 }}>
          <Avatar contributor={selectedCommit.author} size={28} colorMap={colorMap} />
          <div>
            <div className="dp-val">{selectedCommit.author?.name}</div>
            <div style={{ fontSize: 10, color: "var(--muted)" }}>@{selectedCommit.author?.username}</div>
          </div>
        </div>
      </div>
      <div className="dp-section">
        <div className="dp-label">Date</div>
        <div className="dp-val">{new Date(selectedCommit.date).toLocaleString()}</div>
      </div>
      <div className="dp-section">
        <div className="dp-label">Stats</div>
        <div className="dp-val">
          <span className="add">+{selectedCommit.additions}</span> &nbsp;
          <span className="del">-{selectedCommit.deletions}</span> &nbsp;
          <span style={{ color: "var(--muted)" }}>{selectedCommit.files_changed} files</span>
        </div>
        <div style={{ fontSize: 10, color: "var(--muted)", marginTop: 4 }}>
          Complexity: <span style={{ color: debtColor(selectedCommit.complexity_score) }}>
            {selectedCommit.complexity_score}/100
          </span>
        </div>
      </div>
      {selectedCommit.files?.length > 0 && (
        <div className="dp-section">
          <div className="dp-label">Files Changed ({selectedCommit.files.length})</div>
          {selectedCommit.files.map((f, i) => (
            <div key={i} className="file-item">
              <div className="fi-name">{typeof f === "string" ? f.split("/").pop() : f}</div>
              <div className="fi-path">{typeof f === "string" ? f : ""}</div>
            </div>
          ))}
        </div>
      )}
      {selectedCommit.sha_full && (
        <div className="dp-section">
          <a href={`https://github.com/${selectedCommit.url}`} target="_blank" rel="noreferrer"
            style={{ color: "var(--accent)", fontSize: 11, textDecoration: "none" }}>
            ↗ View on GitHub
          </a>
        </div>
      )}
    </div>
  );
}

// ─── MAIN APP ─────────────────────────────────────────────────────────────────
const SUGGESTED_REPOS = [
  "facebook/react", "torvalds/linux", "microsoft/vscode",
  "django/django", "kubernetes/kubernetes",
];

export default function App() {
  const [repoUrl, setRepoUrl] = useState("");
  const [activeTab, setActiveTab] = useState("timeline");
  const [loading, setLoading] = useState(false);
  const [loadingMsg, setLoadingMsg] = useState("");
  const [error, setError] = useState(null);

  // Data
  const [repoMeta, setRepoMeta] = useState(null);
  const [analysisData, setAnalysisData] = useState(null);

  // Timeline controls
  const [currentIdx, setCurrentIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState(400);
  const [filterAuthor, setFilterAuthor] = useState("");

  // Selection state
  const [selectedCommit, setSelectedCommit] = useState(null);
  const [selectedFile, setSelectedFile] = useState(null);
  const [selectedContrib, setSelectedContrib] = useState(null);

  const intervalRef = useRef(null);

  const commits = analysisData?.commits || [];
  const visibleCommits = filterAuthor
    ? commits.filter(c => c.author?.username === filterAuthor)
    : commits;
  const contributors = analysisData?.contributors || [];
  const fileStats = analysisData?.file_stats || [];
  const insights = analysisData?.insights || null;

  const colorMap = useContributorColors(contributors);

  // Playback
  useEffect(() => {
    clearInterval(intervalRef.current);
    if (!isPlaying) return;
    intervalRef.current = setInterval(() => {
      setCurrentIdx(idx => {
        if (idx >= visibleCommits.length - 1) { setIsPlaying(false); return idx; }
        return idx + 1;
      });
    }, speed);
    return () => clearInterval(intervalRef.current);
  }, [isPlaying, speed, visibleCommits.length]);

  useEffect(() => {
    if (visibleCommits[currentIdx]) setSelectedCommit(visibleCommits[currentIdx]);
  }, [currentIdx, visibleCommits]);

  const handleAnalyze = async () => {
    if (!repoUrl.trim()) return;
    setLoading(true); setError(null); setAnalysisData(null); setRepoMeta(null);
    setCurrentIdx(0); setIsPlaying(false); setSelectedCommit(null); setSelectedFile(null);

    try {
      setLoadingMsg("Fetching repository metadata…");
      const meta = await apiFetch(`/api/repo/meta?url=${encodeURIComponent(repoUrl)}`);
      setRepoMeta(meta);

      setLoadingMsg(`Analyzing ${meta.full_name} (up to 200 commits)…`);
      const analysis = await apiFetch(`/api/repo/analysis?url=${encodeURIComponent(repoUrl)}&max_commits=200`);
      setAnalysisData(analysis);

      if (analysis.commits.length > 0) {
        setCurrentIdx(analysis.commits.length - 1);
        setSelectedCommit(analysis.commits[analysis.commits.length - 1]);
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const handleProgress = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    setCurrentIdx(Math.round(ratio * (visibleCommits.length - 1)));
  };

  const progress = visibleCommits.length > 1 ? (currentIdx / (visibleCommits.length - 1)) * 100 : 0;

  const handleTabChange = (tab) => {
    setActiveTab(tab);
    setSelectedFile(null);
    setSelectedContrib(null);
  };

  return (
    <>
      <style>{CSS}</style>
      <div className="app">
        {/* ── TOP BAR ─────────────────────────────────────────────────── */}
        <header className="topbar">
          <div className="logo">GIT<em>TRAVEL</em></div>

          <div className="repo-input-bar">
            <input
              className="repo-input"
              placeholder="github.com/owner/repo or https://github.com/owner/repo"
              value={repoUrl}
              onChange={e => setRepoUrl(e.target.value)}
              onKeyDown={e => e.key === "Enter" && handleAnalyze()}
            />
            <button className="btn btn-primary" onClick={handleAnalyze} disabled={loading || !repoUrl.trim()}>
              {loading ? "⏳" : "Analyze →"}
            </button>
          </div>

          {repoMeta && (
            <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
              {[
                [`⭐ ${repoMeta.stars?.toLocaleString()}`, null],
                [`${analysisData?.meta?.total_commits_analyzed || 0} commits`, null],
                [repoMeta.language, null],
              ].map(([label], i) => label && <span key={i} className="tag">{label}</span>)}
            </div>
          )}
        </header>

        {/* ── SUGGESTED REPOS ──────────────────────────────────────────── */}
        {!analysisData && !loading && (
          <div style={{ padding: "10px 20px", background: "var(--s1)", borderBottom: "1px solid var(--border)", display: "flex", alignItems: "center", gap: 10 }}>
            <span style={{ fontSize: 10, color: "var(--dim)", whiteSpace: "nowrap" }}>Try:</span>
            <div className="suggestions">
              {SUGGESTED_REPOS.map(r => (
                <button key={r} className="sug-btn" onClick={() => { setRepoUrl(r); }}>
                  {r}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="body">
          {/* ── SIDEBAR ─────────────────────────────────────────────────── */}
          <aside className="sidebar">
            <div className="sb-header">
              Commit Log {filterAuthor && `· ${filterAuthor}`}
            </div>
            {analysisData && (
              <div className="stat-pills">
                <span className="pill"><strong>{contributors.length}</strong>authors</span>
                <span className="pill"><strong>{fileStats.length}</strong>files</span>
                <span className="pill add">+{commits.reduce((s, c) => s + c.additions, 0).toLocaleString()}</span>
                <span className="pill del">-{commits.reduce((s, c) => s + c.deletions, 0).toLocaleString()}</span>
              </div>
            )}
            <div className="commit-list">
              {visibleCommits.slice(0, currentIdx + 1).slice(-80).reverse().map(commit => (
                <div
                  key={commit.sha_full}
                  className={`commit-item${selectedCommit?.sha_full === commit.sha_full ? " active" : ""}`}
                  onClick={() => { setSelectedCommit(commit); setSelectedFile(null); setSelectedContrib(null); }}
                >
                  <div className="ci-sha">
                    <span className="ci-dot" style={{ background: colorMap[commit.author?.username] || "#00F5D4" }} />
                    {commit.sha}
                    <CommitTypeBadge type={commit.type} />
                  </div>
                  <div className="ci-msg">{commit.message}</div>
                  <div className="ci-meta">
                    <span>{commit.author?.name?.split(" ")[0]}</span>
                    <span>{new Date(commit.date).toLocaleDateString()}</span>
                    <span className="add">+{commit.additions}</span>
                  </div>
                </div>
              ))}
              {!analysisData && (
                <div style={{ padding: "30px 20px", textAlign: "center", color: "var(--dim)", fontSize: 11 }}>
                  Enter a GitHub repo URL above to begin
                </div>
              )}
            </div>
          </aside>

          {/* ── MAIN CONTENT ─────────────────────────────────────────────── */}
          <div className="main">
            {/* Tabs */}
            <nav className="tabs">
              {[["timeline", "⏱ Timeline"], ["heatmap", "🔥 Heatmap"],
                ["contributors", "👥 Contributors"], ["network", "🕸 Network"], ["insights", "💡 Insights"]].map(([id, label]) => (
                <button key={id} className={`tab${activeTab === id ? " on" : ""}`} onClick={() => handleTabChange(id)}>{label}</button>
              ))}
            </nav>

            {/* Timeline Controls */}
            {activeTab === "timeline" && analysisData && (
              <div className="controls">
                <button className="btn btn-ghost" onClick={() => { setCurrentIdx(0); setIsPlaying(false); }}>⏮</button>
                <button className="btn btn-ghost" onClick={() => setCurrentIdx(Math.max(0, currentIdx - 1))}>⏪</button>
                <button className={`btn btn-ghost${isPlaying ? " active" : ""}`} onClick={() => setIsPlaying(!isPlaying)}>
                  {isPlaying ? "⏸ Pause" : "▶ Play"}
                </button>
                <button className="btn btn-ghost" onClick={() => setCurrentIdx(Math.min(visibleCommits.length - 1, currentIdx + 1))}>⏩</button>
                <button className="btn btn-ghost" onClick={() => { setCurrentIdx(visibleCommits.length - 1); setIsPlaying(false); }}>⏭</button>

                <select className="speed-sel" value={speed} onChange={e => setSpeed(Number(e.target.value))}>
                  <option value={1500}>0.5×</option>
                  <option value={600}>1×</option>
                  <option value={300}>2×</option>
                  <option value={150}>4×</option>
                  <option value={60}>10×</option>
                </select>

                <div className="progress-wrap">
                  <div className="progress-track" onClick={handleProgress}>
                    <div className="progress-fill" style={{ width: `${progress}%` }} />
                  </div>
                  <span className="progress-lbl">{currentIdx + 1} / {visibleCommits.length}</span>
                </div>

                <select className="filter-sel" value={filterAuthor} onChange={e => { setFilterAuthor(e.target.value); setCurrentIdx(0); }}>
                  <option value="">All Contributors</option>
                  {contributors.map(c => <option key={c.username} value={c.username}>{c.name || c.username}</option>)}
                </select>
              </div>
            )}

            {/* Content Area */}
            <div style={{ flex: 1, overflow: "hidden", position: "relative", display: "flex", flexDirection: "column" }}>
              {loading && (
                <div className="loading-overlay">
                  <div className="spinner" />
                  <div className="loading-text">{loadingMsg}</div>
                  <div style={{ fontSize: 10, color: "var(--dim)" }}>This may take 15–30 seconds for large repos</div>
                </div>
              )}
              {error && (
                <div style={{ padding: 20 }}>
                  <div className="error-box">❌ {error}</div>
                  <div style={{ marginTop: 12, fontSize: 11, color: "var(--muted)" }}>
                    Make sure GITHUB_TOKEN is set in your .env file for best results.
                  </div>
                </div>
              )}

              {activeTab === "timeline" && (
                <>
                  <TimelineCanvas
                    commits={visibleCommits}
                    currentIdx={currentIdx}
                    selectedCommit={selectedCommit}
                    onSelectCommit={c => { setSelectedCommit(c); setSelectedFile(null); setSelectedContrib(null); }}
                    colorMap={colorMap}
                  />
                  <div className="legend">
                    {contributors.slice(0, 8).map(c => (
                      <div key={c.username} className="legend-item">
                        <div className="legend-dot" style={{ background: colorMap[c.username] }} />
                        {c.name || c.username}
                      </div>
                    ))}
                    <div style={{ marginLeft: "auto", fontSize: 10, color: "var(--dim)" }}>
                      Y = lines added · X = date · Click dot to select
                    </div>
                  </div>
                </>
              )}

              {activeTab === "heatmap" && (
                <HeatmapView
                  fileStats={fileStats}
                  onSelectFile={f => { setSelectedFile(f); setSelectedCommit(null); setSelectedContrib(null); }}
                />
              )}

              {activeTab === "contributors" && (
                <ContributorView
                  contributors={contributors}
                  colorMap={colorMap}
                  onSelectContrib={c => { setSelectedContrib(c); setSelectedFile(null); setSelectedCommit(null); }}
                />
              )}

              {activeTab === "network" && (
                <NetworkGraph contributors={contributors} fileStats={fileStats} colorMap={colorMap} />
              )}

              {activeTab === "insights" && (
                <InsightsView insights={insights} meta={analysisData?.meta} />
              )}

              {!analysisData && !loading && !error && (
                <div className="canvas-empty" style={{ position: "static", flex: 1 }}>
                  <div className="canvas-empty-icon">🔭</div>
                  <div className="canvas-empty-text">Enter a GitHub repo URL to start exploring</div>
                  <div style={{ fontSize: 11, color: "var(--dim)" }}>Supports any public repository</div>
                </div>
              )}
            </div>
          </div>

          {/* ── DETAIL PANEL ─────────────────────────────────────────────── */}
          <DetailPanel
            selectedCommit={activeTab === "timeline" ? selectedCommit : null}
            selectedFile={activeTab === "heatmap" ? selectedFile : null}
            selectedContrib={activeTab === "contributors" || activeTab === "network" ? selectedContrib : null}
            colorMap={colorMap}
          />
        </div>
      </div>
    </>
  );
}
