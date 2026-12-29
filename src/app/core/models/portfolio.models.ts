export type ViewTab = 'both' | 'tiger' | 'ibkr';
export type BrokerKey = 'tiger' | 'ibkr';

/** One row of the sheet: ticker, price (string — DRAM is "NA" in the sheet), shares, invested, unrealised, realised, weight %. */
export interface HoldingRow {
  ticker: string;
  price: string | number;
  shares: number;
  invested: number;
  unrealised: number;
  realised: number;
  weight: number;
  /** Transaction date (IBKR Transaction Date column, col H) — present only when the deployed Apps Script sends it. */
  date?: string;
  /** 'Buy' | 'Sell' (sheet col P) — absent means Buy (older rows / Tiger). */
  transaction?: string;
  /** Sell date (sheet col J) for round-trip Closed rows; date = buy date. */
  sellDate?: string;
  /** Individual purchase lots, when several sheet rows share this ticker (IBKR only). The row itself carries the summed totals. */
  transactions?: HoldingRow[];
}

export interface BrokerTotals {
  invested: number;
  unrealised: number;
  /** Sheet side-column total, NOT the row sum (Tiger row-sum realised is $7,219.19; sheet total is $14,249.61). */
  realised: number;
  /** Tiger: "Total with profit" $127,933.31. IBKR: account value $13,678.39. */
  totalWithProfit: number;
  cash: number;
  cashPct: number;
  equityPct: number;
  /** Tiger: total contributed $100,782.50. IBKR: total amount $13,916.16. */
  contributed: number;
  /** Sheet "Total Amount" SGD column (col J), when the feed carries it. */
  contributedSgd?: number;
  contributedLabel: string;
  expenses?: number;
  profitPct?: number;
}

export interface HighlightItem { ticker: string; label: string; value: number; }

export interface BrokerSnapshot {
  key: BrokerKey;
  name: string;
  tag: string;
  info: string;
  rows: HoldingRow[];
  /** Closed (0-share) positions, kept for the Closed positions section. */
  closedRows: HoldingRow[];
  totals: BrokerTotals;
  heldCount: number;
  closedCount: number;
  topHoldings: HighlightItem[];
  biggestMovers: HighlightItem[];
  /** IBKR only: account-notes lines. */
  notes?: string[];
  noteInfo?: string;
}

/**
 * Profit Dashboard block from the Tiger tab (Group column values, read by
 * the Apps Script from the sheet's own labels). Individual = Group / 6,
 * computed in the app. Any field may be missing if its label was not
 * found; the app then derives the USD rows from the Tiger totals and
 * hides the SGD rows.
 */
export interface ProfitDashboard {
  investmentUsd?: number;
  investmentSgd?: number;
  realisedUsd?: number;
  unrealisedUsd?: number;
  totalWithProfitUsd?: number;
  profitPctUsd?: number;
  expensesUsd?: number;
  profitAfterExpensesUsd?: number;
  profitPctAfterExpensesUsd?: number;
  profitAfterExpensesSgd?: number;
  profitPctSgd?: number;
}

export interface ChallengeMeta {  groupName: string;
  title: string;
  period: string;
  target: number;
  monthCurrent: number;
  monthTotal: number;
  combined: number;
  combinedPct: number;
  remaining: number;
  invested: number;
  unrealised: number;
  realised: number;
}

export interface PortfolioData {
  tiger: BrokerSnapshot;
  ibkr: BrokerSnapshot;
  challenge: ChallengeMeta;
  snapshotLabel: string;
  asOf: string;
  /** Profit Dashboard block from the Tiger tab, when the feed carries it. */
  profitDashboard?: ProfitDashboard;
}

/** Shape returned by the Apps Script web app (docs/apps-script/Code.gs). */
export interface PortfolioResponse {
  tiger: { rows: HoldingRow[]; totals: BrokerTotals; profitDashboard?: ProfitDashboard };
  ibkr: { rows: HoldingRow[]; totals: BrokerTotals };
  snapshotLabel: string;
  asOf: string;
  challenge?: Partial<ChallengeMeta>;
}
