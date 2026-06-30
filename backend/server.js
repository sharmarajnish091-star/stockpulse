const express = require("express");
const cors = require("cors");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 4000;

app.use(cors());
app.use(express.json());

// ─── BSE API CONFIG ─────────────────────────────────────────────────────────
const BSE_API = "https://api.bseindia.com/BseIndiaAPI/api";
const BSE_SEARCH = "https://api.bseindia.com/Msource/1D/getQouteSearch.aspx";

const BSE_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36",
  Accept: "application/json, text/plain, */*",
  "Accept-Language": "en-US,en;q=0.5",
  Origin: "https://www.bseindia.com",
  Referer: "https://www.bseindia.com/",
  Connection: "keep-alive",
};

// Rate limiting — simple delay between requests
let lastRequestTime = 0;
const MIN_INTERVAL_MS = 120; // ~8 requests/sec

async function bseFetch(url, params = {}) {
  const now = Date.now();
  const wait = MIN_INTERVAL_MS - (now - lastRequestTime);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastRequestTime = Date.now();

  const qs = new URLSearchParams(params).toString();
  const fullUrl = qs ? `${url}?${qs}` : url;

  const res = await fetch(fullUrl, { headers: BSE_HEADERS, timeout: 15000 });
  if (!res.ok) throw new Error(`BSE API error: ${res.status} ${res.statusText}`);
  return res;
}

async function bseJson(url, params = {}) {
  const res = await bseFetch(url, params);
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

// ─── HTML PARSER for search results ─────────────────────────────────────────
function parseSearchHtml(html) {
  // BSE PeerSmartSearch returns HTML like:
  // <li class='quotemenu' ng-click="liclick('500325','RELIANCE INDUSTRIES LTD')">
  //   <a><strong>RELIANCE</strong> INDUSTRIES LTD<br />
  //   <span><strong>RELIANCE</strong>   INE002A01018   500325</span></a></li>
  const results = [];

  // Primary regex: extract scripCode and company name from liclick
  const liclickRegex = /liclick\('(\d+)','([^']+)'\)/g;
  let match;
  while ((match = liclickRegex.exec(html)) !== null) {
    const scripCode = match[1];
    const companyName = match[2].trim();

    // Try to extract symbol and ISIN from the <span> after this match
    const afterMatch = html.substring(match.index, match.index + 500);
    const spanMatch = afterMatch.match(/<span[^>]*>([^<]*(?:<[^>]*>[^<]*)*)<\/span>/i);
    let symbol = companyName;
    let isin = "";

    if (spanMatch) {
      const spanText = spanMatch[1].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
      const parts = spanText.split(/\s+/);
      if (parts.length >= 1) symbol = parts[0];
      if (parts.length >= 2) isin = parts[1];
    }

    results.push({ scripCode, symbol, companyName, isin });
  }

  return results;
}

// ─── HEALTH CHECK ────────────────────────────────────────────────────────────
app.get("/", (req, res) => {
  res.json({
    status: "ok",
    name: "StockPulse API",
    version: "2.0.0",
    source: "BSE India (api.bseindia.com)",
    endpoints: [
      "GET /api/search?q=query - Search stocks",
      "GET /api/stock/:scripCode - Stock quote & details",
      "GET /api/stock/:scripCode/results - Financial results snapshot",
      "GET /api/stock/:scripCode/actions - Corporate actions",
      "GET /api/stock/:scripCode/historical - 12-month price history",
      "GET /api/stock/:scripCode/meta - Equity meta info",
      "GET /api/gainers - Top gainers (SENSEX)",
      "GET /api/losers - Top losers (SENSEX)",
      "GET /api/advance-decline - Market advance/decline",
      "GET /api/market-status - Market overview",
    ],
  });
});

// ─── SEARCH STOCKS ───────────────────────────────────────────────────────────
app.get("/api/search", async (req, res) => {
  try {
    const query = (req.query.q || "").trim();
    if (!query || query.length < 2) {
      return res.status(400).json({ status: "error", message: "Query 'q' must be at least 2 characters" });
    }

    // Use BSE's PeerSmartSearch for lookup
    const searchRes = await bseFetch(`${BSE_API}/PeerSmartSearch/w`, {
      Type: "SS",
      text: query,
    });
    const html = await searchRes.text();
    const parsed = parseSearchHtml(html.replace(/&nbsp;/g, " "));

    // For each result, try to get basic price info (limit to top 8 for speed)
    const top = parsed.slice(0, 8);
    const withPrices = await Promise.allSettled(
      top.map(async (item) => {
        try {
          const header = await bseJson(`${BSE_API}/getScripHeaderData/w`, {
            scripcode: item.scripCode,
          });
          const h = header?.Header || {};
          return {
            scripCode: item.scripCode,
            symbol: item.symbol,
            companyName: h.ScripName || h.Scripname || item.companyName || item.symbol,
            industry: h.Industry || h.Sector || "—",
            lastPrice: parseFloat(h.LTP) || null,
            change: parseFloat(h.Change) || null,
            pChange: parseFloat(h.PcChange || h.Pchange) || null,
            prevClose: parseFloat(h.PrevClose) || null,
          };
        } catch {
          return {
            scripCode: item.scripCode,
            symbol: item.symbol,
            companyName: item.symbol,
            industry: "—",
          };
        }
      })
    );

    const results = withPrices
      .filter((r) => r.status === "fulfilled")
      .map((r) => r.value);

    res.json({ status: "success", query, count: results.length, results });
  } catch (err) {
    res.status(500).json({ status: "error", message: err.message });
  }
});

// ─── STOCK QUOTE & DETAILS ──────────────────────────────────────────────────
app.get("/api/stock/:scripCode", async (req, res) => {
  try {
    const scripCode = req.params.scripCode;

    // Fetch header data (price, change, etc.)
    const [header, weeklyHL, meta] = await Promise.all([
      bseJson(`${BSE_API}/getScripHeaderData/w`, { scripcode: scripCode }),
      bseJson(`${BSE_API}/HighLow/w`, { Type: "EQ", flag: "C", scripcode: scripCode }),
      bseJson(`${BSE_API}/ComHeadernew/w`, {
        quotetype: "EQ",
        scripcode: scripCode,
        seriesid: "",
      }),
    ]);

    const h = header?.Header || {};

    // Parse 52-week high/low
    let week52High = null,
      week52Low = null,
      week52HighDate = "",
      week52LowDate = "";
    if (weeklyHL) {
      week52High = parseFloat(weeklyHL.Fifty2WkHigh_adj) || null;
      week52Low = parseFloat(weeklyHL.Fifty2WkLow_adj) || null;
      week52HighDate = (weeklyHL.Fifty2WkHigh_adjDt || "").trim().replace(/[()]/g, "");
      week52LowDate = (weeklyHL.Fifty2WkLow_adjDt || "").trim().replace(/[()]/g, "");
    }

    const data = {
      scripCode,
      companyName: h.ScripName || h.Scripname || meta?.Scrip_Name || "",
      industry: h.Industry || meta?.Scrip_Industry || "",
      sector: h.Sector || "",
      group: h.Group || meta?.Scrip_Group || "",
      isin: meta?.ISIN_Number || "",
      faceValue: parseFloat(meta?.Face_Value) || null,
      marketCap: meta?.Mktcap || "",
      priceInfo: {
        lastPrice: parseFloat(h.LTP) || null,
        change: parseFloat(h.Change) || null,
        pChange: parseFloat(h.PcChange || h.Pchange) || null,
        previousClose: parseFloat(h.PrevClose) || null,
        open: parseFloat(h.Open) || null,
        high: parseFloat(h.High) || null,
        low: parseFloat(h.Low) || null,
        volume: parseInt(h.TotalVol) || null,
        turnover: h.TotalVal || null,
      },
      weekHighLow: {
        high: week52High,
        low: week52Low,
        highDate: week52HighDate,
        lowDate: week52LowDate,
      },
      lastUpdateTime: h.DispTime || h.DTTm || "",
    };

    res.json({ status: "success", scripCode, data });
  } catch (err) {
    res.status(500).json({ status: "error", scripCode: req.params.scripCode, message: err.message });
  }
});

// ─── FINANCIAL RESULTS SNAPSHOT ─────────────────────────────────────────────
app.get("/api/stock/:scripCode/results", async (req, res) => {
  try {
    const scripCode = req.params.scripCode;
    const raw = await bseJson(`${BSE_API}/TabResults_PAR/w`, {
      scripcode: scripCode,
      tabtype: "RESULTS",
    });

    // Parse nested JSON if needed
    let data = raw;
    if (typeof data === "string") {
      try { data = JSON.parse(data); } catch { /* leave as-is */ }
    }

    // Extract periods from column headers
    const periods = [];
    for (let i = 2; i <= 4; i++) {
      const col = data?.[`col${i}`];
      if (col) periods.push(col);
    }

    const currencyUnit = (data?.col1 || "").replace(/[()]/g, "").trim();

    // Parse result rows
    const resultsCr = data?.resultinCr || [];
    const resultsM = data?.resultinM || [];
    const periodLinks = data?.resultinS || [];

    res.json({
      status: "success",
      scripCode,
      data: {
        currencyUnit,
        periods,
        resultsCr,
        resultsM,
        periodLinks,
      },
    });
  } catch (err) {
    res.status(500).json({ status: "error", scripCode: req.params.scripCode, message: err.message });
  }
});

// ─── CORPORATE ACTIONS ──────────────────────────────────────────────────────
app.get("/api/stock/:scripCode/actions", async (req, res) => {
  try {
    const scripCode = req.params.scripCode;
    const data = await bseJson(`${BSE_API}/DefaultData/w`, {
      ddlcategorys: "E",
      ddlindustrys: "",
      segment: "0",
      strSearch: "D",
      scripcode: scripCode,
    });

    res.json({ status: "success", scripCode, data: data || [] });
  } catch (err) {
    res.status(500).json({ status: "error", scripCode: req.params.scripCode, message: err.message });
  }
});

// ─── ANNOUNCEMENTS ──────────────────────────────────────────────────────────
app.get("/api/stock/:scripCode/announcements", async (req, res) => {
  try {
    const scripCode = req.params.scripCode;
    const today = new Date();
    const fmt = (d) =>
      `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;

    const data = await bseJson(`${BSE_API}/AnnSubCategoryGetData/w`, {
      pageno: 1,
      strCat: "-1",
      subcategory: "-1",
      strPrevDate: fmt(new Date(today.getTime() - 90 * 24 * 60 * 60 * 1000)),
      strToDate: fmt(today),
      strSearch: "P",
      strscrip: scripCode,
      strType: "C",
    });

    res.json({ status: "success", scripCode, data });
  } catch (err) {
    res.status(500).json({ status: "error", scripCode: req.params.scripCode, message: err.message });
  }
});

// ─── RESULT CALENDAR ────────────────────────────────────────────────────────
app.get("/api/stock/:scripCode/result-calendar", async (req, res) => {
  try {
    const scripCode = req.params.scripCode;
    const data = await bseJson(`${BSE_API}/Corpforthresults/w`, {
      scripcode: scripCode,
    });
    res.json({ status: "success", scripCode, data: data || [] });
  } catch (err) {
    res.status(500).json({ status: "error", message: err.message });
  }
});

// ─── HISTORICAL PRICE DATA (12 Months) ─────────────────────────────────────
app.get("/api/stock/:scripCode/historical", async (req, res) => {
  try {
    const scripCode = req.params.scripCode;
    const flag = req.query.period || "12M"; // 0 = current, 12M = 12 months

    const raw = await bseJson(`${BSE_API}/StockReachGraph/w`, {
      scripcode: scripCode,
      flag,
      fromdate: "",
      todate: "",
      seriesid: "",
    });

    let data = raw;
    if (typeof data === "string") {
      try { data = JSON.parse(data); } catch { /* leave as-is */ }
    }

    // Parse the inner Data field which may also be a JSON string
    if (data?.Data && typeof data.Data === "string") {
      try {
        data.Data = JSON.parse(data.Data);
      } catch { /* leave as-is */ }
    }

    res.json({
      status: "success",
      scripCode,
      data: {
        currentValue: data?.CurrVal || null,
        prevClose: data?.PrevClose || null,
        scripName: data?.Scripname || "",
        priceHistory: Array.isArray(data?.Data) ? data.Data : [],
      },
    });
  } catch (err) {
    res.status(500).json({ status: "error", scripCode: req.params.scripCode, message: err.message });
  }
});

// ─── EQUITY META INFO ───────────────────────────────────────────────────────
app.get("/api/stock/:scripCode/meta", async (req, res) => {
  try {
    const scripCode = req.params.scripCode;
    const data = await bseJson(`${BSE_API}/ComHeadernew/w`, {
      quotetype: "EQ",
      scripcode: scripCode,
      seriesid: "",
    });
    res.json({ status: "success", scripCode, data });
  } catch (err) {
    res.status(500).json({ status: "error", message: err.message });
  }
});

// ─── TRADING STATS ──────────────────────────────────────────────────────────
app.get("/api/stock/:scripCode/trading", async (req, res) => {
  try {
    const scripCode = req.params.scripCode;
    const data = await bseJson(`${BSE_API}/StockTrading/w`, {
      flag: "",
      quotetype: "EQ",
      scripcode: scripCode,
    });
    res.json({ status: "success", scripCode, data });
  } catch (err) {
    res.status(500).json({ status: "error", message: err.message });
  }
});

// ─── GAINERS ────────────────────────────────────────────────────────────────
app.get("/api/gainers", async (req, res) => {
  try {
    const index = req.query.index || "S&P BSE SENSEX";
    const data = await bseJson(`${BSE_API}/MktRGainerLoserData/w`, {
      GLtype: "gainer",
      IndxGrp: "index",
      IndxGrpval: index,
      orderby: "all",
    });
    res.json({ status: "success", index, data: data?.Table || [] });
  } catch (err) {
    res.status(500).json({ status: "error", message: err.message });
  }
});

// ─── LOSERS ─────────────────────────────────────────────────────────────────
app.get("/api/losers", async (req, res) => {
  try {
    const index = req.query.index || "S&P BSE SENSEX";
    const data = await bseJson(`${BSE_API}/MktRGainerLoserData/w`, {
      GLtype: "loser",
      IndxGrp: "index",
      IndxGrpval: index,
      orderby: "all",
    });
    res.json({ status: "success", index, data: data?.Table || [] });
  } catch (err) {
    res.status(500).json({ status: "error", message: err.message });
  }
});

// ─── ADVANCE / DECLINE ──────────────────────────────────────────────────────
app.get("/api/advance-decline", async (req, res) => {
  try {
    const data = await bseJson(`${BSE_API}/advanceDecline/w`, { val: "Index" });
    res.json({ status: "success", data: data || [] });
  } catch (err) {
    res.status(500).json({ status: "error", message: err.message });
  }
});

// ─── LIST SECURITIES ────────────────────────────────────────────────────────
app.get("/api/securities", async (req, res) => {
  try {
    const group = req.query.group || "A";
    const data = await bseJson(`${BSE_API}/ListofScripData/w`, {
      scripcode: "",
      Group: group,
      industry: "",
      segment: "Equity",
      status: "Active",
    });
    res.json({ status: "success", group, count: data?.length || 0, data: data || [] });
  } catch (err) {
    res.status(500).json({ status: "error", message: err.message });
  }
});

// ─── MARKET STATUS / OVERVIEW ───────────────────────────────────────────────
app.get("/api/market-status", async (req, res) => {
  try {
    const [advDecline, gainers, losers] = await Promise.all([
      bseJson(`${BSE_API}/advanceDecline/w`, { val: "Index" }),
      bseJson(`${BSE_API}/MktRGainerLoserData/w`, {
        GLtype: "gainer",
        IndxGrp: "group",
        IndxGrpval: "A",
        orderby: "all",
      }),
      bseJson(`${BSE_API}/MktRGainerLoserData/w`, {
        GLtype: "loser",
        IndxGrp: "group",
        IndxGrpval: "A",
        orderby: "all",
      }),
    ]);

    // Sort by change_percent descending for gainers, ascending for losers
    const sortedGainers = (gainers?.Table || []).sort((a, b) => (b.change_percent || 0) - (a.change_percent || 0));
    const sortedLosers = (losers?.Table || []).sort((a, b) => (a.change_percent || 0) - (b.change_percent || 0));

    res.json({
      status: "success",
      data: {
        advanceDecline: advDecline || [],
        gainers: sortedGainers.slice(0, 15),
        losers: sortedLosers.slice(0, 15),
      },
    });
  } catch (err) {
    res.status(500).json({ status: "error", message: err.message });
  }
});

// ─── TECHNICAL INDICATORS ENGINE ────────────────────────────────────────────
function calcSMA(prices, period) {
  const result = [];
  for (let i = 0; i < prices.length; i++) {
    if (i < period - 1) { result.push(null); continue; }
    const slice = prices.slice(i - period + 1, i + 1);
    result.push(slice.reduce((a, b) => a + b, 0) / period);
  }
  return result;
}

function calcEMA(prices, period) {
  const result = [];
  const k = 2 / (period + 1);
  let ema = prices.slice(0, period).reduce((a, b) => a + b, 0) / period;
  for (let i = 0; i < prices.length; i++) {
    if (i < period - 1) { result.push(null); continue; }
    if (i === period - 1) { result.push(ema); continue; }
    ema = prices[i] * k + ema * (1 - k);
    result.push(ema);
  }
  return result;
}

function calcRSI(prices, period = 14) {
  const result = [];
  for (let i = 0; i < period; i++) result.push(null);
  let avgGain = 0, avgLoss = 0;
  for (let i = 1; i <= period; i++) {
    const diff = prices[i] - prices[i - 1];
    if (diff > 0) avgGain += diff; else avgLoss += Math.abs(diff);
  }
  avgGain /= period;
  avgLoss /= period;
  result.push(avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss));

  for (let i = period + 1; i < prices.length; i++) {
    const diff = prices[i] - prices[i - 1];
    avgGain = (avgGain * (period - 1) + Math.max(diff, 0)) / period;
    avgLoss = (avgLoss * (period - 1) + Math.max(-diff, 0)) / period;
    result.push(avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss));
  }
  return result;
}

function calcMACD(prices, fast = 12, slow = 26, signal = 9) {
  const emaFast = calcEMA(prices, fast);
  const emaSlow = calcEMA(prices, slow);
  const macdLine = emaFast.map((f, i) => (f !== null && emaSlow[i] !== null) ? f - emaSlow[i] : null);
  const validMacd = macdLine.filter(v => v !== null);
  const signalLine = calcEMA(validMacd, signal);
  // Pad signal line to match macd length
  const padded = Array(macdLine.length - validMacd.length).fill(null);
  const signalPadded = [...padded, ...Array(validMacd.length - signalLine.length).fill(null), ...signalLine.filter(v => v !== null)];
  const histogram = macdLine.map((m, i) => (m !== null && signalPadded[i] !== null) ? m - signalPadded[i] : null);
  return { macdLine, signalLine: signalPadded, histogram };
}

function detectSignals(prices, volumes, dates, weekHL) {
  const signals = [];
  const n = prices.length;
  if (n < 50) return signals;

  const rsi = calcRSI(prices);
  const sma20 = calcSMA(prices, 20);
  const sma50 = calcSMA(prices, 50);
  const sma200 = calcSMA(prices, 200);
  const macd = calcMACD(prices);
  const currentPrice = prices[n - 1];
  const currentRSI = rsi[n - 1];
  const prevRSI = rsi[n - 2];
  const avgVol20 = volumes.slice(-20).reduce((a, b) => a + b, 0) / 20;
  const currentVol = volumes[n - 1];

  // RSI signals
  if (currentRSI !== null) {
    if (currentRSI < 30) signals.push({ type: "BUY", signal: "RSI Oversold", detail: `RSI at ${currentRSI.toFixed(1)} (below 30)`, strength: currentRSI < 20 ? "strong" : "moderate", category: "momentum" });
    else if (currentRSI > 70) signals.push({ type: "SELL", signal: "RSI Overbought", detail: `RSI at ${currentRSI.toFixed(1)} (above 70)`, strength: currentRSI > 80 ? "strong" : "moderate", category: "momentum" });
    // RSI divergence from oversold
    if (prevRSI !== null && prevRSI < 30 && currentRSI > 30) signals.push({ type: "BUY", signal: "RSI Recovery", detail: `RSI crossed above 30 (${currentRSI.toFixed(1)})`, strength: "moderate", category: "momentum" });
  }

  // MACD crossover signals
  const ml = macd.macdLine, sl = macd.signalLine;
  if (ml[n - 1] !== null && sl[n - 1] !== null && ml[n - 2] !== null && sl[n - 2] !== null) {
    if (ml[n - 2] < sl[n - 2] && ml[n - 1] > sl[n - 1]) signals.push({ type: "BUY", signal: "MACD Bullish Crossover", detail: "MACD line crossed above signal line", strength: ml[n - 1] < 0 ? "strong" : "moderate", category: "trend" });
    if (ml[n - 2] > sl[n - 2] && ml[n - 1] < sl[n - 1]) signals.push({ type: "SELL", signal: "MACD Bearish Crossover", detail: "MACD line crossed below signal line", strength: ml[n - 1] > 0 ? "strong" : "moderate", category: "trend" });
  }

  // Moving average crossovers
  if (sma20[n - 1] && sma50[n - 1]) {
    if (sma20[n - 2] < sma50[n - 2] && sma20[n - 1] > sma50[n - 1]) signals.push({ type: "BUY", signal: "SMA 20/50 Bullish Cross", detail: "20-day SMA crossed above 50-day SMA", strength: "moderate", category: "trend" });
    if (sma20[n - 2] > sma50[n - 2] && sma20[n - 1] < sma50[n - 1]) signals.push({ type: "SELL", signal: "SMA 20/50 Bearish Cross", detail: "20-day SMA crossed below 50-day SMA", strength: "moderate", category: "trend" });
  }
  // Golden cross / Death cross
  if (sma50[n - 1] && sma200[n - 1]) {
    if (sma50[n - 2] < sma200[n - 2] && sma50[n - 1] > sma200[n - 1]) signals.push({ type: "BUY", signal: "Golden Cross", detail: "50-day SMA crossed above 200-day SMA — major bullish signal", strength: "strong", category: "trend" });
    if (sma50[n - 2] > sma200[n - 2] && sma50[n - 1] < sma200[n - 1]) signals.push({ type: "SELL", signal: "Death Cross", detail: "50-day SMA crossed below 200-day SMA — major bearish signal", strength: "strong", category: "trend" });
  }

  // Price vs MA
  if (sma200[n - 1]) {
    if (currentPrice > sma200[n - 1] * 1.0 && currentPrice < sma200[n - 1] * 1.02 && prices[n - 2] < sma200[n - 2]) signals.push({ type: "BUY", signal: "Price Above 200 SMA", detail: `Crossed above 200-day SMA (₹${sma200[n - 1].toFixed(0)})`, strength: "moderate", category: "trend" });
    if (currentPrice < sma200[n - 1] && prices[n - 2] > sma200[n - 2]) signals.push({ type: "SELL", signal: "Price Below 200 SMA", detail: `Dropped below 200-day SMA (₹${sma200[n - 1].toFixed(0)})`, strength: "moderate", category: "trend" });
  }

  // Volume spike
  if (avgVol20 > 0 && currentVol > avgVol20 * 2) {
    const volRatio = (currentVol / avgVol20).toFixed(1);
    const priceChg = ((currentPrice - prices[n - 2]) / prices[n - 2]) * 100;
    signals.push({ type: priceChg > 0 ? "BUY" : "SELL", signal: "Volume Spike", detail: `Volume ${volRatio}x above 20-day avg${priceChg > 0 ? " with price up" : " with price down"}`, strength: currentVol > avgVol20 * 3 ? "strong" : "moderate", category: "volume" });
  }

  // 52-week breakout
  if (weekHL) {
    if (weekHL.high && currentPrice >= weekHL.high * 0.98) signals.push({ type: "BUY", signal: "52-Week High Breakout", detail: `Trading near 52-week high (₹${weekHL.high})`, strength: currentPrice >= weekHL.high ? "strong" : "moderate", category: "breakout" });
    if (weekHL.low && currentPrice <= weekHL.low * 1.02) signals.push({ type: "SELL", signal: "52-Week Low Breakdown", detail: `Trading near 52-week low (₹${weekHL.low})`, strength: currentPrice <= weekHL.low ? "strong" : "moderate", category: "breakout" });
  }

  // Support/Resistance based on recent price action
  const recent30 = prices.slice(-30);
  const recent30High = Math.max(...recent30);
  const recent30Low = Math.min(...recent30);
  if (currentPrice >= recent30High * 0.99 && currentPrice > prices[n - 2]) signals.push({ type: "BUY", signal: "30-Day Resistance Breakout", detail: `Breaking above 30-day high (₹${recent30High.toFixed(0)})`, strength: "moderate", category: "breakout" });
  if (currentPrice <= recent30Low * 1.01 && currentPrice < prices[n - 2]) signals.push({ type: "SELL", signal: "30-Day Support Break", detail: `Breaking below 30-day low (₹${recent30Low.toFixed(0)})`, strength: "moderate", category: "breakout" });

  return signals;
}

app.get("/api/stock/:scripCode/indicators", async (req, res) => {
  try {
    const scripCode = req.params.scripCode;

    const [histRaw, weeklyHL] = await Promise.all([
      bseJson(`${BSE_API}/StockReachGraph/w`, { scripcode: scripCode, flag: "12M", fromdate: "", todate: "", seriesid: "" }),
      bseJson(`${BSE_API}/HighLow/w`, { Type: "EQ", flag: "C", scripcode: scripCode }),
    ]);

    let histData = histRaw;
    if (typeof histData === "string") try { histData = JSON.parse(histData); } catch {}
    if (histData?.Data && typeof histData.Data === "string") try { histData.Data = JSON.parse(histData.Data); } catch {}

    const rawPoints = Array.isArray(histData?.Data) ? histData.Data : [];
    if (rawPoints.length < 20) {
      return res.json({ status: "success", scripCode, data: { indicators: {}, signals: [], insufficient: true } });
    }

    const prices = rawPoints.map(p => parseFloat(p.vale1) || 0).filter(p => p > 0);
    const volumes = rawPoints.map(p => parseInt(p.vole) || 0);
    const dates = rawPoints.map(p => p.dttm || "");

    const n = prices.length;
    const rsi = calcRSI(prices);
    const sma20 = calcSMA(prices, 20);
    const sma50 = calcSMA(prices, 50);
    const sma200 = calcSMA(prices, 200);
    const ema12 = calcEMA(prices, 12);
    const ema26 = calcEMA(prices, 26);
    const macd = calcMACD(prices);
    const avgVol20 = volumes.slice(-20).reduce((a, b) => a + b, 0) / 20;

    const weekHL = weeklyHL ? { high: parseFloat(weeklyHL.Fifty2WkHigh_adj) || null, low: parseFloat(weeklyHL.Fifty2WkLow_adj) || null } : null;

    const signals = detectSignals(prices, volumes, dates, weekHL);

    // Trend assessment
    let trend = "neutral";
    if (sma20[n - 1] && sma50[n - 1]) {
      if (prices[n - 1] > sma20[n - 1] && sma20[n - 1] > sma50[n - 1]) trend = "bullish";
      else if (prices[n - 1] < sma20[n - 1] && sma20[n - 1] < sma50[n - 1]) trend = "bearish";
    }

    res.json({
      status: "success",
      scripCode,
      data: {
        indicators: {
          rsi: rsi[n - 1]?.toFixed(2) || null,
          sma20: sma20[n - 1]?.toFixed(2) || null,
          sma50: sma50[n - 1]?.toFixed(2) || null,
          sma200: sma200[n - 1]?.toFixed(2) || null,
          ema12: ema12[n - 1]?.toFixed(2) || null,
          ema26: ema26[n - 1]?.toFixed(2) || null,
          macd: macd.macdLine[n - 1]?.toFixed(2) || null,
          macdSignal: macd.signalLine[n - 1]?.toFixed(2) || null,
          macdHistogram: macd.histogram[n - 1]?.toFixed(2) || null,
          avgVolume20: Math.round(avgVol20),
          trend,
        },
        signals,
        // Last 60 points with indicators for charting
        chart: prices.slice(-60).map((p, i) => {
          const idx = n - 60 + i;
          return {
            date: dates[idx] || "",
            price: p,
            volume: volumes[idx] || 0,
            sma20: sma20[idx]?.toFixed(2) || null,
            sma50: sma50[idx]?.toFixed(2) || null,
            rsi: rsi[idx]?.toFixed(2) || null,
          };
        }),
      },
    });
  } catch (err) {
    res.status(500).json({ status: "error", scripCode: req.params.scripCode, message: err.message });
  }
});

// ─── BULK SCAN for screener ────────────────────────────────────────────────
app.get("/api/scan", async (req, res) => {
  try {
    const group = req.query.group || "A";
    // Get all securities in group
    const securities = await bseJson(`${BSE_API}/ListofScripData/w`, {
      scripcode: "", Group: group, industry: "", segment: "Equity", status: "Active",
    });

    if (!Array.isArray(securities) || securities.length === 0) {
      return res.json({ status: "success", data: [] });
    }

    // Get gainers+losers data which already has price info for Group A
    const [gainersData, losersData] = await Promise.all([
      bseJson(`${BSE_API}/MktRGainerLoserData/w`, { GLtype: "gainer", IndxGrp: "group", IndxGrpval: group, orderby: "all" }),
      bseJson(`${BSE_API}/MktRGainerLoserData/w`, { GLtype: "loser", IndxGrp: "group", IndxGrpval: group, orderby: "all" }),
    ]);

    const allStocks = [...(gainersData?.Table || []), ...(losersData?.Table || [])];

    // Map to consistent format
    const mapped = allStocks.map(s => ({
      scripCode: String(s.scrip_cd),
      symbol: s.scripname || "",
      companyName: s.LONG_NAME || s.scripname || "",
      group: s.scrip_grp || group,
      open: s.openrate || 0,
      high: s.highrate || 0,
      low: s.lowrate || 0,
      ltp: s.ltradert || 0,
      prevClose: s.prevdayclose || 0,
      change: s.change_val || 0,
      pChange: s.change_percent || 0,
    }));

    res.json({ status: "success", count: mapped.length, data: mapped });
  } catch (err) {
    res.status(500).json({ status: "error", message: err.message });
  }
});

// ─── BATCH SIGNALS (scan multiple stocks) ──────────────────────────────────
app.post("/api/batch-signals", async (req, res) => {
  try {
    const { scripCodes } = req.body;
    if (!Array.isArray(scripCodes) || scripCodes.length === 0) {
      return res.status(400).json({ status: "error", message: "scripCodes array required" });
    }

    // Limit to 10 stocks at a time to avoid rate limiting
    const codes = scripCodes.slice(0, 10);
    const results = [];

    for (const code of codes) {
      try {
        const [histRaw, weeklyHL, header] = await Promise.all([
          bseJson(`${BSE_API}/StockReachGraph/w`, { scripcode: code, flag: "12M", fromdate: "", todate: "", seriesid: "" }),
          bseJson(`${BSE_API}/HighLow/w`, { Type: "EQ", flag: "C", scripcode: code }),
          bseJson(`${BSE_API}/getScripHeaderData/w`, { scripcode: code }),
        ]);

        let histData = histRaw;
        if (typeof histData === "string") try { histData = JSON.parse(histData); } catch {}
        if (histData?.Data && typeof histData.Data === "string") try { histData.Data = JSON.parse(histData.Data); } catch {}

        const rawPoints = Array.isArray(histData?.Data) ? histData.Data : [];
        const prices = rawPoints.map(p => parseFloat(p.vale1) || 0).filter(p => p > 0);
        const volumes = rawPoints.map(p => parseInt(p.vole) || 0);
        const dates = rawPoints.map(p => p.dttm || "");

        const h = header?.Header || {};
        const weekHL = weeklyHL ? { high: parseFloat(weeklyHL.Fifty2WkHigh_adj) || null, low: parseFloat(weeklyHL.Fifty2WkLow_adj) || null } : null;

        const signals = prices.length >= 20 ? detectSignals(prices, volumes, dates, weekHL) : [];

        results.push({
          scripCode: code,
          companyName: h.ScripName || h.Scripname || "",
          ltp: parseFloat(h.LTP) || null,
          change: parseFloat(h.Change) || null,
          pChange: parseFloat(h.PcChange || h.Pchange) || null,
          signals,
        });
      } catch {
        results.push({ scripCode: code, signals: [], error: true });
      }
    }

    res.json({ status: "success", data: results });
  } catch (err) {
    res.status(500).json({ status: "error", message: err.message });
  }
});

// ─── SERVE FRONTEND IN PRODUCTION ───────────────────────────────────────────
const frontendDist = path.join(__dirname, "../frontend/dist");
app.use(express.static(frontendDist));
app.get("*", (req, res) => {
  if (!req.path.startsWith("/api")) {
    res.sendFile(path.join(frontendDist, "index.html"));
  }
});

// ─── START SERVER ────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`\n🚀 StockPulse API v2.0 running at http://localhost:${PORT}`);
  console.log(`📊 Data source: BSE India (api.bseindia.com)`);
  console.log(`🔗 Endpoints: http://localhost:${PORT}/\n`);
});
