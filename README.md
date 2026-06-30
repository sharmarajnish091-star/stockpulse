# StockPulse

Indian stock research platform with live BSE data. Built for traders who want quick access to company fundamentals, quarterly results, corporate actions, and price history — all in one place.

## Features

- **Live Stock Search** — Search any BSE-listed company with autocomplete & live prices
- **Health Report** — Real-time price, 52-week range, technical indicators (RSI, MACD, SMA), active buy/sell signals, price chart with SMA overlays, corporate actions
- **Quarterly Results** — Revenue, PBT, PAT, EPS from BSE filings with bar charts and detailed table
- **Market Overview** — BSE indices advance/decline, Group A top gainers/losers
- **Watchlist & Portfolio** — Save stocks, set buy price, track P&L, persisted in localStorage
- **Signals Dashboard** — Trading radar that scans watchlist stocks for buy/sell signals (RSI, MACD crossover, Golden/Death cross, volume spikes, 52-week breakouts)
- **Stock Screener** — Browse BSE Group A stocks with sortable columns, filter by gainers/losers, quick-add to watchlist

## Tech Stack

- **Frontend:** React 18 + Vite + Recharts + Lucide Icons
- **Backend:** Node.js + Express (proxy to BSE public API)
- **Data Source:** BSE India (`api.bseindia.com`) — public API endpoints

## Quick Start

### Prerequisites

- Node.js 18+ installed ([download](https://nodejs.org))
- npm (comes with Node.js)

### Setup

```bash
# Clone the repo
git clone https://github.com/YOUR_USERNAME/stockpulse.git
cd stockpulse

# Install all dependencies (backend + frontend)
npm run install:all

# Also install root dependencies
npm install
```

### Run (Development)

**Option 1: Run both together**
```bash
npm run dev
```
This starts the backend on `http://localhost:4000` and frontend on `http://localhost:3000`.

**Option 2: Run separately (two terminals)**
```bash
# Terminal 1 — Backend
npm run backend

# Terminal 2 — Frontend
npm run frontend
```

Then open **http://localhost:3000** in your browser.

### Build for Production

```bash
npm run build
```
This creates an optimized build in `frontend/dist/`.

## Project Structure

```
stockpulse/
├── backend/
│   ├── server.js          # Express API server (BSE proxy)
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── App.jsx        # Main React app (all views)
│   │   ├── main.jsx       # Entry point
│   │   └── index.css      # Global styles
│   ├── index.html
│   ├── vite.config.js     # Vite config with API proxy
│   └── package.json
├── package.json            # Root scripts (run both)
├── .gitignore
└── README.md
```

## API Endpoints

| Endpoint | Description |
|---|---|
| `GET /api/search?q=query` | Search companies by name/symbol |
| `GET /api/stock/:scripCode` | Stock quote, price, 52-week range |
| `GET /api/stock/:scripCode/results` | Financial results snapshot |
| `GET /api/stock/:scripCode/actions` | Corporate actions (dividends, splits) |
| `GET /api/stock/:scripCode/historical` | 12-month price history |
| `GET /api/stock/:scripCode/meta` | Equity meta info |
| `GET /api/stock/:scripCode/announcements` | Corporate announcements |
| `GET /api/stock/:scripCode/trading` | Trading stats |
| `GET /api/gainers` | SENSEX top gainers |
| `GET /api/losers` | SENSEX top losers |
| `GET /api/advance-decline` | Advance/decline for all BSE indices |
| `GET /api/market-status` | Combined market overview |
| `GET /api/securities?group=A` | List securities by group |
| `GET /api/stock/:scripCode/indicators` | Technical indicators (RSI, MACD, SMA) + signals |
| `GET /api/scan?group=A` | Bulk stock data for screener |
| `POST /api/batch-signals` | Scan up to 10 stocks for signals |

## Data Source & Legality

This app uses BSE India's public API endpoints (`api.bseindia.com`) — the same endpoints that BSE's own website uses to render data. The backend acts as a proxy with proper headers and rate limiting.

**Key points:**
- No unofficial scrapers or third-party wrappers — direct API calls
- Rate limited to ~8 requests/second to respect BSE's servers
- BSE uses scrip codes (6-digit numbers) as identifiers instead of ticker symbols
- Data is provided "as is" for educational and research purposes

## Roadmap

- [x] Historical price charts with technical indicators
- [x] Watchlist & portfolio tracker
- [x] Stock screener with filters
- [x] Buy/sell signal detection engine
- [ ] AI-powered concall transcript summarizer
- [ ] Peer comparison across sector
- [ ] Mobile responsive design
- [ ] Deploy to cloud (Vercel/Railway)

## Disclaimer

Data is sourced from BSE India for educational and research purposes only. Not financial advice. Always verify from official sources before making trading decisions.

## License

MIT
