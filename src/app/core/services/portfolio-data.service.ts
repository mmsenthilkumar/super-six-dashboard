import { HttpClient } from '@angular/common/http';
import { Injectable, PLATFORM_ID, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Subscription, catchError, interval, of, timeout } from 'rxjs';
import type { BrokerSnapshot, BrokerTotals, ChallengeMeta, HoldingRow, PortfolioData, PortfolioResponse, ProfitDashboard } from '../models/portfolio.models';

/**
 * Data URL for live holdings from the Google Sheet (Apps Script web app).
 * Deployed 19 Nov 2026 — see docs/apps-script/Code.gs + README.md for the
 * deploy steps. The app has NO hardcoded holdings data: on load it fetches
 * this URL, and if the fetch fails the page stays empty (no stale snapshot
 * is shown — that behaviour was removed 20 Nov 2026 at Senthil's direction).
 */
// Data comes through the Pages proxy (functions/api/data.js), which sits
// behind the same Cloudflare Access login as this page and adds the
// secret key server-side. The Apps Script link itself is never exposed
// to the browser and refuses requests without the key.
export const APPS_SCRIPT_DATA_URL = '/api/data';

/** Auto-refresh interval: fetch on load, then every 15 minutes. */
export const AUTO_REFRESH_MS = 15 * 60 * 1000;

/**
 * App version, shown in the footer (e.g. "v1.0.0") so it is visible which
 * build is running. Bump on each release. History: 1.0.0 first Angular
 * deploy (19 Nov 2026), 1.0.1 smart refresh, 1.0.2 app icon in page,
 * 1.0.3 icon inlined + title wrap, 1.0.4 pull-to-refresh — then RESET to
 * 1.0.0 on 20 Nov 2026 at Senthil's direction, clean slate from here.
 * 1.0.1 pull-to-refresh scroll fix, 1.0.2 live milestone graph + brighter
 * colours, 1.0.3 overscroll-behavior removal, 1.0.4 (never deployed —
 * push declined) show % P/L in ticker rows, 1.0.5 same % P/L change +
 * closed positions removed from the list itself, 1.0.6 hardcoded
 * snapshot dropped, empty page on refresh failure, 1.0.7 redeployed
 * Apps Script URL + weight normalisation (see below), 1.0.8 branded
 * intro/loading page (logo, S6D, animated ring + dots), 1.0.9 phone
 * cards neutral (gain/loss tint removed), 1.0.10 combined
 * equity/cash split on the Both tab, 1.0.11 S&P 500 comparison chart on
 * the Both tab (public/benchmark-history.json, Sep 2026 start, SGD),
 * 1.0.12 split bar moved above the boxes on the Both tab, like the
 * Tiger/IBKR tabs, 1.0.13 S&P line drawn day by day from 1 Sep (FRED
 * daily closes; dots only at key points), 1.0.14 S&P chart replaced by
 * two frames side by side: Us vs VOO and Us vs QQQ (Nasdaq daily
 * closes; S&P JSON backed up to docs/) — never pushed, superseded by
 * 1.0.15: indexes only, no comparison, amounts in USD — also never
 * pushed (approval declined twice), then simplified to plain daily
 * closing prices, no money/seed at all, still 1.0.15. 1.0.16 IBKR
 * holdings grouped by ticker, with expandable transaction lots. 1.0.17
 * broker stock lists start collapsed — tap the Tiger/IBKR icon to open.
 * 1.0.18 Both tab: VOO/QQQ index charts replaced by the Profit Dashboard
 * table from the Tiger tab (Group + Individual /6, USD + SGD rows).
 * 1.0.19 Profit Dashboard table restyled to the page design (surface2
 * card, uppercase muted header, teal profit-% rows, green after-expenses);
 * data endpoint switched to deployment AKfycbwdVL (Version 2, 19 Dec 2026)
 * — the script project Senthil redeployed with the profit-dashboard reader;
 * the old AKfycbxhKB deployment still serves the pre-SGD format.
 * 1.0.20 Profit Dashboard key rows highlighted: Total With Profit gold,
 * profit-% rows solid teal, after-expenses rows solid green; per-member
 * share summary under the table (gets back USD/SGD + profit/loss %).
 * 1.0.21 Per-member cards by name (Senthil Mondae, Harshini, Raj Kumar, Venkatesh,
 * Kousik, Prasanna — equal shares) replacing the summary boxes.
 * 1.0.22 Table highlights softened; only Total With Profit, Profit %
 * (USD)/(SGD) and Profit After Expenses (SGD) highlighted, rest plain;
 * member cards Contributed -> Profit -> Profit % -> Gets back, USD/SGD
 * on every row; SGD contributed from sheet data only (Code.gs reads the
 * "Total Amount" SGD column / "Investment Amount (SGD)" label).
 * 1.0.23 Data locked behind Cloudflare Access: app fetches /api/data
 * (Pages Function proxy adding the secret DATA_KEY server-side);
 * Apps Script refuses requests without the key.
 * 1.0.24 Member cards combine Tiger + IBKR (contributed/gets back both
 * brokers; IBKR SGD at the sheet's implied rate).
 * 1.0.25 Profit Dashboard table also combines Tiger + IBKR.
 * 1.0.26 % symbol on the table's profit-% values.
 * 1.0.27 Member cards: USD/SGD toggle (USD default), one currency at a
 * time; SGD view adds currency-conversion gain/loss note with %;
 * member cards moved above the Profit Dashboard table.
 * 1.0.28 Both tab cards: Unrealised + Realised merged into Total profit
 * (after expenses, % on contributed); Cash card takes the fourth slot.
 * 1.0.29 Portfolio Profit card: gross headline (Unrealised + Realised),
 * Expenses in the breakdown, after-expenses figure in small print.
 * ("In shares now" rename proposed and reverted by Senthil same day.)
 * 1.0.30 Portfolio Profit shows % profit on total contribution beside
 * the amount, and in the after-expenses small print.
 * 1.0.31 "Total invested" card renamed "Portfolio Investment" (his pick),
 * moved to second position.
 * 1.0.32 USD shown beside the Portfolio Investment amount.
 * 1.0.33 Combined value is after expenses (Tiger gross total-with-profit
 * minus sheet expenses + IBKR), matching Profit After Expenses and the
 * member cards' gets-back total; hero milestone progress uses it too.
 * The update check itself still compares the main-*.js
 * hash — that is automatic and cannot be forgotten; the version number
 * is for humans to track. (The page itself stays "Super Six"; S6D is
 * the Android app's name.)
 */
export const APP_VERSION = '1.0.49';

export type DataSource = 'loading' | 'live' | 'error';

/**
 * Challenge facts — config, not portfolio data. The challenge runs
 * Sep 2026 – Dec 2034 (100 months) toward $1,000,000. monthCurrent is
 * derived from the data's asOf date (Sep 2026 = month 1), never typed in.
 */
const CHALLENGE = {
  groupName: 'Super Six Investment Group',
  title: '100 Month – 1 Million Portfolio Challenge',
  period: 'Sep 2026 – Dec 2034',
  target: 1_000_000,
  monthTotal: 100,
  startYear: 2026,
  startMonth: 9, // September
} as const;

/** Challenge month (1-based) for a yyyy-MM-dd date; Sep 2026 = month 1. */
function monthCurrent(asOf: string): number {
  const m = asOf.match(/^(\d{4})-(\d{2})-\d{2}$/);
  const y = m ? +m[1] : new Date().getFullYear();
  const mo = m ? +m[2] : new Date().getMonth() + 1;
  return Math.max(1, (y - CHALLENGE.startYear) * 12 + (mo - CHALLENGE.startMonth) + 1);
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Combine several sheet rows for the same ticker into one row (IBKR only):
 * the sheet now lists one row per purchase, so a ticker bought twice
 * appears twice. The combined row sums shares / invested / unrealised /
 * realised / weight and keeps the individual lots in `transactions` for
 * the expandable detail. Price is the same on every lot, so the first
 * row's price stands. Single-lot tickers pass through with one entry.
 */
function groupRowsByTicker(rows: HoldingRow[]): HoldingRow[] {
  const byTicker = new Map<string, HoldingRow>();
  for (const r of rows) {
    const g = byTicker.get(r.ticker);
    const closed = /^closed$/i.test(r.transaction ?? '');
    const sign = /^sell$/i.test(r.transaction ?? '') ? -1 : 1;
    if (!g) {
      byTicker.set(r.ticker, {
        ...r,
        shares: closed ? 0 : sign * r.shares,
        invested: closed ? 0 : r.invested,
        unrealised: closed ? 0 : r.unrealised,
        weight: closed ? 0 : r.weight,
        transactions: [{ ...r }],
      });
    } else {
      if (!closed) {
        g.shares += sign * r.shares;
        g.invested = round2(g.invested + r.invested);
        g.unrealised = round2(g.unrealised + r.unrealised);
        g.weight += r.weight;
      }
      g.realised = round2(g.realised + r.realised);
      (g.transactions ?? []).push({ ...r });
    }
  }
  return [...byTicker.values()];
}

/**
 * Build one broker's snapshot from LIVE response data only. Closed /
 * zero-share positions are REMOVED from the list itself here (not merely
 * hidden at display): the rows the app holds contain only open positions.
 * Their realised P/L stays counted — totals come from the sheet totals
 * row, not from these rows. held/closed counts still describe the source
 * data, so the removal stays visible in the numbers.
 */
function buildSnapshot(
  key: 'tiger' | 'ibkr',
  name: string,
  tag: string,
  info: string,
  allRows: HoldingRow[],
  totalsIn: BrokerTotals,
  notes?: string[],
  noteInfo?: string,
): BrokerSnapshot {
  // Weights arrive from the sheet as FRACTIONS (AVGO 0.0887 = 8.87%) while
  // the app displays them as percents — since live data went on, "Top
  // holdings" showed them 100x too small (0.09% instead of 8.87%).
  // Normalise: if the largest weight is under 1, the column is fractional.
  const maxWeight = Math.max(0, ...allRows.map((r) => r.weight));
  const rows = maxWeight > 0 && maxWeight < 1
    ? allRows.map((r) => ({ ...r, weight: r.weight * 100 }))
    : allRows;
  const open = rows.filter((r) => r.shares > 0);
  const totals: BrokerTotals = {
    ...totalsIn,
    // Profit on contributed: (unrealised + realised) ÷ contributed.
    // The Apps Script does not return this; it is computed live here.
    profitPct: totalsIn.contributed
      ? round2(((totalsIn.unrealised + totalsIn.realised) / totalsIn.contributed) * 100)
      : 0,
  };
  return {
    key,
    name,
    tag,
    info,
    rows: open,
    closedRows: rows.filter((r) => r.shares === 0),
    totals,
    heldCount: open.length,
    closedCount: allRows.filter((r) => r.shares === 0).length,
    topHoldings: [...open]
      .sort((a, b) => b.weight - a.weight)
      .slice(0, 5)
      .map((r) => ({ ticker: r.ticker, label: `${r.weight.toFixed(2)}% · ${r.unrealised >= 0 ? '+' : '−'}$${Math.abs(Math.round(r.unrealised)).toLocaleString()}`, value: r.unrealised })),
    biggestMovers: [...open]
      .sort((a, b) => Math.abs(b.unrealised) - Math.abs(a.unrealised))
      .slice(0, 7)
      .map((r) => ({ ticker: r.ticker, label: `${r.unrealised >= 0 ? '+' : '−'}$${Math.abs(Math.round(r.unrealised)).toLocaleString()}`, value: r.unrealised })),
    notes,
    noteInfo,
  };
}

function snapshotFromResponse(res: PortfolioResponse): PortfolioData {
  const tigerRows = groupRowsByTicker(res.tiger.rows);
  // IBKR lists one row per purchase — group lots of the same ticker into
  // a single row (totals summed, lots kept in `transactions`).
  const ibkrRows = groupRowsByTicker(res.ibkr.rows);
  const tigerOpen = tigerRows.filter((r) => r.shares > 0);
  const ibkrOpen = ibkrRows.filter((r) => r.shares > 0);
  const tiger = buildSnapshot(
    'tiger',
    'Tiger — US Markets (USD)',
    'Tiger — US Markets (USD)',
    `${tigerOpen.length} tickers currently held. Closed / zero-share positions are not listed; their realised P/L stays in the totals. All amounts in USD.`,
    tigerRows,
    res.tiger.totals,
  );
  // IBKR account notes, all derived from the live rows/totals.
  const ibkrNotes = res.ibkr.totals.cashPct >= 40 ? ['Half the account is still cash'] : [];
  const nvdaIbkr = ibkrRows.find((r) => r.ticker === 'NVDA');
  const nvdaTigerClosed = tigerRows.find((r) => r.ticker === 'NVDA' && r.shares === 0);
  const onlyProfit = ibkrOpen.filter((r) => r.unrealised > 0);
  const ibkrNoteInfo = [
    res.ibkr.totals.cashPct >= 40 ? 'Half the account is still cash, waiting to be deployed.' : '',
    nvdaIbkr && nvdaTigerClosed
      ? `NVDA is still held here — it was fully sold in Tiger, realising +$${Math.round(nvdaTigerClosed.realised).toLocaleString()} there.`
      : '',
    onlyProfit.length === 1 ? `${onlyProfit[0].ticker} is the only IBKR holding currently in profit.` : '',
  ].filter(Boolean).join(' ') || undefined;
  const ibkr = buildSnapshot(
    'ibkr',
    'IBKR — US Markets (USD)',
    'IBKR — US Markets (USD)',
    `${ibkrOpen.length} tickers, all currently held. Account opened Sep – Nov 2026. All amounts in USD.`,
    ibkrRows,
    res.ibkr.totals,
    ibkrNotes,
    ibkrNoteInfo,
  );
  // Tiger totalWithProfit is GROSS (before sheet expenses, which already
  // left the cash balance); combined real value deducts expenses once.
  const expenses = tiger.totals.expenses ?? res.tiger.profitDashboard?.expensesUsd ?? 0;
  const combined = Math.round(tiger.totals.totalWithProfit - expenses + ibkr.totals.totalWithProfit);
  const challenge: ChallengeMeta = {
    groupName: CHALLENGE.groupName,
    title: CHALLENGE.title,
    period: CHALLENGE.period,
    target: CHALLENGE.target,
    monthCurrent: monthCurrent(res.asOf || ''),
    monthTotal: CHALLENGE.monthTotal,
    combined,
    combinedPct: +(combined / CHALLENGE.target * 100).toFixed(1),
    remaining: CHALLENGE.target - combined,
    invested: Math.round(tiger.totals.invested + ibkr.totals.invested),
    unrealised: Math.round((tiger.totals.unrealised + ibkr.totals.unrealised) * 100) / 100,
    realised: Math.round(tiger.totals.realised + ibkr.totals.realised),
  };
  return {
    tiger, ibkr,
    challenge,
    snapshotLabel: res.snapshotLabel || '',
    asOf: res.asOf || '',
    profitDashboard: normaliseProfitDashboard(res.tiger.profitDashboard),
  };
}

/**
 * Profit Dashboard block as sent by the Apps Script. Percent cells may be
 * stored as fractions (0.2987) or plain numbers (29.87) depending on the
 * sheet's formatting — normalise fractions to percents for display.
 */
function normaliseProfitDashboard(pd?: ProfitDashboard): ProfitDashboard | undefined {
  if (!pd) return undefined;
  const pct = (v?: number): number | undefined =>
    v === undefined ? undefined : (v !== 0 && Math.abs(v) < 1 ? round2(v * 100) : v);
  return {
    ...pd,
    profitPctUsd: pct(pd.profitPctUsd),
    profitPctAfterExpensesUsd: pct(pd.profitPctAfterExpensesUsd),
    profitPctSgd: pct(pd.profitPctSgd),
  };
}

@Injectable({ providedIn: 'root' })
export class PortfolioDataService {
  private http = inject(HttpClient);
  private platformId = inject(PLATFORM_ID);
  private isBrowser = isPlatformBrowser(this.platformId);

  /** Current portfolio data — null until a live fetch succeeds. There is
   *  no fallback snapshot: if the fetch fails the page stays empty. */
  readonly data = signal<PortfolioData | null>(null);
  /** 'loading' until the first fetch settles, then 'live' or 'error'. */
  readonly source = signal<DataSource>('loading');
  readonly loading = signal(false);
  readonly lastUpdated = signal<Date | null>(null);
  readonly lastError = signal<string | null>(null);

  private autoRefreshSub: Subscription | null = null;

  /** Fetch holdings from the Apps Script endpoint. On ANY failure the
   *  page is left empty (data stays null) — stale numbers are never shown. */
  fetchFromSheet(dataUrl: string = APPS_SCRIPT_DATA_URL): void {
    if (!dataUrl) {
      this.data.set(null);
      this.source.set('error');
      this.lastError.set('No data source configured — the Apps Script URL is missing.');
      return;
    }
    this.loading.set(true);
    this.http
      .get<PortfolioResponse>(dataUrl, { params: { t: String(Date.now()) } })
      .pipe(
        timeout(15000),
        catchError((err) => {
          this.data.set(null);
          this.source.set('error');
          this.lastError.set(err?.message ?? String(err));
          this.loading.set(false);
          return of(null);
        }),
      )
      .subscribe((res) => {
        this.loading.set(false);
        if (!res || !res.tiger?.rows || !res.ibkr?.rows) {
          this.data.set(null);
          this.source.set('error');
          this.lastError.set('Live data was empty or malformed — nothing shown.');
          return;
        }
        this.data.set(snapshotFromResponse(res));
        this.source.set('live');
        this.lastError.set(null);
        this.lastUpdated.set(new Date());
      });
  }

  /**
   * Manual refresh (the refresh icon button). Hybrid: always re-fetches the
   * sheet data (fast, keeps the current tab, scroll position and text size,
   * no re-login risk), and only reloads the page when a NEW BUILD exists.
   * A plain data refresh can never show a new deploy; a reload on every tap
   * resets the tab/font/scroll and can drop the user at the Access sign-in
   * if the 24-hour session expired. So: data first, then check the deployed
   * index.html for a different main-*.js hash, and reload (cache-busting)
   * only when one is found. Auto-refresh (15 min) stays data-only.
   */
  refresh(): void {
    this.fetchFromSheet();
    if (!this.isBrowser) return;
    void this.checkForUpdate().then((hasUpdate) => {
      if (hasUpdate && typeof window !== 'undefined') {
        window.location.href = window.location.pathname + '?v=' + Date.now();
      }
    });
  }

  /** True when the deployed index.html references a different main-*.js
   *  bundle than the one this page loaded — i.e. a new version is live. */
  private async checkForUpdate(): Promise<boolean> {
    try {
      const loaded = this.loadedMainHash();
      if (!loaded || typeof fetch === 'undefined') return false;
      const res = await fetch('/?v=' + Date.now(), { cache: 'no-store' });
      const html = await res.text();
      const deployed = html.match(/main-([A-Z0-9]+)\.js/)?.[1] ?? null;
      return !!deployed && deployed !== loaded;
    } catch {
      return false;
    }
  }

  /** Hash of the main-*.js bundle this page actually loaded. */
  private loadedMainHash(): string | null {
    if (typeof document === 'undefined') return null;
    const src = document.querySelector('script[src*="main-"]')?.getAttribute('src') ?? '';
    return src.match(/main-([A-Z0-9]+)\.js/)?.[1] ?? null;
  }

  /**
   * Start the 15-minute auto-refresh timer: fetch on load, then every 15 min.
   * Safe to call from a component's ngOnInit (browser only — no timer on the server, so SSR/build is unaffected).
   * Call stopAutoRefresh() in ngOnDestroy.
   */
  startAutoRefresh(intervalMs: number = AUTO_REFRESH_MS): void {
    this.stopAutoRefresh();
    this.fetchFromSheet();
    if (!this.isBrowser) return;
    this.autoRefreshSub = interval(intervalMs).subscribe(() => this.fetchFromSheet());
  }

  stopAutoRefresh(): void {
    this.autoRefreshSub?.unsubscribe();
    this.autoRefreshSub = null;
  }

  // --- Derived helpers (used by the combined overview) ---
  combinedValue(d: PortfolioData): number {
    const expenses = d.tiger.totals.expenses ?? d.profitDashboard?.expensesUsd ?? 0;
    return Math.round(d.tiger.totals.totalWithProfit - expenses + d.ibkr.totals.totalWithProfit);
  }
  sortedRows(rows: HoldingRow[], sort: string): HoldingRow[] {
    const list = [...rows];
    switch (sort) {
      case 'weight': return list.sort((a, b) => b.weight - a.weight);
      case 'unreal': return list.sort((a, b) => b.unrealised - a.unrealised);
      case 'unrealAsc': return list.sort((a, b) => a.unrealised - b.unrealised);
      case 'invested': return list.sort((a, b) => b.invested - a.invested);
      default: return list.sort((a, b) => a.ticker.localeCompare(b.ticker));
    }
  }
  filterByChips(rows: HoldingRow[], chips: string[]): HoldingRow[] {
    if (!chips.length) return rows;
    return rows.filter((r) => chips.includes(r.ticker.toUpperCase()));
  }
}
