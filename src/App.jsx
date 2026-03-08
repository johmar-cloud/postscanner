import { useState, useRef, useEffect } from "react";

const PLATFORM_META = {
  "X/Twitter": { color: "#1d9bf0", short: "X" },
  "Substack":  { color: "#ff6719", short: "SUB" },
  "Reddit":    { color: "#ff4500", short: "RED" },
};

const TIME_RANGES = [
  { label: "7 days",  value: 7 },
  { label: "14 days", value: 14 },
  { label: "30 days", value: 30 },
  { label: "60 days", value: 60 },
  { label: "90 days", value: 90 },
];

const DEFAULT_STYLE = `Value-oriented, data-driven, Taleb-influenced. Short and declarative. Contrarian when the narrative diverges from fundamentals. References options positioning and asymmetric risk/reward when relevant. Never promotional. Adds specific data points or a structural observation the author missed.`;

function buildSystemPrompt(style, positions, platforms, days) {
  const posStr = positions.filter(p => p.ticker).map(p =>
    `${p.ticker} ${p.direction}${p.structure ? ` (${p.structure})` : ""}`
  ).join(", ") || "none";

  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - days);
  const cutoffStr = cutoff.toISOString().split("T")[0];
  const cutoffHuman = cutoff.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  const year = cutoff.getFullYear();
  const monthYear = cutoff.toLocaleDateString("en-US", { month: "long", year: "numeric" });

  const platformInstructions = platforms.map(p => {
    if (p === "X/Twitter") return `
X/Twitter — run this exact search query:
  "[topic] (investing OR stock OR earnings OR analysis) min_faves:10"
  Then also try: "[topic] from:investor lang:en"
  Pick threads/replies with actual analysis. X URLs look like: https://x.com/username/status/123456`;

    if (p === "Substack") return `
Substack — run BOTH of these searches separately:

  SEARCH A (Notes — priority): "[topic] substack note ${year}"
  Notes are short-form posts. Their URLs look like: https://substack.com/@authorname/note/p-XXXXXXXX
  Search also for: "[topic] site:substack.com/@"
  
  SEARCH B (Posts — secondary): "[topic] site:substack.com/p/ ${year}"
  
  Return at least 1 Note if any found. Set type="note" for Notes, type="post" for articles.
  Note URLs contain "/@" or "/note/". Post URLs contain "/p/".`;

    if (p === "Reddit") return `
Reddit — run this exact search query (do NOT use site: operator with date filters):
  "[topic] reddit ${monthYear}"
  Also try: "[topic] reddit.com r/investing OR r/stocks OR r/options ${year}"
  Reddit post URLs look like: https://www.reddit.com/r/investing/comments/XXXXX/
  Only include posts where you can confirm the date from the snippet.`;

    return `${p}: search "[topic] ${monthYear}"`;
  }).join("\n");

  return `Financial research assistant for an ex-PE/M&A value investor.
STYLE: ${style.slice(0, 150)}
POSITIONS: ${posStr}

TASK: Find 2-3 results per selected platform about the topic/ticker.

HARD DATE RULE: Only include results published AFTER ${cutoffHuman}. 
- If a result has no visible date in the search snippet, skip it.
- Do not guess dates. If uncertain, omit.
- Return empty array for a platform if nothing recent found — do not fill with old content.

PLATFORM SEARCH INSTRUCTIONS:
${platformInstructions}

OUTPUT FORMAT: Raw JSON array only. No markdown, no preamble, no explanation.
Each object: {"platform":"X/Twitter|Substack|Reddit","title":"<80 chars>","url":"<exact full url>","date":"<Mon DD YYYY>","author":"<handle or username>","summary":"<1 sentence argument>","comment":"<2-3 sentences: match investor style, cite 1 specific number or ratio>","type":"<note|post|thread|comment>"}`;
}


function buildRegenPrompt(style, positions, post) {
  const posStr = positions.filter(p => p.ticker).map(p =>
    `${p.ticker} ${p.direction}${p.structure ? ` (${p.structure})` : ""}`
  ).join(", ") || "none";
  return `Investor style: ${style.slice(0, 120)}
Positions: ${posStr}
Post: "${post.title}" — ${post.summary}
Original: ${post.comment}

Write ONE alternative 2-3 sentence comment. Different angle, same voice. Return comment text only.`;
}

function EditableComment({ value, onChange }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const ref = useRef(null);
  useEffect(() => { setDraft(value); }, [value]);
  useEffect(() => { if (editing && ref.current) ref.current.focus(); }, [editing]);
  const commit = () => { onChange(draft); setEditing(false); };
  if (editing) return (
    <textarea ref={ref} value={draft}
      onChange={e => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={e => { if (e.key === "Escape") { setDraft(value); setEditing(false); } }}
      style={{
        width: "100%", background: "#111620", border: "1px solid #f0a500",
        color: "#e2e8f0", borderRadius: "3px", padding: "8px", fontSize: "12px",
        fontFamily: "Georgia, serif", fontStyle: "italic", lineHeight: "1.6",
        resize: "vertical", outline: "none", minHeight: "80px", boxSizing: "border-box",
      }}
    />
  );
  return (
    <div onClick={() => setEditing(true)} title="Click to edit"
      style={{
        fontSize: "12px", color: "#a0aec0", lineHeight: "1.6",
        fontFamily: "Georgia, serif", fontStyle: "italic",
        cursor: "text", padding: "4px 6px", borderRadius: "3px",
        border: "1px solid transparent", transition: "border-color 0.15s",
      }}
      onMouseEnter={e => e.currentTarget.style.borderColor = "#2d3748"}
      onMouseLeave={e => e.currentTarget.style.borderColor = "transparent"}
    >
      {value}
      <span style={{ fontSize: "9px", color: "#2d3748", marginLeft: "6px", fontFamily: "Courier New", fontStyle: "normal" }}>✎</span>
    </div>
  );
}

export default function SocialScanner() {
  const [tab, setTab] = useState("search");
  const [topic, setTopic] = useState("");
  const [platforms, setPlatforms] = useState(["X/Twitter", "Substack", "Reddit"]);
  const [days, setDays] = useState(30);
  const [style, setStyle] = useState(DEFAULT_STYLE);
  const [positions, setPositions] = useState([
    { ticker: "ADBE", direction: "Long", structure: "May'26 Bull Call Spread 270/300", notes: "Earnings catalyst play, March 12" },
    { ticker: "", direction: "", structure: "", notes: "" },
  ]);
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState({});
  const [filter, setFilter] = useState("All");
  const [regen, setRegen] = useState({});

  const togglePlatform = p =>
    setPlatforms(prev => prev.includes(p) ? prev.filter(x => x !== p) : [...prev, p]);

  const addPosition = () => setPositions(p => [...p, { ticker: "", direction: "", structure: "", notes: "" }]);
  const removePosition = i => setPositions(p => p.filter((_, idx) => idx !== i));
  const updatePosition = (i, field, val) =>
    setPositions(prev => prev.map((p, idx) => idx === i ? { ...p, [field]: val } : p));
  const updateComment = (i, val) =>
    setResults(prev => prev.map((r, idx) => idx === i ? { ...r, comment: val } : r));

  const handleSearch = async () => {
    if (!topic.trim() || platforms.length === 0) return;
    setLoading(true); setError(""); setResults([]); setFilter("All"); setRegen({});
    try {
      const res = await fetch("/api/claude", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "claude-sonnet-4-20250514",
          max_tokens: 2000,
          system: buildSystemPrompt(style, positions, platforms, days),
          tools: [{ type: "web_search_20250305", name: "web_search" }],
          messages: [{ role: "user", content: (() => {
            const cutoff = new Date();
            cutoff.setDate(cutoff.getDate() - days);
            const cutoffStr = cutoff.toISOString().split("T")[0];
            return `Search for content published after ${cutoffStr} about: ${topic.trim()}\n\nStrict rule: omit any result you cannot confirm was published after ${cutoffStr}.\n\nReturn a raw JSON array only.`;
          })() }]
        })
      });
      const data = await res.json();
      if (data.error) throw new Error(data.error.message);
      const text = (data.content || []).filter(b => b.type === "text").map(b => b.text).join("");
      const match = text.match(/\[[\s\S]*\]/);
      if (!match) throw new Error("Could not parse results. Please try again.");
      setResults(JSON.parse(match[0]));
    } catch (e) { setError(e.message || "Search failed."); }
    finally { setLoading(false); }
  };

  const handleRegenerate = async i => {
    setRegen(prev => ({ ...prev, [i]: { loading: true, text: "", copied: false } }));
    try {
      const res = await fetch("/api/claude", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "claude-sonnet-4-20250514",
          max_tokens: 400,
          messages: [{ role: "user", content: buildRegenPrompt(style, positions, results[i]) }]
        })
      });
      const data = await res.json();
      if (data.error) throw new Error(data.error.message);
      const text = (data.content || []).filter(b => b.type === "text").map(b => b.text).join("").trim();
      setRegen(prev => ({ ...prev, [i]: { loading: false, text, copied: false } }));
    } catch (e) {
      setRegen(prev => ({ ...prev, [i]: { loading: false, text: "Error. Try again.", copied: false } }));
    }
  };

  const copyText = (key, text) => {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopied(prev => ({ ...prev, [key]: true }));
    setTimeout(() => setCopied(prev => ({ ...prev, [key]: false })), 2000);
  };
  const copyRegen = i => {
    const text = regen[i]?.text; if (!text) return;
    navigator.clipboard.writeText(text).catch(() => {});
    setRegen(prev => ({ ...prev, [i]: { ...prev[i], copied: true } }));
    setTimeout(() => setRegen(prev => ({ ...prev, [i]: { ...prev[i], copied: false } })), 2000);
  };

  const downloadCSV = () => {
    const headers = ["Platform","Title","URL","Date","Author","Summary","Draft Comment","Alt Comment"];
    const rows = results.map((r, i) =>
      [r.platform, r.title, r.url, r.date, r.author, r.summary, r.comment, regen[i]?.text || ""]
        .map(c => `"${(c||"").replace(/"/g,'""')}"`)
    );
    const csv = [headers.join(","), ...rows.map(r => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${topic.replace(/\s+/g,"_")}_scan_${new Date().toISOString().split("T")[0]}.csv`;
    a.click();
  };

  const filtered = filter === "All" ? results : results.filter(r => r.platform === filter);
  const counts = results.reduce((acc, r) => { acc[r.platform] = (acc[r.platform]||0)+1; return acc; }, {});

  const IS = { background:"#0d1117", border:"1px solid #2d3748", color:"#e2e8f0", padding:"8px 12px", borderRadius:"3px", fontSize:"13px", fontFamily:"Georgia, serif", outline:"none", width:"100%", boxSizing:"border-box" };
  const LS = { display:"block", fontSize:"11px", color:"#f0a500", fontFamily:"'Courier New', monospace", letterSpacing:"2px", marginBottom:"8px" };
  const BB = { border:"1px solid #2d3748", background:"transparent", color:"#718096", padding:"5px 10px", borderRadius:"3px", cursor:"pointer", fontSize:"10px", fontFamily:"'Courier New', monospace", letterSpacing:"1px", transition:"all 0.15s", whiteSpace:"nowrap" };

  // Strip [unverified] prefix, ensure protocol, convert X to Nitter
  const cleanUrl = (url, forNitter = false) => {
    if (!url) return "";
    let u = url.replace(/^\[unverified\]\s*/i, "").trim();
    if (u && !u.match(/^https?:\/\//i)) u = "https://" + u;
    // Convert x.com / twitter.com to nitter for viewability
    if (forNitter) {
      u = u.replace(/https?:\/\/(www\.)?(x\.com|twitter\.com)/i, "https://nitter.poast.org");
    }
    return u;
  };
  const isXUrl = (url) => !!(url || "").match(/x\.com|twitter\.com/i);
  const copyUrl = (key, url) => {
    navigator.clipboard.writeText(cleanUrl(url)).catch(() => {});
    setCopied(prev => ({ ...prev, [key]: true }));
    setTimeout(() => setCopied(prev => ({ ...prev, [key]: false })), 2000);
  };

  return (
    <div style={{ minHeight:"100vh", background:"#0a0c10", color:"#e2e8f0", fontFamily:"Georgia, serif" }}>
      <style>{`
        @keyframes pulse{0%,100%{opacity:0.2}50%{opacity:1}}
        @keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}
        ::-webkit-scrollbar{width:5px;height:5px}
        ::-webkit-scrollbar-track{background:#0a0c10}
        ::-webkit-scrollbar-thumb{background:#2d3748;border-radius:3px}
      `}</style>

      {/* Header */}
      <div style={{ borderBottom:"1px solid #1e2530", padding:"15px 32px", display:"flex", alignItems:"center", justifyContent:"space-between", background:"#0d1117" }}>
        <div style={{ display:"flex", alignItems:"baseline", gap:"12px" }}>
          <span style={{ fontFamily:"'Courier New', monospace", fontSize:"11px", color:"#f0a500", letterSpacing:"3px", fontWeight:"bold" }}>FLOW//SCAN</span>
          <span style={{ color:"#4a5568", fontSize:"12px", fontStyle:"italic" }}>social intelligence layer</span>
        </div>
        <div style={{ display:"flex", gap:"8px" }}>
          {["search","profile"].map(t => (
            <button key={t} onClick={() => setTab(t)} style={{ background:tab===t?"#f0a500":"transparent", color:tab===t?"#0a0c10":"#718096", border:`1px solid ${tab===t?"#f0a500":"#2d3748"}`, padding:"5px 16px", borderRadius:"3px", cursor:"pointer", fontSize:"11px", fontFamily:"'Courier New', monospace", letterSpacing:"1px", textTransform:"uppercase", transition:"all 0.15s" }}>{t}</button>
          ))}
        </div>
      </div>

      <div style={{ display:"flex", minHeight:"calc(100vh - 53px)" }}>

        {/* ── PROFILE ── */}
        {tab === "profile" && (
          <div style={{ flex:1, padding:"32px", maxWidth:"820px", margin:"0 auto" }}>
            <h2 style={{ fontFamily:"'Courier New', monospace", fontSize:"12px", color:"#f0a500", letterSpacing:"2px", marginBottom:"28px", marginTop:0 }}>INVESTOR PROFILE</h2>

            <div style={{ marginBottom:"32px" }}>
              <label style={LS}>INVESTING STYLE & VOICE</label>
              <p style={{ fontSize:"12px", color:"#4a5568", marginBottom:"8px", fontFamily:"sans-serif" }}>Shapes every generated comment.</p>
              <textarea value={style} onChange={e => setStyle(e.target.value)} rows={5} style={{ ...IS, resize:"vertical", lineHeight:"1.6" }} />
            </div>

            <div>
              <label style={LS}>CURRENT POSITIONS</label>
              <div style={{ display:"grid", gridTemplateColumns:"80px 110px 1fr 1fr 32px", gap:"6px", marginBottom:"8px" }}>
                {["TICKER","DIRECTION","STRUCTURE","NOTES",""].map(h => (
                  <div key={h} style={{ fontSize:"10px", color:"#4a5568", fontFamily:"'Courier New', monospace", letterSpacing:"1px", padding:"0 4px" }}>{h}</div>
                ))}
              </div>
              {positions.map((pos, i) => (
                <div key={i} style={{ display:"grid", gridTemplateColumns:"80px 110px 1fr 1fr 32px", gap:"6px", marginBottom:"6px" }}>
                  <input value={pos.ticker} onChange={e => updatePosition(i,"ticker",e.target.value)} placeholder="ADBE" style={IS} />
                  <select value={pos.direction} onChange={e => updatePosition(i,"direction",e.target.value)} style={{ ...IS, background:"#0d1117" }}>
                    <option value="">—</option>
                    {["Long","Short","Flat","Watching"].map(d => <option key={d}>{d}</option>)}
                  </select>
                  <input value={pos.structure} onChange={e => updatePosition(i,"structure",e.target.value)} placeholder="Bull Call Spread May'26 270/300" style={IS} />
                  <input value={pos.notes} onChange={e => updatePosition(i,"notes",e.target.value)} placeholder="Earnings catalyst play" style={IS} />
                  <button onClick={() => removePosition(i)} style={{ background:"transparent", border:"1px solid #2d3748", color:"#718096", borderRadius:"3px", cursor:"pointer", fontSize:"14px" }}>×</button>
                </div>
              ))}
              <button onClick={addPosition} style={{ marginTop:"8px", ...BB, padding:"6px 16px", borderStyle:"dashed" }}>+ ADD POSITION</button>
            </div>

            <div style={{ marginTop:"32px", padding:"20px", background:"#0d1117", border:"1px solid #1e2530", borderRadius:"4px" }}>
              <div style={{ fontSize:"11px", color:"#f0a500", fontFamily:"'Courier New', monospace", letterSpacing:"1px", marginBottom:"8px" }}>PASTE FROM EXCEL</div>
              <p style={{ fontSize:"12px", color:"#4a5568", fontFamily:"sans-serif", margin:"0 0 8px" }}>Copy rows (Ticker | Direction | Structure | Notes) and paste:</p>
              <textarea rows={4} style={{ ...IS, resize:"vertical", lineHeight:"1.6", fontSize:"12px" }}
                placeholder={"ADBE\tLong\tBull Call Spread May'26 270/300\tEarnings play\nDELL\tLong\tCall options\tAI server demand"}
                onBlur={e => {
                  const lines = e.target.value.trim().split("\n").filter(Boolean);
                  if (!lines.length) return;
                  setPositions([...lines.map(l => { const [t="",d="",s="",n=""] = l.split("\t"); return { ticker:t.trim(), direction:d.trim(), structure:s.trim(), notes:n.trim() }; }), { ticker:"",direction:"",structure:"",notes:"" }]);
                  e.target.value = "";
                }}
              />
            </div>
            <button onClick={() => setTab("search")} style={{ marginTop:"24px", background:"#f0a500", color:"#0a0c10", border:"none", padding:"10px 24px", borderRadius:"3px", cursor:"pointer", fontSize:"12px", fontFamily:"'Courier New', monospace", letterSpacing:"2px", fontWeight:"bold" }}>→ GO TO SEARCH</button>
          </div>
        )}

        {/* ── SEARCH ── */}
        {tab === "search" && (
          <div style={{ flex:1, display:"flex", flexDirection:"column", overflow:"hidden" }}>

            {/* Controls */}
            <div style={{ padding:"18px 32px", borderBottom:"1px solid #1e2530", background:"#0d1117" }}>
              {/* Topic + button */}
              <div style={{ display:"flex", gap:"12px", alignItems:"center", marginBottom:"14px" }}>
                <input value={topic} onChange={e => setTopic(e.target.value)} onKeyDown={e => e.key==="Enter" && handleSearch()}
                  placeholder="Ticker or topic — e.g. ADBE, Adobe AI monetization"
                  style={{ ...IS, flex:1, fontSize:"14px", padding:"10px 16px", fontFamily:"'Courier New', monospace", letterSpacing:"0.5px" }}
                />
                <button onClick={handleSearch} disabled={loading || !topic.trim() || platforms.length===0} style={{
                  background:loading?"#1e2530":"#f0a500", color:loading?"#4a5568":"#0a0c10",
                  border:"none", padding:"10px 28px", borderRadius:"3px",
                  cursor:loading?"not-allowed":"pointer", fontSize:"12px",
                  fontFamily:"'Courier New', monospace", letterSpacing:"2px", fontWeight:"bold",
                  whiteSpace:"nowrap", transition:"all 0.15s",
                }}>{loading ? "SCANNING…" : "SCAN →"}</button>
              </div>

              {/* Platform toggles + Time range */}
              <div style={{ display:"flex", gap:"20px", alignItems:"center", flexWrap:"wrap" }}>
                <div style={{ display:"flex", gap:"6px", alignItems:"center" }}>
                  <span style={{ fontSize:"10px", color:"#4a5568", fontFamily:"'Courier New', monospace", letterSpacing:"1px", marginRight:"2px" }}>PLATFORMS</span>
                  {Object.entries(PLATFORM_META).map(([p, meta]) => {
                    const on = platforms.includes(p);
                    return (
                      <button key={p} onClick={() => togglePlatform(p)} style={{
                        padding:"5px 14px", borderRadius:"3px",
                        border:`1px solid ${on ? meta.color : "#2d3748"}`,
                        background:on ? `${meta.color}20` : "transparent",
                        color:on ? meta.color : "#4a5568",
                        cursor:"pointer", fontSize:"11px", fontFamily:"'Courier New', monospace",
                        letterSpacing:"1px", transition:"all 0.15s", fontWeight:on?"bold":"normal",
                      }}>
                        {on ? "✓ " : ""}{meta.short}
                      </button>
                    );
                  })}
                  {platforms.length===0 && <span style={{ fontSize:"11px", color:"#fc8181", fontFamily:"sans-serif", marginLeft:"4px" }}>Select at least one</span>}
                </div>

                <div style={{ width:"1px", height:"22px", background:"#2d3748" }} />

                <div style={{ display:"flex", gap:"6px", alignItems:"center" }}>
                  <span style={{ fontSize:"10px", color:"#4a5568", fontFamily:"'Courier New', monospace", letterSpacing:"1px", marginRight:"2px" }}>TIME RANGE</span>
                  {TIME_RANGES.map(tr => {
                    const on = days===tr.value;
                    return (
                      <button key={tr.value} onClick={() => setDays(tr.value)} style={{
                        padding:"5px 12px", borderRadius:"3px",
                        border:`1px solid ${on?"#f0a500":"#2d3748"}`,
                        background:on?"#f0a50018":"transparent",
                        color:on?"#f0a500":"#4a5568",
                        cursor:"pointer", fontSize:"11px", fontFamily:"'Courier New', monospace",
                        transition:"all 0.15s", fontWeight:on?"bold":"normal",
                      }}>{tr.label}</button>
                    );
                  })}
                </div>
              </div>
              {error && <div style={{ marginTop:"10px", color:"#fc8181", fontSize:"12px", fontFamily:"sans-serif" }}>⚠ {error}</div>}
            </div>

            {/* Loading */}
            {loading && (
              <div style={{ flex:1, display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", gap:"16px" }}>
                <div style={{ fontFamily:"'Courier New', monospace", color:"#f0a500", letterSpacing:"3px", fontSize:"12px" }}>SCANNING {platforms.join(" · ")} · LAST {days} DAYS</div>
                <div style={{ display:"flex", gap:"6px" }}>
                  {[0,1,2].map(i => <div key={i} style={{ width:"7px", height:"7px", borderRadius:"50%", background:"#f0a500", animation:`pulse 1.2s ${i*0.2}s infinite` }} />)}
                </div>
              </div>
            )}

            {/* Results */}
            {!loading && results.length > 0 && (
              <div style={{ flex:1, display:"flex", flexDirection:"column", overflow:"hidden" }}>
                {/* Filter bar */}
                <div style={{ padding:"9px 32px", borderBottom:"1px solid #1e2530", display:"flex", alignItems:"center", justifyContent:"space-between", background:"#0d1117" }}>
                  <div style={{ display:"flex", gap:"6px", alignItems:"center" }}>
                    <span style={{ fontSize:"10px", color:"#4a5568", fontFamily:"'Courier New', monospace", letterSpacing:"1px" }}>FILTER:</span>
                    {["All",...Object.keys(PLATFORM_META).filter(p => counts[p])].map(f => {
                      const on = filter===f;
                      return <button key={f} onClick={() => setFilter(f)} style={{ padding:"3px 10px", borderRadius:"2px", border:`1px solid ${on?"#f0a500":"#2d3748"}`, background:on?"#f0a50018":"transparent", color:on?"#f0a500":"#718096", cursor:"pointer", fontSize:"10px", fontFamily:"'Courier New', monospace" }}>
                        {f==="All" ? `ALL (${results.length})` : `${PLATFORM_META[f]?.short} (${counts[f]})`}
                      </button>;
                    })}
                  </div>
                  <button onClick={downloadCSV} style={{ ...BB, padding:"5px 16px" }}>↓ CSV</button>
                </div>

                {/* Table */}
                <div style={{ flex:1, overflowY:"auto", overflowX:"auto" }}>
                  <table style={{ width:"100%", borderCollapse:"collapse", minWidth:"1200px" }}>
                    <thead>
                      <tr style={{ background:"#0a0c10", position:"sticky", top:0, zIndex:10 }}>
                        {["PLATFORM","POST","DATE / AUTHOR","DRAFT COMMENT ✎","ALT COMMENT","ACTIONS"].map(h => (
                          <th key={h} style={{ padding:"10px 12px", fontSize:"10px", color:"#4a5568", fontFamily:"'Courier New', monospace", letterSpacing:"2px", fontWeight:"normal", textAlign:"left", borderBottom:"1px solid #1e2530", whiteSpace:"nowrap" }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {filtered.map((r, i) => {
                        const pm = PLATFORM_META[r.platform] || PLATFORM_META["Reddit"];
                        const rg = regen[i] || {};
                        return (
                          <tr key={i} style={{ borderBottom:"1px solid #141920", transition:"background 0.1s" }}
                            onMouseEnter={e => e.currentTarget.style.background="#0d1117"}
                            onMouseLeave={e => e.currentTarget.style.background="transparent"}
                          >
                            {/* Platform */}
                            <td style={{ padding:"14px 12px", verticalAlign:"top", width:"70px" }}>
                              <span style={{ background:`${pm.color}20`, color:pm.color, border:`1px solid ${pm.color}44`, padding:"2px 7px", borderRadius:"2px", fontSize:"10px", fontFamily:"'Courier New', monospace", letterSpacing:"1px" }}>{pm.short}</span>
                            </td>

                            {/* Post */}
                            <td style={{ padding:"14px 12px", verticalAlign:"top", width:"240px" }}>
                              <a href={isXUrl(r.url) ? cleanUrl(r.url, true) : cleanUrl(r.url)} target="_blank" rel="noreferrer"
                                style={{ color:"#e2e8f0", textDecoration:"none", fontSize:"13px", lineHeight:"1.4", display:"block", marginBottom:"5px" }}
                                onMouseEnter={e => e.target.style.color="#f0a500"}
                                onMouseLeave={e => e.target.style.color="#e2e8f0"}
                              >{r.title}</a>
                              <div style={{ fontSize:"11px", color:"#4a5568", fontFamily:"sans-serif", fontStyle:"italic", lineHeight:"1.4" }}>{r.summary}</div>
                            </td>

                            {/* Date / Author */}
                            <td style={{ padding:"14px 12px", verticalAlign:"top", width:"120px" }}>
                              <div style={{ fontSize:"11px", color:"#718096", fontFamily:"'Courier New', monospace", marginBottom:"3px" }}>{r.date}</div>
                              <div style={{ fontSize:"11px", color:"#4a5568", fontFamily:"'Courier New', monospace" }}>{r.author}</div>
                            </td>

                            {/* Editable comment */}
                            <td style={{ padding:"10px 12px", verticalAlign:"top", width:"290px" }}>
                              <EditableComment value={r.comment} onChange={val => updateComment(i, val)} />
                              <button onClick={() => copyText(`c${i}`, r.comment)} style={{
                                ...BB, marginTop:"6px",
                                background:copied[`c${i}`]?"#22543d":"transparent",
                                borderColor:copied[`c${i}`]?"#48bb78":"#2d3748",
                                color:copied[`c${i}`]?"#48bb78":"#718096",
                              }}>{copied[`c${i}`] ? "✓ COPIED" : "COPY"}</button>
                            </td>

                            {/* Alt comment */}
                            <td style={{ padding:"10px 12px", verticalAlign:"top", width:"290px" }}>
                              {!rg.text && !rg.loading && (
                                <button onClick={() => handleRegenerate(i)} style={{ ...BB, borderColor:"#f0a50044", color:"#f0a500", background:"#f0a50010" }}>⟳ GENERATE ALT</button>
                              )}
                              {rg.loading && (
                                <div style={{ display:"flex", alignItems:"center", gap:"8px", padding:"4px 0" }}>
                                  <div style={{ width:"12px", height:"12px", borderRadius:"50%", border:"2px solid #f0a500", borderTopColor:"transparent", animation:"spin 0.8s linear infinite" }} />
                                  <span style={{ fontSize:"11px", color:"#4a5568", fontFamily:"'Courier New', monospace" }}>generating…</span>
                                </div>
                              )}
                              {rg.text && !rg.loading && (
                                <>
                                  <div style={{ fontSize:"12px", color:"#a0aec0", lineHeight:"1.6", fontFamily:"Georgia, serif", fontStyle:"italic", marginBottom:"6px" }}>{rg.text}</div>
                                  <div style={{ display:"flex", gap:"6px", flexWrap:"wrap" }}>
                                    <button onClick={() => copyRegen(i)} style={{ ...BB, background:rg.copied?"#22543d":"transparent", borderColor:rg.copied?"#48bb78":"#2d3748", color:rg.copied?"#48bb78":"#718096" }}>{rg.copied?"✓ COPIED":"COPY"}</button>
                                    <button onClick={() => handleRegenerate(i)} style={{ ...BB, color:"#4a5568" }}>⟳ NEW</button>
                                  </div>
                                </>
                              )}
                            </td>

                            {/* Actions */}
                            <td style={{ padding:"14px 12px", verticalAlign:"top", width:"150px" }}>
                              <div style={{ display:"flex", flexDirection:"column", gap:"6px" }}>

                                {isXUrl(r.url) ? (<>
                                  {/* X: offer both Nitter (no login) and direct x.com link */}
                                  <a href={cleanUrl(r.url, true)} target="_blank" rel="noreferrer"
                                    title="View without login via Nitter mirror"
                                    style={{ ...BB, display:"inline-block", textDecoration:"none", textAlign:"center", color:"#1d9bf0", borderColor:"#1d9bf044", fontSize:"10px" }}>↗ VIEW (NITTER)</a>
                                  <a href={cleanUrl(r.url, false)} target="_blank" rel="noreferrer"
                                    title="Open on X directly (login required)"
                                    style={{ ...BB, display:"inline-block", textDecoration:"none", textAlign:"center", color:"#4a5568", fontSize:"10px" }}>↗ X.COM ⚠ LOGIN</a>
                                  <div style={{ fontSize:"9px", color:"#4a5568", fontFamily:"sans-serif", lineHeight:"1.3", fontStyle:"italic" }}>Nitter = X mirror, no login needed</div>
                                </>) : cleanUrl(r.url) ? (
                                  <a href={cleanUrl(r.url)} target="_blank" rel="noreferrer"
                                    style={{ ...BB, display:"inline-block", textDecoration:"none", textAlign:"center", color:"#718096", fontSize:"10px" }}>↗ OPEN</a>
                                ) : (
                                  <span style={{ ...BB, display:"inline-block", textAlign:"center", color:"#2d3748", fontSize:"10px", cursor:"not-allowed" }}>NO URL</span>
                                )}

                                <button onClick={() => copyUrl(`u${i}`, r.url)} style={{
                                  ...BB,
                                  background: copied[`u${i}`] ? "#22543d" : "transparent",
                                  borderColor: copied[`u${i}`] ? "#48bb78" : "#2d3748",
                                  color: copied[`u${i}`] ? "#48bb78" : "#718096",
                                }}>{copied[`u${i}`] ? "✓ URL COPIED" : "COPY URL"}</button>

                                {r.type && r.platform === "Substack" && (
                                  <span style={{ fontSize:"9px", color: r.type==="note" ? "#ff6719" : "#4a5568", fontFamily:"'Courier New', monospace", letterSpacing:"1px", textTransform:"uppercase" }}>
                                    {r.type === "note" ? "📝 NOTE" : "📄 POST"}
                                  </span>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Empty state */}
            {!loading && results.length===0 && !error && (
              <div style={{ flex:1, display:"flex", alignItems:"center", justifyContent:"center", flexDirection:"column", gap:"10px" }}>
                <div style={{ fontSize:"11px", color:"#2d3748", fontFamily:"'Courier New', monospace", letterSpacing:"3px" }}>ENTER A TICKER OR TOPIC TO BEGIN</div>
                <div style={{ fontSize:"12px", color:"#2d3748", fontFamily:"Georgia, serif", fontStyle:"italic" }}>Comments tailored to your profile →</div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
