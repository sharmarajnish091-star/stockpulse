import { useState, useMemo, useEffect, useRef, useCallback } from "react";
import {
  LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  Legend, ResponsiveContainer, Area, AreaChart, ComposedChart,
} from "recharts";
import {
  Search, TrendingUp, TrendingDown, BarChart3, Activity,
  ArrowUpRight, ArrowDownRight, Building2, IndianRupee,
  Target, Zap, Eye, Loader2, Wifi, WifiOff,
  RefreshCw, Gift, Briefcase, Star, StarOff, AlertTriangle,
  CheckCircle, XCircle, Filter, ArrowUp, ArrowDown, Plus, Trash2, Bell,
} from "lucide-react";

const API_BASE = import.meta.env.VITE_API_URL || "";
const pct = (n) => (n !== undefined && n !== null ? `${n > 0 ? "+" : ""}${Number(n).toFixed(2)}%` : "—");

// ─── WATCHLIST (localStorage) ───────────────────────────────────────────────
function loadWatchlist() {
  try { return JSON.parse(localStorage.getItem("sp_watchlist") || "[]"); } catch { return []; }
}
function saveWatchlist(list) { localStorage.setItem("sp_watchlist", JSON.stringify(list)); }
function isInWatchlist(scripCode) { return loadWatchlist().some((w) => w.scripCode === scripCode); }
function addToWatchlist(item) {
  const list = loadWatchlist().filter((w) => w.scripCode !== item.scripCode);
  list.unshift({ scripCode: item.scripCode, symbol: item.symbol, companyName: item.companyName, buyPrice: item.buyPrice || null, addedAt: Date.now() });
  saveWatchlist(list);
}
function removeFromWatchlist(scripCode) { saveWatchlist(loadWatchlist().filter((w) => w.scripCode !== scripCode)); }
function updateWatchlistBuyPrice(scripCode, buyPrice) {
  const list = loadWatchlist().map((w) => w.scripCode === scripCode ? { ...w, buyPrice } : w);
  saveWatchlist(list);
}

// ─── API HOOK ───────────────────────────────────────────────────────────────
function useApi(url, deps = []) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const fetchData = useCallback(async () => {
    if (!url) return;
    setLoading(true); setError(null);
    try {
      const res = await fetch(url);
      const json = await res.json();
      if (json.status === "error") throw new Error(json.message);
      setData(json);
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  }, [url]);
  useEffect(() => { fetchData(); }, [fetchData, ...deps]);
  return { data, loading, error, refetch: fetchData };
}

// ─── SHARED UI ──────────────────────────────────────────────────────────────
function Spinner({ size = 20 }) { return <Loader2 size={size} style={{ animation: "spin 1s linear infinite", color: "#6366f1" }} />; }

function ErrorBox({ message, onRetry }) {
  return (
    <div style={{ background: "#1e1e2e", border: "1px solid #ef4444", borderRadius: 12, padding: 20, textAlign: "center" }}>
      <WifiOff size={24} color="#ef4444" style={{ marginBottom: 8 }} />
      <div style={{ color: "#ef4444", fontSize: 14, marginBottom: 4 }}>Failed to load data</div>
      <div style={{ color: "#64748b", fontSize: 12, marginBottom: 12 }}>{message}</div>
      {onRetry && <button onClick={onRetry} style={{ background: "#6366f1", color: "#fff", border: "none", borderRadius: 6, padding: "6px 16px", cursor: "pointer", fontSize: 12 }}><RefreshCw size={12} style={{ marginRight: 4, verticalAlign: "middle" }} /> Retry</button>}
    </div>
  );
}

function MetricCard({ label, value, sub, icon: Icon, trend }) {
  return (
    <div style={{ background: "#1e1e2e", borderRadius: 12, padding: "16px 20px", border: "1px solid #2e2e3e", flex: "1 1 180px", minWidth: 150 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
        <span style={{ color: "#94a3b8", fontSize: 11, fontWeight: 500, textTransform: "uppercase", letterSpacing: "0.05em" }}>{label}</span>
        {Icon && <Icon size={14} color="#64748b" />}
      </div>
      <div style={{ fontSize: 20, fontWeight: 700, color: "#e2e8f0" }}>{value}</div>
      {sub && <div style={{ fontSize: 11, marginTop: 4, color: trend === "up" ? "#22c55e" : trend === "down" ? "#ef4444" : "#94a3b8", display: "flex", alignItems: "center", gap: 4 }}>
        {trend === "up" && <ArrowUpRight size={11} />}{trend === "down" && <ArrowDownRight size={11} />}{sub}
      </div>}
    </div>
  );
}

function Badge({ children, color = "#6366f1" }) {
  return <span style={{ display: "inline-flex", fontSize: 11, fontWeight: 600, padding: "3px 10px", borderRadius: 20, background: `${color}22`, color }}>{children}</span>;
}

function TabButton({ active, onClick, children, icon: Icon, count }) {
  return (
    <button onClick={onClick} style={{
      display: "flex", alignItems: "center", gap: 6, padding: "10px 18px", border: "none", borderRadius: 8,
      background: active ? "#6366f1" : "transparent", color: active ? "#fff" : "#94a3b8",
      cursor: "pointer", fontSize: 13, fontWeight: active ? 600 : 400, transition: "all 0.2s", position: "relative",
    }}>
      {Icon && <Icon size={15} />} {children}
      {count > 0 && <span style={{ background: "#ef4444", color: "#fff", fontSize: 10, fontWeight: 700, padding: "1px 6px", borderRadius: 10, marginLeft: 2 }}>{count}</span>}
    </button>
  );
}

function SignalBadge({ type, strength }) {
  const bg = type === "BUY" ? "#22c55e" : "#ef4444";
  return <span style={{ fontSize: 10, fontWeight: 700, padding: "2px 8px", borderRadius: 4, background: `${bg}22`, color: bg, border: `1px solid ${bg}44`, letterSpacing: "0.05em" }}>{type}{strength === "strong" ? " ★" : ""}</span>;
}

// ─── SEARCH BAR ─────────────────────────────────────────────────────────────
function SearchBar({ onSelect }) {
  const [query, setQuery] = useState(""); const [results, setResults] = useState([]); const [open, setOpen] = useState(false); const [searching, setSearching] = useState(false);
  const ref = useRef(); const debounceRef = useRef();
  useEffect(() => { const h = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); }; document.addEventListener("mousedown", h); return () => document.removeEventListener("mousedown", h); }, []);
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (!query.trim() || query.length < 2) { setResults([]); return; }
    debounceRef.current = setTimeout(async () => {
      setSearching(true);
      try { const res = await fetch(`${API_BASE}/api/search?q=${encodeURIComponent(query)}`); const json = await res.json(); if (json.status === "success") { setResults(json.results || []); setOpen(true); } } catch {} finally { setSearching(false); }
    }, 500);
  }, [query]);
  return (
    <div ref={ref} style={{ position: "relative", width: "100%", maxWidth: 440 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, background: "#1e1e2e", border: "1px solid #2e2e3e", borderRadius: 10, padding: "8px 14px" }}>
        {searching ? <Spinner size={16} /> : <Search size={16} color="#64748b" />}
        <input value={query} onChange={(e) => setQuery(e.target.value)} onFocus={() => results.length > 0 && setOpen(true)}
          placeholder="Search company (e.g. RELIANCE, TCS)" style={{ flex: 1, border: "none", outline: "none", background: "transparent", color: "#e2e8f0", fontSize: 14 }} />
      </div>
      {open && results.length > 0 && (
        <div style={{ position: "absolute", top: "100%", left: 0, right: 0, marginTop: 4, background: "#1e1e2e", border: "1px solid #2e2e3e", borderRadius: 10, overflow: "hidden", zIndex: 100, boxShadow: "0 8px 32px rgba(0,0,0,0.4)", maxHeight: 360, overflowY: "auto" }}>
          {results.map((c) => (
            <div key={c.scripCode} onClick={() => { onSelect(c.scripCode, c.companyName, c.symbol); setQuery(""); setOpen(false); }}
              style={{ padding: "10px 14px", cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid #2e2e3e" }}
              onMouseEnter={(e) => (e.currentTarget.style.background = "#2e2e3e")} onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}>
              <div><div style={{ color: "#e2e8f0", fontWeight: 600, fontSize: 13 }}>{c.companyName}</div><div style={{ color: "#64748b", fontSize: 11 }}>{c.symbol} · {c.scripCode}</div></div>
              <div style={{ textAlign: "right" }}>{c.lastPrice && <div style={{ fontSize: 12, color: c.pChange >= 0 ? "#22c55e" : "#ef4444" }}>₹{c.lastPrice} ({pct(c.pChange)})</div>}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── HEALTH REPORT TAB ──────────────────────────────────────────────────────
function HealthReport({ scripCode, onAddWatchlist }) {
  const { data: stockData, loading, error, refetch } = useApi(`${API_BASE}/api/stock/${scripCode}`);
  const { data: actionsData } = useApi(`${API_BASE}/api/stock/${scripCode}/actions`);
  const { data: histData } = useApi(`${API_BASE}/api/stock/${scripCode}/historical`);
  const { data: indData } = useApi(`${API_BASE}/api/stock/${scripCode}/indicators`);
  const [inWL, setInWL] = useState(isInWatchlist(scripCode));
  useEffect(() => { setInWL(isInWatchlist(scripCode)); }, [scripCode]);

  if (loading) return <div style={{ textAlign: "center", padding: 60 }}><Spinner size={32} /><div style={{ color: "#64748b", marginTop: 12 }}>Loading from BSE...</div></div>;
  if (error) return <ErrorBox message={error} onRetry={refetch} />;
  const d = stockData?.data; if (!d) return null;
  const price = d.priceInfo || {}, weekHL = d.weekHighLow || {};
  const indicators = indData?.data?.indicators || {};
  const signals = indData?.data?.signals || [];
  const chartWithIndicators = indData?.data?.chart || [];
  const actions = actionsData?.data || [];
  const priceHistory = histData?.data?.priceHistory || [];
  const miniChart = priceHistory.slice(-60).map((p) => ({ date: (p.dttm || "").replace(/ 00:00:00/, ""), price: parseFloat(p.vale1) || 0 })).filter((p) => p.price > 0);

  const toggleWL = () => {
    if (inWL) { removeFromWatchlist(scripCode); setInWL(false); }
    else { addToWatchlist({ scripCode, symbol: d.companyName?.split(" ")[0] || scripCode, companyName: d.companyName }); setInWL(true); if (onAddWatchlist) onAddWatchlist(); }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6, color: "#22c55e", fontSize: 11 }}><Wifi size={12} /> Live data from BSE India</div>
        <button onClick={toggleWL} style={{ display: "flex", alignItems: "center", gap: 6, background: inWL ? "#f59e0b22" : "#1e1e2e", border: `1px solid ${inWL ? "#f59e0b" : "#2e2e3e"}`, borderRadius: 8, padding: "6px 14px", cursor: "pointer", color: inWL ? "#f59e0b" : "#94a3b8", fontSize: 12, fontWeight: 600 }}>
          {inWL ? <Star size={14} fill="#f59e0b" /> : <StarOff size={14} />} {inWL ? "In Watchlist" : "Add to Watchlist"}
        </button>
      </div>

      {/* Active Signals */}
      {signals.length > 0 && (
        <div style={{ background: "#1e1e2e", borderRadius: 12, padding: 16, border: "1px solid #2e2e3e" }}>
          <h3 style={{ color: "#e2e8f0", fontSize: 14, fontWeight: 600, marginBottom: 12, display: "flex", alignItems: "center", gap: 8 }}><Zap size={16} color="#f59e0b" /> Active Trading Signals</h3>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {signals.map((s, i) => (
              <div key={i} style={{ background: s.type === "BUY" ? "#22c55e11" : "#ef444411", border: `1px solid ${s.type === "BUY" ? "#22c55e33" : "#ef444433"}`, borderRadius: 8, padding: "8px 12px", flex: "1 1 280px", minWidth: 260 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                  <span style={{ color: "#e2e8f0", fontWeight: 600, fontSize: 13 }}>{s.signal}</span>
                  <SignalBadge type={s.type} strength={s.strength} />
                </div>
                <div style={{ color: "#94a3b8", fontSize: 11 }}>{s.detail}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Technical Indicators */}
      {indicators.rsi && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
          <MetricCard label="RSI (14)" value={indicators.rsi} sub={parseFloat(indicators.rsi) < 30 ? "Oversold" : parseFloat(indicators.rsi) > 70 ? "Overbought" : "Normal"} icon={Activity} trend={parseFloat(indicators.rsi) < 30 ? "up" : parseFloat(indicators.rsi) > 70 ? "down" : undefined} />
          <MetricCard label="SMA 20" value={indicators.sma20 ? `₹${parseFloat(indicators.sma20).toFixed(0)}` : "—"} sub={price.lastPrice > parseFloat(indicators.sma20) ? "Price above" : "Price below"} icon={TrendingUp} trend={price.lastPrice > parseFloat(indicators.sma20) ? "up" : "down"} />
          <MetricCard label="SMA 50" value={indicators.sma50 ? `₹${parseFloat(indicators.sma50).toFixed(0)}` : "—"} sub={price.lastPrice > parseFloat(indicators.sma50) ? "Price above" : "Price below"} icon={TrendingUp} trend={price.lastPrice > parseFloat(indicators.sma50) ? "up" : "down"} />
          <MetricCard label="MACD" value={indicators.macd || "—"} sub={parseFloat(indicators.macdHistogram) > 0 ? "Bullish" : "Bearish"} icon={BarChart3} trend={parseFloat(indicators.macdHistogram) > 0 ? "up" : "down"} />
          <MetricCard label="Trend" value={indicators.trend ? indicators.trend.charAt(0).toUpperCase() + indicators.trend.slice(1) : "—"} icon={Target} trend={indicators.trend === "bullish" ? "up" : indicators.trend === "bearish" ? "down" : undefined} />
          <MetricCard label="Avg Volume (20d)" value={indicators.avgVolume20 ? indicators.avgVolume20.toLocaleString("en-IN") : "—"} icon={BarChart3} />
        </div>
      )}

      {/* Price Metrics */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
        <MetricCard label="Day High" value={price.high ? `₹${price.high.toLocaleString("en-IN")}` : "—"} icon={TrendingUp} />
        <MetricCard label="Day Low" value={price.low ? `₹${price.low.toLocaleString("en-IN")}` : "—"} icon={TrendingDown} />
        <MetricCard label="Prev Close" value={price.previousClose ? `₹${price.previousClose.toLocaleString("en-IN")}` : "—"} icon={BarChart3} />
        <MetricCard label="Volume" value={price.volume ? price.volume.toLocaleString("en-IN") : "—"} icon={BarChart3} />
        <MetricCard label="Market Cap" value={d.marketCap || "—"} icon={Target} />
        <MetricCard label="Face Value" value={d.faceValue ? `₹${d.faceValue}` : "—"} icon={IndianRupee} />
      </div>

      {/* 52-Week Range */}
      {weekHL.high && weekHL.low && price.lastPrice && (
        <div style={{ background: "#1e1e2e", borderRadius: 12, padding: 16, border: "1px solid #2e2e3e" }}>
          <h3 style={{ color: "#e2e8f0", fontSize: 13, fontWeight: 600, marginBottom: 12 }}>52-Week Price Range</h3>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span style={{ color: "#ef4444", fontSize: 12, fontWeight: 600 }}>₹{weekHL.low.toLocaleString("en-IN")}</span>
            <div style={{ flex: 1, position: "relative", height: 6, background: "#2e2e3e", borderRadius: 3 }}>
              <div style={{ position: "absolute", left: 0, top: 0, height: "100%", borderRadius: 3, background: "linear-gradient(90deg, #ef4444, #f59e0b, #22c55e)", width: `${Math.min(100, Math.max(0, ((price.lastPrice - weekHL.low) / (weekHL.high - weekHL.low)) * 100))}%` }} />
              <div style={{ position: "absolute", top: -5, width: 4, height: 16, background: "#fff", borderRadius: 2, left: `${Math.min(100, Math.max(0, ((price.lastPrice - weekHL.low) / (weekHL.high - weekHL.low)) * 100))}%`, transform: "translateX(-2px)" }} />
            </div>
            <span style={{ color: "#22c55e", fontSize: 12, fontWeight: 600 }}>₹{weekHL.high.toLocaleString("en-IN")}</span>
          </div>
        </div>
      )}

      {/* Price Chart with SMA overlay */}
      {chartWithIndicators.length > 5 ? (
        <div style={{ background: "#1e1e2e", borderRadius: 12, padding: 16, border: "1px solid #2e2e3e" }}>
          <h3 style={{ color: "#e2e8f0", fontSize: 13, fontWeight: 600, marginBottom: 12 }}>Price with Moving Averages</h3>
          <div style={{ height: 260 }}>
            <ResponsiveContainer>
              <ComposedChart data={chartWithIndicators.map(p => ({ ...p, date: (p.date || "").replace(/ 00:00:00/, "").replace(/\w+ /, ""), sma20: p.sma20 ? parseFloat(p.sma20) : null, sma50: p.sma50 ? parseFloat(p.sma50) : null }))}>
                <CartesianGrid strokeDasharray="3 3" stroke="#2e2e3e" />
                <XAxis dataKey="date" tick={{ fill: "#64748b", fontSize: 9 }} axisLine={false} tickLine={false} interval={Math.floor(chartWithIndicators.length / 6)} />
                <YAxis tick={{ fill: "#64748b", fontSize: 10 }} axisLine={false} tickLine={false} domain={["auto", "auto"]} />
                <Tooltip contentStyle={{ background: "#1e1e2e", border: "1px solid #2e2e3e", borderRadius: 8, color: "#e2e8f0", fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Area type="monotone" dataKey="price" name="Price" stroke="#6366f1" fill="#6366f118" strokeWidth={2} />
                <Line type="monotone" dataKey="sma20" name="SMA 20" stroke="#f59e0b" strokeWidth={1.5} dot={false} strokeDasharray="4 2" />
                <Line type="monotone" dataKey="sma50" name="SMA 50" stroke="#22c55e" strokeWidth={1.5} dot={false} strokeDasharray="4 2" />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      ) : miniChart.length > 5 && (
        <div style={{ background: "#1e1e2e", borderRadius: 12, padding: 16, border: "1px solid #2e2e3e" }}>
          <h3 style={{ color: "#e2e8f0", fontSize: 13, fontWeight: 600, marginBottom: 12 }}>12-Month Price Trend</h3>
          <div style={{ height: 220 }}>
            <ResponsiveContainer>
              <AreaChart data={miniChart}>
                <CartesianGrid strokeDasharray="3 3" stroke="#2e2e3e" />
                <XAxis dataKey="date" tick={{ fill: "#64748b", fontSize: 9 }} axisLine={false} tickLine={false} interval={Math.floor(miniChart.length / 6)} />
                <YAxis tick={{ fill: "#64748b", fontSize: 10 }} axisLine={false} tickLine={false} domain={["auto", "auto"]} />
                <Tooltip contentStyle={{ background: "#1e1e2e", border: "1px solid #2e2e3e", borderRadius: 8, color: "#e2e8f0" }} />
                <Area type="monotone" dataKey="price" stroke="#6366f1" fill="#6366f122" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Corporate Actions */}
      {actions.length > 0 && (
        <div style={{ background: "#1e1e2e", borderRadius: 12, padding: 16, border: "1px solid #2e2e3e" }}>
          <h3 style={{ color: "#f59e0b", fontSize: 13, fontWeight: 600, marginBottom: 10, display: "flex", alignItems: "center", gap: 8 }}><Gift size={14} /> Corporate Actions</h3>
          {actions.slice(0, 6).map((ca, i) => (
            <div key={i} style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderBottom: i < 5 ? "1px solid #2e2e3e" : "none", fontSize: 12 }}>
              <span style={{ color: "#94a3b8" }}>{ca.Purpose || "—"}</span>
              <span style={{ color: "#64748b", whiteSpace: "nowrap", marginLeft: 12 }}>{ca.Ex_date || ca.exdate || "—"}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── QUARTERLY RESULTS TAB ─────────────────────────────────────────────────
function QuarterlyResults({ scripCode }) {
  const { data: resultsData, loading, error, refetch } = useApi(`${API_BASE}/api/stock/${scripCode}/results`);
  if (loading) return <div style={{ textAlign: "center", padding: 60 }}><Spinner size={32} /></div>;
  if (error) return <ErrorBox message={error} onRetry={refetch} />;
  const rd = resultsData?.data || {}; const resultsCr = rd.resultsCr || []; const periods = rd.periods || []; const currencyUnit = rd.currencyUnit || "Crores";
  if (resultsCr.length === 0) return <div style={{ color: "#64748b", textAlign: "center", padding: 40 }}>No results available</div>;
  const findRow = (kw) => resultsCr.find((r) => (r.title || "").toLowerCase().includes(kw));
  const revenueRow = findRow("revenue") || findRow("income") || findRow("sales");
  const patRow = findRow("net profit") || findRow("profit after");
  const epsRow = findRow("eps") || findRow("earning");
  const chartData = periods.map((period, i) => ({ quarter: period, revenue: parseFloat(revenueRow?.[`v${i+1}`]?.replace(/,/g, "")) || 0, pat: parseFloat(patRow?.[`v${i+1}`]?.replace(/,/g, "")) || 0, eps: parseFloat(epsRow?.[`v${i+1}`]?.replace(/,/g, "")) || 0 })).reverse();
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
        {chartData.length > 0 && (
          <div style={{ background: "#1e1e2e", borderRadius: 12, padding: 16, border: "1px solid #2e2e3e", flex: "1 1 380px" }}>
            <h3 style={{ color: "#e2e8f0", fontSize: 13, fontWeight: 600, marginBottom: 12 }}>Revenue & Net Profit (₹ {currencyUnit})</h3>
            <div style={{ height: 260 }}><ResponsiveContainer><BarChart data={chartData} barGap={4}>
              <CartesianGrid strokeDasharray="3 3" stroke="#2e2e3e" /><XAxis dataKey="quarter" tick={{ fill: "#64748b", fontSize: 9 }} axisLine={false} tickLine={false} angle={-15} textAnchor="end" height={50} />
              <YAxis tick={{ fill: "#64748b", fontSize: 10 }} axisLine={false} tickLine={false} /><Tooltip contentStyle={{ background: "#1e1e2e", border: "1px solid #2e2e3e", borderRadius: 8, color: "#e2e8f0" }} /><Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="revenue" name="Revenue" fill="#6366f1" radius={[4,4,0,0]} /><Bar dataKey="pat" name="Net Profit" fill="#22c55e" radius={[4,4,0,0]} />
            </BarChart></ResponsiveContainer></div>
          </div>
        )}
        {chartData.some(d => d.eps !== 0) && (
          <div style={{ background: "#1e1e2e", borderRadius: 12, padding: 16, border: "1px solid #2e2e3e", flex: "1 1 380px" }}>
            <h3 style={{ color: "#e2e8f0", fontSize: 13, fontWeight: 600, marginBottom: 12 }}>EPS Trend (₹)</h3>
            <div style={{ height: 260 }}><ResponsiveContainer><AreaChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#2e2e3e" /><XAxis dataKey="quarter" tick={{ fill: "#64748b", fontSize: 9 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: "#64748b", fontSize: 10 }} axisLine={false} tickLine={false} /><Tooltip contentStyle={{ background: "#1e1e2e", border: "1px solid #2e2e3e", borderRadius: 8, color: "#e2e8f0" }} />
              <Area type="monotone" dataKey="eps" name="EPS" stroke="#6366f1" fill="#6366f122" strokeWidth={2} dot={{ r: 3, fill: "#6366f1" }} />
            </AreaChart></ResponsiveContainer></div>
          </div>
        )}
      </div>
      <div style={{ background: "#1e1e2e", borderRadius: 12, border: "1px solid #2e2e3e", overflow: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
          <thead><tr style={{ borderBottom: "1px solid #2e2e3e" }}>
            <th style={{ padding: "8px 12px", textAlign: "left", color: "#64748b", fontSize: 10, textTransform: "uppercase" }}>Particulars</th>
            {periods.map(p => <th key={p} style={{ padding: "8px 12px", textAlign: "right", color: "#64748b", fontSize: 10, whiteSpace: "nowrap" }}>{p}</th>)}
          </tr></thead>
          <tbody>{resultsCr.map((row, i) => (
            <tr key={i} style={{ borderBottom: "1px solid #2e2e3e" }}>
              <td style={{ padding: "8px 12px", color: "#e2e8f0", fontWeight: (row.title||"").toLowerCase().includes("profit") || (row.title||"").toLowerCase().includes("revenue") ? 600 : 400 }}>{row.title || "—"}</td>
              {[1,2,3].map(v => <td key={v} style={{ padding: "8px 12px", textAlign: "right", color: parseFloat(row[`v${v}`]) < 0 ? "#ef4444" : "#e2e8f0" }}>{row[`v${v}`] || "—"}</td>)}
            </tr>
          ))}</tbody>
        </table>
      </div>
    </div>
  );
}

// ─── WATCHLIST TAB ──────────────────────────────────────────────────────────
function WatchlistTab({ onSelect }) {
  const [watchlist, setWatchlist] = useState(loadWatchlist());
  const [prices, setPrices] = useState({});
  const [loadingPrices, setLoadingPrices] = useState(false);
  const [editBuy, setEditBuy] = useState(null);

  const fetchPrices = useCallback(async () => {
    if (watchlist.length === 0) return;
    setLoadingPrices(true);
    const p = {};
    for (const w of watchlist) {
      try {
        const res = await fetch(`${API_BASE}/api/stock/${w.scripCode}`);
        const json = await res.json();
        if (json.data?.priceInfo) p[w.scripCode] = json.data.priceInfo;
      } catch {}
    }
    setPrices(p);
    setLoadingPrices(false);
  }, [watchlist.length]);

  useEffect(() => { fetchPrices(); }, [fetchPrices]);

  const handleRemove = (code) => { removeFromWatchlist(code); setWatchlist(loadWatchlist()); };
  const handleSetBuy = (code, price) => { updateWatchlistBuyPrice(code, price); setWatchlist(loadWatchlist()); setEditBuy(null); };

  if (watchlist.length === 0) return (
    <div style={{ textAlign: "center", padding: 60 }}>
      <Star size={40} color="#2e2e3e" style={{ marginBottom: 12 }} />
      <div style={{ color: "#64748b", fontSize: 15, marginBottom: 8 }}>Your watchlist is empty</div>
      <div style={{ color: "#4e4e5e", fontSize: 13 }}>Search for a company and click "Add to Watchlist" to start tracking</div>
    </div>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ color: "#94a3b8", fontSize: 12 }}>{watchlist.length} stock{watchlist.length > 1 ? "s" : ""} tracked</div>
        <button onClick={fetchPrices} style={{ background: "#1e1e2e", border: "1px solid #2e2e3e", borderRadius: 6, padding: "4px 12px", cursor: "pointer", color: "#94a3b8", fontSize: 11, display: "flex", alignItems: "center", gap: 4 }}>
          {loadingPrices ? <Spinner size={12} /> : <RefreshCw size={12} />} Refresh
        </button>
      </div>
      {watchlist.map((w) => {
        const p = prices[w.scripCode];
        const pnl = w.buyPrice && p?.lastPrice ? ((p.lastPrice - w.buyPrice) / w.buyPrice * 100) : null;
        return (
          <div key={w.scripCode} style={{ background: "#1e1e2e", borderRadius: 10, padding: "12px 16px", border: "1px solid #2e2e3e", display: "flex", justifyContent: "space-between", alignItems: "center", cursor: "pointer" }}
            onClick={() => onSelect(w.scripCode, w.companyName, w.symbol)}>
            <div style={{ flex: 1 }}>
              <div style={{ color: "#e2e8f0", fontWeight: 600, fontSize: 14 }}>{w.companyName || w.scripCode}</div>
              <div style={{ color: "#64748b", fontSize: 11, marginTop: 2 }}>{w.symbol} · BSE: {w.scripCode}</div>
              {w.buyPrice && <div style={{ color: "#94a3b8", fontSize: 11, marginTop: 2 }}>Buy: ₹{w.buyPrice}</div>}
            </div>
            <div style={{ textAlign: "right", marginRight: 12 }}>
              {p ? (
                <>
                  <div style={{ color: "#e2e8f0", fontWeight: 700, fontSize: 16 }}>₹{p.lastPrice?.toLocaleString("en-IN")}</div>
                  <div style={{ color: p.pChange >= 0 ? "#22c55e" : "#ef4444", fontSize: 12 }}>{pct(p.pChange)}</div>
                  {pnl !== null && <div style={{ color: pnl >= 0 ? "#22c55e" : "#ef4444", fontSize: 11, fontWeight: 600, marginTop: 2 }}>P&L: {pnl >= 0 ? "+" : ""}{pnl.toFixed(2)}%</div>}
                </>
              ) : <Spinner size={14} />}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }} onClick={(e) => e.stopPropagation()}>
              <button onClick={() => setEditBuy(editBuy === w.scripCode ? null : w.scripCode)} style={{ background: "none", border: "1px solid #2e2e3e", borderRadius: 4, padding: "2px 6px", cursor: "pointer", color: "#64748b", fontSize: 10 }}>₹ Buy</button>
              <button onClick={() => handleRemove(w.scripCode)} style={{ background: "none", border: "1px solid #ef444433", borderRadius: 4, padding: "2px 6px", cursor: "pointer", color: "#ef4444", fontSize: 10 }}><Trash2 size={10} /></button>
            </div>
            {editBuy === w.scripCode && (
              <div onClick={(e) => e.stopPropagation()} style={{ position: "absolute", right: 60, background: "#2e2e3e", borderRadius: 8, padding: 8, zIndex: 10 }}>
                <input type="number" placeholder="Buy price" defaultValue={w.buyPrice || ""} onKeyDown={(e) => { if (e.key === "Enter") handleSetBuy(w.scripCode, parseFloat(e.target.value)); }}
                  style={{ width: 100, background: "#1e1e2e", border: "1px solid #3e3e4e", borderRadius: 4, padding: "4px 8px", color: "#e2e8f0", fontSize: 12, outline: "none" }} autoFocus />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ─── SIGNALS DASHBOARD ─────────────────────────────────────────────────────
function SignalsDashboard({ onSelect }) {
  const [watchlist] = useState(loadWatchlist());
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [scanned, setScanned] = useState(false);

  const scanSignals = async () => {
    if (watchlist.length === 0) return;
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/batch-signals`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scripCodes: watchlist.map(w => w.scripCode) }),
      });
      const json = await res.json();
      setResults(json.data || []);
    } catch (e) { console.error(e); }
    setLoading(false);
    setScanned(true);
  };

  useEffect(() => { if (watchlist.length > 0) scanSignals(); }, []);

  const withSignals = results.filter(r => r.signals && r.signals.length > 0);
  const buySignals = withSignals.filter(r => r.signals.some(s => s.type === "BUY"));
  const sellSignals = withSignals.filter(r => r.signals.some(s => s.type === "SELL"));

  if (watchlist.length === 0) return (
    <div style={{ textAlign: "center", padding: 60 }}>
      <Bell size={40} color="#2e2e3e" style={{ marginBottom: 12 }} />
      <div style={{ color: "#64748b", fontSize: 15, marginBottom: 8 }}>Add stocks to your watchlist first</div>
      <div style={{ color: "#4e4e5e", fontSize: 13 }}>Signals are scanned across your watchlist stocks</div>
    </div>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div>
          <div style={{ color: "#e2e8f0", fontSize: 16, fontWeight: 700 }}>Trading Radar</div>
          <div style={{ color: "#64748b", fontSize: 12 }}>Scanning {watchlist.length} stock{watchlist.length > 1 ? "s" : ""} for buy/sell signals</div>
        </div>
        <button onClick={scanSignals} disabled={loading} style={{ background: "#6366f1", color: "#fff", border: "none", borderRadius: 8, padding: "8px 16px", cursor: "pointer", fontSize: 12, fontWeight: 600, opacity: loading ? 0.6 : 1, display: "flex", alignItems: "center", gap: 6 }}>
          {loading ? <Spinner size={14} /> : <RefreshCw size={14} />} {loading ? "Scanning..." : "Scan Now"}
        </button>
      </div>

      {scanned && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
          <MetricCard label="Stocks Scanned" value={results.length} icon={Eye} />
          <MetricCard label="With Signals" value={withSignals.length} icon={Zap} />
          <MetricCard label="Buy Signals" value={buySignals.length} icon={ArrowUp} trend="up" />
          <MetricCard label="Sell Signals" value={sellSignals.length} icon={ArrowDown} trend="down" />
        </div>
      )}

      {loading && <div style={{ textAlign: "center", padding: 40 }}><Spinner size={28} /><div style={{ color: "#64748b", marginTop: 8, fontSize: 12 }}>Analyzing price data & computing indicators...</div></div>}

      {!loading && withSignals.length > 0 && withSignals.map((stock) => (
        <div key={stock.scripCode} style={{ background: "#1e1e2e", borderRadius: 12, padding: 16, border: "1px solid #2e2e3e", cursor: "pointer" }} onClick={() => onSelect(stock.scripCode, stock.companyName)}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
            <div>
              <span style={{ color: "#e2e8f0", fontWeight: 700, fontSize: 15 }}>{stock.companyName || stock.scripCode}</span>
              {stock.ltp && <span style={{ color: "#94a3b8", fontSize: 13, marginLeft: 12 }}>₹{stock.ltp.toLocaleString("en-IN")}</span>}
              {stock.pChange !== null && <span style={{ color: stock.pChange >= 0 ? "#22c55e" : "#ef4444", fontSize: 12, marginLeft: 8 }}>{pct(stock.pChange)}</span>}
            </div>
            <div style={{ display: "flex", gap: 4 }}>{stock.signals.map((s, i) => <SignalBadge key={i} type={s.type} strength={s.strength} />)}</div>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {stock.signals.map((s, i) => (
              <div key={i} style={{ background: s.type === "BUY" ? "#22c55e0a" : "#ef44440a", border: `1px solid ${s.type === "BUY" ? "#22c55e22" : "#ef444422"}`, borderRadius: 6, padding: "6px 10px", fontSize: 12 }}>
                <div style={{ color: "#e2e8f0", fontWeight: 600, fontSize: 12 }}>{s.signal}</div>
                <div style={{ color: "#64748b", fontSize: 10 }}>{s.detail}</div>
              </div>
            ))}
          </div>
        </div>
      ))}

      {!loading && scanned && withSignals.length === 0 && (
        <div style={{ textAlign: "center", padding: 40, color: "#64748b" }}>
          <CheckCircle size={28} color="#22c55e" style={{ marginBottom: 8 }} />
          <div>No active signals detected across your watchlist</div>
          <div style={{ fontSize: 12, marginTop: 4 }}>This means prices are in a normal range — no strong buy/sell triggers right now</div>
        </div>
      )}
    </div>
  );
}

// ─── SCREENER TAB ───────────────────────────────────────────────────────────
function ScreenerTab({ onSelect }) {
  const [scanData, setScanData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState("all"); // all, gainers, losers, breakout
  const [sortBy, setSortBy] = useState("pChange");
  const [sortDir, setSortDir] = useState("desc");
  const [scanned, setScanned] = useState(false);

  const scan = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/scan?group=A`);
      const json = await res.json();
      setScanData(json.data || []);
    } catch (e) { console.error(e); }
    setLoading(false);
    setScanned(true);
  };

  useEffect(() => { scan(); }, []);

  const filtered = useMemo(() => {
    let d = [...scanData];
    if (filter === "gainers") d = d.filter(s => s.pChange > 3);
    else if (filter === "losers") d = d.filter(s => s.pChange < -3);
    else if (filter === "volume") d = d.filter(s => s.high > 0 && s.low > 0);
    d.sort((a, b) => {
      const av = a[sortBy] || 0, bv = b[sortBy] || 0;
      return sortDir === "desc" ? bv - av : av - bv;
    });
    return d;
  }, [scanData, filter, sortBy, sortDir]);

  const toggleSort = (col) => {
    if (sortBy === col) setSortDir(d => d === "desc" ? "asc" : "desc");
    else { setSortBy(col); setSortDir("desc"); }
  };

  const SortIcon = ({ col }) => sortBy === col ? (sortDir === "desc" ? <ArrowDown size={10} /> : <ArrowUp size={10} />) : null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
        <div>
          <div style={{ color: "#e2e8f0", fontSize: 16, fontWeight: 700 }}>Stock Screener</div>
          <div style={{ color: "#64748b", fontSize: 12 }}>BSE Group A stocks · {filtered.length} results</div>
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {[["all", "All"], ["gainers", "Gainers (>3%)"], ["losers", "Losers (<-3%)"]].map(([key, label]) => (
            <button key={key} onClick={() => setFilter(key)} style={{ background: filter === key ? "#6366f1" : "#1e1e2e", color: filter === key ? "#fff" : "#94a3b8", border: `1px solid ${filter === key ? "#6366f1" : "#2e2e3e"}`, borderRadius: 6, padding: "4px 12px", cursor: "pointer", fontSize: 11 }}>{label}</button>
          ))}
          <button onClick={scan} disabled={loading} style={{ background: "#1e1e2e", border: "1px solid #2e2e3e", borderRadius: 6, padding: "4px 12px", cursor: "pointer", color: "#94a3b8", fontSize: 11 }}>
            {loading ? <Spinner size={12} /> : <RefreshCw size={12} />}
          </button>
        </div>
      </div>

      {loading && <div style={{ textAlign: "center", padding: 40 }}><Spinner size={28} /><div style={{ color: "#64748b", marginTop: 8, fontSize: 12 }}>Fetching BSE Group A stocks...</div></div>}

      {!loading && filtered.length > 0 && (
        <div style={{ background: "#1e1e2e", borderRadius: 12, border: "1px solid #2e2e3e", overflow: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
            <thead><tr style={{ borderBottom: "1px solid #2e2e3e" }}>
              {[["symbol", "Company"], ["ltp", "LTP"], ["change", "Change"], ["pChange", "% Change"], ["open", "Open"], ["high", "High"], ["low", "Low"]].map(([key, label]) => (
                <th key={key} onClick={() => toggleSort(key)} style={{ padding: "8px 10px", textAlign: key === "symbol" ? "left" : "right", color: "#64748b", fontSize: 10, textTransform: "uppercase", cursor: "pointer", whiteSpace: "nowrap", userSelect: "none" }}>
                  {label} <SortIcon col={key} />
                </th>
              ))}
              <th style={{ padding: "8px 10px", width: 50 }}></th>
            </tr></thead>
            <tbody>{filtered.slice(0, 100).map((s, i) => (
              <tr key={s.scripCode || i} style={{ borderBottom: "1px solid #2e2e3e", cursor: "pointer" }} onClick={() => onSelect(s.scripCode, s.companyName, s.symbol)}
                onMouseEnter={(e) => e.currentTarget.style.background = "#2e2e3e22"} onMouseLeave={(e) => e.currentTarget.style.background = "transparent"}>
                <td style={{ padding: "8px 10px" }}>
                  <div style={{ color: "#e2e8f0", fontWeight: 600, fontSize: 12 }}>{s.symbol || s.companyName}</div>
                  <div style={{ color: "#64748b", fontSize: 10 }}>{s.scripCode}</div>
                </td>
                <td style={{ padding: "8px 10px", textAlign: "right", color: "#e2e8f0", fontWeight: 600 }}>₹{s.ltp}</td>
                <td style={{ padding: "8px 10px", textAlign: "right", color: s.change >= 0 ? "#22c55e" : "#ef4444" }}>{s.change >= 0 ? "+" : ""}{s.change?.toFixed(2)}</td>
                <td style={{ padding: "8px 10px", textAlign: "right", color: s.pChange >= 0 ? "#22c55e" : "#ef4444", fontWeight: 600 }}>{pct(s.pChange)}</td>
                <td style={{ padding: "8px 10px", textAlign: "right", color: "#94a3b8" }}>₹{s.open}</td>
                <td style={{ padding: "8px 10px", textAlign: "right", color: "#94a3b8" }}>₹{s.high}</td>
                <td style={{ padding: "8px 10px", textAlign: "right", color: "#94a3b8" }}>₹{s.low}</td>
                <td style={{ padding: "8px 10px", textAlign: "center" }}>
                  <button onClick={(e) => { e.stopPropagation(); addToWatchlist({ scripCode: s.scripCode, symbol: s.symbol, companyName: s.companyName }); }}
                    style={{ background: "none", border: "none", cursor: "pointer", color: "#64748b", padding: 2 }} title="Add to watchlist">
                    <Plus size={14} />
                  </button>
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ─── MARKET OVERVIEW TAB ────────────────────────────────────────────────────
function MarketOverview({ onSelect }) {
  const { data: marketData, loading, error, refetch } = useApi(`${API_BASE}/api/market-status`);
  if (loading) return <div style={{ textAlign: "center", padding: 60 }}><Spinner size={32} /></div>;
  if (error) return <ErrorBox message={error} onRetry={refetch} />;
  const gainers = marketData?.data?.gainers || [], losers = marketData?.data?.losers || [], advDec = marketData?.data?.advanceDecline || [];
  const sensex = advDec.find?.((d) => (d.Sens_ind || "").includes("BSE SENSEX") && !(d.Sens_ind || "").includes("50"));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6, color: "#22c55e", fontSize: 11 }}><Wifi size={12} /> Live market data from BSE India</div>
      {sensex && <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
        <MetricCard label="SENSEX" value={`${sensex.TOTAL || "30"} stocks`} icon={Activity} />
        <MetricCard label="Advances" value={sensex.UP || "—"} sub={`${sensex.Advance_PER || 0}%`} icon={TrendingUp} trend="up" />
        <MetricCard label="Declines" value={sensex.DN || "—"} sub={`${sensex.Decline_PER || 0}%`} icon={TrendingDown} trend="down" />
      </div>}
      {advDec.length > 0 && (
        <div style={{ background: "#1e1e2e", borderRadius: 12, border: "1px solid #2e2e3e", overflow: "auto" }}>
          <div style={{ padding: "12px 16px", borderBottom: "1px solid #2e2e3e" }}><h3 style={{ color: "#e2e8f0", fontSize: 13, fontWeight: 600, margin: 0 }}>BSE Indices — Advance / Decline</h3></div>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
            <thead><tr style={{ borderBottom: "1px solid #2e2e3e" }}>
              {["Index", "Total", "Adv", "Adv%", "Dec", "Dec%", "Unch"].map(h => <th key={h} style={{ padding: "8px 10px", textAlign: h === "Index" ? "left" : "right", color: "#64748b", fontSize: 10, textTransform: "uppercase" }}>{h}</th>)}
            </tr></thead>
            <tbody>{advDec.slice(0, 15).map((idx, i) => (
              <tr key={i} style={{ borderBottom: "1px solid #2e2e3e" }}>
                <td style={{ padding: "8px 10px", color: "#e2e8f0", fontWeight: 600, whiteSpace: "nowrap" }}>{idx.Sens_ind || "—"}</td>
                <td style={{ padding: "8px 10px", textAlign: "right", color: "#e2e8f0" }}>{idx.TOTAL || "—"}</td>
                <td style={{ padding: "8px 10px", textAlign: "right", color: "#22c55e" }}>{idx.UP || "—"}</td>
                <td style={{ padding: "8px 10px", textAlign: "right", color: "#22c55e" }}>{idx.Advance_PER || "—"}%</td>
                <td style={{ padding: "8px 10px", textAlign: "right", color: "#ef4444" }}>{idx.DN || "—"}</td>
                <td style={{ padding: "8px 10px", textAlign: "right", color: "#ef4444" }}>{idx.Decline_PER || "—"}%</td>
                <td style={{ padding: "8px 10px", textAlign: "right", color: "#94a3b8" }}>{idx.UC || "—"}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
        {gainers.length > 0 && (
          <div style={{ background: "#1e1e2e", borderRadius: 12, padding: 16, border: "1px solid #2e2e3e", flex: "1 1 320px" }}>
            <h3 style={{ color: "#22c55e", fontSize: 13, fontWeight: 600, marginBottom: 10, display: "flex", alignItems: "center", gap: 6 }}><TrendingUp size={14} /> Top Gainers</h3>
            {gainers.slice(0, 10).map((g, i) => (
              <div key={i} style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderBottom: i < 9 ? "1px solid #2e2e3e" : "none", cursor: "pointer" }}
                onClick={() => onSelect(String(g.scrip_cd), g.LONG_NAME || g.scripname, g.scripname)}>
                <span style={{ color: "#e2e8f0", fontSize: 12 }}>{g.scripname || "—"}</span>
                <span style={{ color: "#22c55e", fontSize: 12 }}>₹{g.ltradert} ({pct(g.change_percent)})</span>
              </div>
            ))}
          </div>
        )}
        {losers.length > 0 && (
          <div style={{ background: "#1e1e2e", borderRadius: 12, padding: 16, border: "1px solid #2e2e3e", flex: "1 1 320px" }}>
            <h3 style={{ color: "#ef4444", fontSize: 13, fontWeight: 600, marginBottom: 10, display: "flex", alignItems: "center", gap: 6 }}><TrendingDown size={14} /> Top Losers</h3>
            {losers.slice(0, 10).map((l, i) => (
              <div key={i} style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderBottom: i < 9 ? "1px solid #2e2e3e" : "none", cursor: "pointer" }}
                onClick={() => onSelect(String(l.scrip_cd), l.LONG_NAME || l.scripname, l.scripname)}>
                <span style={{ color: "#e2e8f0", fontSize: 12 }}>{l.scripname || "—"}</span>
                <span style={{ color: "#ef4444", fontSize: 12 }}>₹{l.ltradert} ({pct(l.change_percent)})</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── MAIN APP ───────────────────────────────────────────────────────────────
export default function StockResearchPlatform() {
  const [scripCode, setScripCode] = useState("500325");
  const [companyName, setCompanyName] = useState("Reliance Industries Ltd.");
  const [symbol, setSymbol] = useState("RELIANCE");
  const [tab, setTab] = useState("health");
  const [wlRefresh, setWlRefresh] = useState(0);

  const { data: stockData } = useApi(`${API_BASE}/api/stock/${scripCode}`, [scripCode]);
  useEffect(() => { if (stockData?.data?.companyName) setCompanyName(stockData.data.companyName); }, [stockData]);
  const price = stockData?.data?.priceInfo;

  const handleSelect = (code, name, sym) => {
    setScripCode(code); if (name) setCompanyName(name); if (sym) setSymbol(sym); setTab("health");
  };

  const signalCount = 0; // Will be populated from signals tab

  return (
    <div style={{ minHeight: "100vh", background: "#0f0f1a", color: "#e2e8f0", fontFamily: "'Inter', -apple-system, sans-serif" }}>
      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>

      {/* Header */}
      <div style={{ background: "linear-gradient(135deg, #1e1e2e 0%, #0f0f1a 100%)", borderBottom: "1px solid #2e2e3e", padding: "12px 20px" }}>
        <div style={{ maxWidth: 1200, margin: "0 auto", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }} onClick={() => setTab("market")}>
            <Activity size={22} color="#6366f1" />
            <h1 style={{ fontSize: 18, fontWeight: 800, margin: 0 }}>
              <span style={{ color: "#6366f1" }}>Stock</span><span style={{ color: "#e2e8f0" }}>Pulse</span>
              <span style={{ fontSize: 10, color: "#64748b", fontWeight: 400, marginLeft: 6 }}>BSE India</span>
            </h1>
          </div>
          <SearchBar onSelect={handleSelect} />
        </div>
      </div>

      <div style={{ maxWidth: 1200, margin: "0 auto", padding: "16px 20px" }}>
        {/* Company Header */}
        {!["market", "watchlist", "signals", "screener"].includes(tab) && (
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12, marginBottom: 16 }}>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}>
                <h2 style={{ fontSize: 22, fontWeight: 800, margin: 0 }}>{companyName}</h2>
                <Badge>{symbol}</Badge>
                <Badge color="#64748b">BSE: {scripCode}</Badge>
              </div>
              <span style={{ color: "#64748b", fontSize: 12 }}>{stockData?.data?.industry || "—"}</span>
            </div>
            {price && (
              <div style={{ textAlign: "right" }}>
                <div style={{ fontSize: 26, fontWeight: 800 }}>₹{price.lastPrice?.toLocaleString("en-IN")}</div>
                <div style={{ fontSize: 13, fontWeight: 600, color: price.pChange >= 0 ? "#22c55e" : "#ef4444", display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 4 }}>
                  {price.pChange >= 0 ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
                  {price.change >= 0 ? "+" : ""}{price.change?.toFixed(2)} ({pct(price.pChange)})
                </div>
              </div>
            )}
          </div>
        )}

        {/* Tabs */}
        <div style={{ display: "flex", gap: 2, marginBottom: 16, background: "#1e1e2e", padding: 3, borderRadius: 10, border: "1px solid #2e2e3e", flexWrap: "wrap", width: "fit-content" }}>
          <TabButton active={tab === "market"} onClick={() => setTab("market")} icon={Briefcase}>Market</TabButton>
          <TabButton active={tab === "health"} onClick={() => setTab("health")} icon={Activity}>Health</TabButton>
          <TabButton active={tab === "quarterly"} onClick={() => setTab("quarterly")} icon={BarChart3}>Results</TabButton>
          <TabButton active={tab === "watchlist"} onClick={() => setTab("watchlist")} icon={Star}>Watchlist</TabButton>
          <TabButton active={tab === "signals"} onClick={() => setTab("signals")} icon={Zap}>Signals</TabButton>
          <TabButton active={tab === "screener"} onClick={() => setTab("screener")} icon={Filter}>Screener</TabButton>
        </div>

        {/* Content */}
        {tab === "market" && <MarketOverview onSelect={handleSelect} />}
        {tab === "health" && <HealthReport scripCode={scripCode} onAddWatchlist={() => setWlRefresh(r => r + 1)} />}
        {tab === "quarterly" && <QuarterlyResults scripCode={scripCode} />}
        {tab === "watchlist" && <WatchlistTab key={wlRefresh} onSelect={handleSelect} />}
        {tab === "signals" && <SignalsDashboard onSelect={handleSelect} />}
        {tab === "screener" && <ScreenerTab onSelect={handleSelect} />}

        <div style={{ textAlign: "center", padding: "24px 0 12px", color: "#3e3e4e", fontSize: 10 }}>
          StockPulse · BSE India · For educational & research purposes · Not financial advice
        </div>
      </div>
    </div>
  );
}
