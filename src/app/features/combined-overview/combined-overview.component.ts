import { Component, Input } from '@angular/core';
import { StatGridComponent, type StatItem } from '../../shared/components/stat-grid/stat-grid.component';
import { EquityCashSplitComponent } from '../../shared/components/equity-cash-split/equity-cash-split.component';
import { PortfolioFormatPipe } from '../../shared/pipes/portfolio-format.pipe';
import { MEMBER_PHOTOS } from '../../shared/member-photos';
import type { PortfolioData } from '../../core/models/portfolio.models';

export interface ProfitRow {
  label: string;
  group: string;
  individual: string;
  kind: 'body' | 'total' | 'pct' | 'green';
}

export interface MemberCard {
  name: string;
  initial: string;
  photo?: string;
  contributed: string;
  profit: string;
  profitPct: string;
  getsBack: string;
  profitClass: 'pos' | 'neg';
  /** SGD view only: currency-conversion gain/loss note + explanation. */
  fxNote?: string;
  fxSub?: string;
  fxClass?: 'pos' | 'neg';
}

/** The six Super Six members, in Senthil's order (19 Dec 2026). Equal shares. */
const MEMBER_NAMES = ['Senthil Mondae', 'Harshini', 'Raj Kumar', 'Venkatesh', 'Kousik', 'Prasanna'];

/** "Both brokers" panel: combined totals + Profit Dashboard table. */
@Component({
  selector: 'app-combined-overview',
  standalone: true,
  imports: [StatGridComponent, EquityCashSplitComponent],
  templateUrl: './combined-overview.component.html',
  styleUrl: './combined-overview.component.scss',
})
export class CombinedOverviewComponent {
  @Input({ required: true }) data!: PortfolioData;
  /** Member cards show one currency at a time; USD by default. */
  protected currency: 'USD' | 'SGD' = 'USD';
  protected setCurrency(c: 'USD' | 'SGD'): void {
    this.currency = c;
  }
  private fmt = new PortfolioFormatPipe();

  protected get stats(): StatItem[] {
    // Every number here is computed live — no hardcoded percentages.
    // Bars show each figure as % of its base (value for invested, invested
    // for the P/L rows), capped at 100.
    const c = this.data.challenge;
    const t = this.data.tiger.totals;
    const i = this.data.ibkr.totals;
    const investedPct = c.combined ? +((c.invested / c.combined) * 100).toFixed(1) : 0;
    // Total profit (19 Dec 2026, Senthil's choice): Unrealised + Realised
    // merged into one card; realised is already net of expenses, so this
    // is profit after expenses. % is on contributed, matching the Profit
    // Dashboard table. Cash takes the fourth slot.
    // Realised here is GROSS (sheet block figure); expenses (sheet N25,
    // via totals.expenses) must come off to match Profit After Expenses.
    const expenses = t.expenses ?? this.data.profitDashboard?.expensesUsd ?? 0;
    // Headline is gross (before expenses); after-expenses goes in small print.
    const totalProfit = Math.round((c.unrealised + c.realised) * 100) / 100;
    const profitAfterExpenses = Math.round((totalProfit - expenses) * 100) / 100;
    const contributed = (t.contributed ?? 0) + (i.contributed ?? 0);
    const contributedSgd = (t.contributedSgd ?? 0) + (i.contributedSgd ?? 0);
    const profitPct = contributed ? +((totalProfit / contributed) * 100).toFixed(2) : 0;
    const profitAfterPct = contributed ? +((profitAfterExpenses / contributed) * 100).toFixed(2) : 0;
    const cash = Math.round((t.cash + i.cash) * 100) / 100;
    const cashPct = c.combined ? +((cash / c.combined) * 100).toFixed(1) : 0;
    return [
      { label: 'Portfolio Profit', value: `${this.fmt.transform(totalProfit, 'signed')} (${profitPct >= 0 ? '+' : ''}${profitPct}%)`, valueClass: totalProfit >= 0 ? 'pos' : 'neg', barPct: Math.min(100, Math.abs(profitPct)), barColor: 'var(--green)', graphLabel: '% profit on total contribution', graphLabelClass: totalProfit >= 0 ? 'pos' : 'neg', sub: `Unrealised ${this.fmt.transform(c.unrealised, 'signed')} · Realised ${this.fmt.transform(c.realised, 'signed')} · Expenses ${this.fmt.transform(-expenses, 'signed')}`, note: `${this.fmt.transform(profitAfterExpenses, 'signed')} (${profitAfterPct >= 0 ? '+' : ''}${profitAfterPct}%) after expenses` },
      { label: 'Portfolio Investment', value: this.fmt.transform(c.invested, 'usd') + ' USD', barPct: investedPct, barColor: 'var(--tiger)', graphLabel: `${investedPct}% of value`, sub: `Tiger ${this.fmt.transform(t.invested, 'usd')} · IBKR ${this.fmt.transform(i.invested, 'usd')}`, note: `Total portfolio ${this.fmt.transform(c.invested + c.unrealised, 'usd')} USD (investment + unrealised profit)` },
      { label: 'Portfolio Cash Holdings', value: this.fmt.transform(cash, 'usd') + ' USD', barPct: Math.min(100, Math.abs(cashPct)), barColor: 'var(--teal)', graphLabel: `${cashPct}% cash of portfolio`, sub: `Tiger ${this.fmt.transform(t.cash, 'usd')} · IBKR ${this.fmt.transform(i.cash, 'usd')}`, note: '* including expenses' },
      { label: 'Portfolio Contribution', value: this.fmt.transform(contributed, 'usd') + ' USD', barPct: Math.min(100, contributed / 10000), barColor: 'var(--gold)', graphLabel: `${(contributed / 10000).toFixed(1)}% of $1M contributed`, sub: `Individual contribution ${this.fmt.transform(contributed / 6, 'usd')} USD`, note: contributedSgd ? `${this.fmt.transform(contributedSgd / 6, 'usd').replace('$', '')} SGD per member` : undefined },
    ];
  }

  /**
   * Combined equity/cash split (28 Nov 2026, Senthil's ask): the Both tab
   * showed no split while Tiger/IBKR tabs did. Computed live from the two
   * brokers' totals: cash and contributed are plain sums; the percentages
   * are shares of the COMBINED value (after expenses), so equity +
   * cash = 100%. Note the per-broker tabs use the sheet's own side-panel
   * fractions instead, so the combined % is not a blend of the two tabs'
   * % — it is the same split measured on the combined value.
   */
  protected get split(): { equityPct: number; cashPct: number; cash: number; contributed: number } {
    const t = this.data.tiger.totals;
    const i = this.data.ibkr.totals;
    const cash = Math.round((t.cash + i.cash) * 100) / 100;
    const contributed = Math.round((t.contributed + i.contributed) * 100) / 100;
    const expenses = t.expenses ?? this.data.profitDashboard?.expensesUsd ?? 0;
    const value = t.totalWithProfit - expenses + i.totalWithProfit;
    const cashPct = value ? Math.round((cash / value) * 10000) / 100 : 0;
    return { equityPct: Math.round((100 - cashPct) * 100) / 100, cashPct, cash, contributed };
  }

  /**
   * Profit Dashboard table (19 Dec 2026, Senthil's ask — replaces the
   * VOO/QQQ index charts on this tab). Content is the Profit Dashboard
   * block from the Tiger tab, read live by the Apps Script; Individual is
   * Group / 6. Until the script is redeployed with the block reader, the
   * USD rows are derived from the Tiger totals with the sheet's own
   * formulas (realised shown gross, expenses deducted below) and the SGD
   * rows are hidden — they need the sheet's USD/SGD rate.
   */
  protected get profitRows(): ProfitRow[] {
    // Combined Tiger + IBKR (Senthil, 19 Dec 2026), matching the member
    // cards below. Tiger figures from the sheet's Profit Dashboard block;
    // IBKR from its tab totals. Expenses are Tiger's (IBKR has none in
    // the sheet). SGD gets-back: Tiger sheet SGD + IBKR USD value at the
    // Tiger block's implied rate; SGD % against combined SGD contributed
    // from both tabs' "Total Amount" SGD columns.
    const t = this.data.tiger.totals;
    const ib = this.data.ibkr.totals;
    const pd = this.data.profitDashboard;
    const expenses = pd?.expensesUsd ?? t.expenses ?? 0;
    const tigerInvestment = pd?.investmentUsd ?? t.contributed;
    const tigerRealised = pd?.realisedUsd ?? t.realised + expenses;
    const tigerUnrealised = pd?.unrealisedUsd ?? t.unrealised;
    const tigerAfterExpenses = pd?.profitAfterExpensesUsd ??
      tigerInvestment + tigerRealised + tigerUnrealised - expenses;

    const investment = tigerInvestment + ib.contributed;
    const realised = tigerRealised + ib.realised;
    const unrealised = tigerUnrealised + ib.unrealised;
    const totalWithProfit = investment + realised + unrealised;
    const afterExpenses = totalWithProfit - expenses;
    const pctOf = (v: number): number => (investment ? (v / investment) * 100 : 0);
    const profitPct = pctOf(realised + unrealised);
    const profitPctAfter = pctOf(realised + unrealised - expenses);

    const money = (v: number): string =>
      v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const pct = (v: number): string => v.toFixed(2) + '%';
    const row = (label: string, value: number, kind: ProfitRow['kind'], isPct = false): ProfitRow => ({
      label,
      group: isPct ? pct(value) : money(value),
      individual: isPct ? pct(value) : money(value / 6),
      kind,
    });

    const rows: ProfitRow[] = [
      row('Investment Amount (USD)', investment, 'body'),
      row('Realised Profit (USD)', realised, 'body'),
      row('Un-Realised Profit (USD)', unrealised, 'body'),
      row('Total With Profit (USD)', totalWithProfit, 'total'),
      row('Profit % (USD)', profitPct, 'pct', true),
      row('Total Expenses / Distribution (USD)', expenses, 'body'),
      row('Profit After Expenses (USD)', afterExpenses, 'body'),
      row('Profit % After Expenses (USD)', profitPctAfter, 'body', true),
    ];
    const impliedRate = pd?.profitAfterExpensesSgd && tigerAfterExpenses
      ? pd.profitAfterExpensesSgd / tigerAfterExpenses
      : undefined;
    const tigerContributedSgd = pd?.investmentSgd ?? t.contributedSgd;
    const contributedSgd = tigerContributedSgd && ib.contributedSgd
      ? tigerContributedSgd + ib.contributedSgd
      : undefined;
    if (pd?.profitAfterExpensesSgd !== undefined && impliedRate) {
      const afterExpensesSgd = pd.profitAfterExpensesSgd + ib.totalWithProfit * impliedRate;
      rows.push(row('Profit After Expenses (SGD)', afterExpensesSgd, 'green'));
      if (contributedSgd) {
        rows.push(row('Profit % (SGD)', ((afterExpensesSgd - contributedSgd) / contributedSgd) * 100, 'pct', true));
      }
    }
    return rows;
  }

  /**
   * Per-member cards under the Profit Dashboard (Senthil, 19 Dec 2026):
   * the six Super Six members by name, equal shares (group / 6) of
   * Tiger + IBKR combined: contributed, profit, profit %, gets back,
   * in USD and SGD.
   */
  protected get memberCards(): MemberCard[] {
    // Combined Tiger + IBKR (Senthil, 19 Dec 2026): the Profit Dashboard
    // table above stays the Tiger sheet block as-is; the member cards
    // show each person's share of BOTH brokers together.
    const t = this.data.tiger.totals;
    const ib = this.data.ibkr.totals;
    const pd = this.data.profitDashboard;
    const expenses = pd?.expensesUsd ?? t.expenses ?? 0;
    const tigerInvestment = pd?.investmentUsd ?? t.contributed;
    const realised = pd?.realisedUsd ?? t.realised + expenses;
    const unrealised = pd?.unrealisedUsd ?? t.unrealised;
    const totalWithProfit = pd?.totalWithProfitUsd ?? tigerInvestment + realised + unrealised;
    const tigerAfterExpenses = pd?.profitAfterExpensesUsd ?? totalWithProfit - expenses;

    const money = (v: number): string =>
      v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const pct = (v: number): string => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(2) + '%';
    const signed = (v: number): string => (v >= 0 ? '+' : '−') + money(Math.abs(v));

    // Contributed: sheet data only, both brokers. SGD from the sheet's
    // "Total Amount" SGD columns (Tiger + IBKR tabs). No hardcoding.
    const contributedUsdGroup = tigerInvestment + ib.contributed;
    const tigerContributedSgd = pd?.investmentSgd ?? t.contributedSgd;
    const contributedSgdGroup = tigerContributedSgd && ib.contributedSgd
      ? tigerContributedSgd + ib.contributedSgd
      : undefined;

    // Gets back: Tiger profit-after-expenses + IBKR account value.
    // SGD: Tiger sheet SGD figure + IBKR USD value at the sheet's own
    // implied USD/SGD rate (Tiger SGD / Tiger USD from the block).
    const getsUsdGroup = tigerAfterExpenses + ib.totalWithProfit;
    const impliedRate = pd?.profitAfterExpensesSgd && tigerAfterExpenses
      ? pd.profitAfterExpensesSgd / tigerAfterExpenses
      : undefined;
    const getsSgdGroup = pd?.profitAfterExpensesSgd !== undefined && impliedRate
      ? pd.profitAfterExpensesSgd + ib.totalWithProfit * impliedRate
      : undefined;

    const contributedUsdEach = contributedUsdGroup / 6;
    const contributedSgdEach = contributedSgdGroup ? contributedSgdGroup / 6 : undefined;
    const getsUsdEach = getsUsdGroup / 6;
    const getsSgdEach = getsSgdGroup !== undefined ? getsSgdGroup / 6 : undefined;
    const profitUsdEach = getsUsdEach - contributedUsdEach;
    const profitSgdEach = getsSgdEach !== undefined && contributedSgdEach !== undefined
      ? getsSgdEach - contributedSgdEach
      : undefined;
    const profitPctUsd = contributedUsdGroup
      ? ((getsUsdGroup - contributedUsdGroup) / contributedUsdGroup) * 100
      : 0;
    const profitPctSgd = getsSgdGroup !== undefined && contributedSgdGroup
      ? ((getsSgdGroup - contributedSgdGroup) / contributedSgdGroup) * 100
      : undefined;

    // Currency-conversion effect for the SGD view: contributions went in
    // at contributedSgd/contributedUsd, value today converts at the sheet's
    // implied rate. The gap is the FX gain/loss inside the SGD profit.
    const contributionRate = contributedSgdGroup && contributedUsdGroup
      ? contributedSgdGroup / contributedUsdGroup
      : undefined;
    const fxPct = impliedRate && contributionRate
      ? (impliedRate / contributionRate - 1) * 100
      : undefined;
    const fxAmountEach = profitSgdEach !== undefined && impliedRate
      ? profitSgdEach - profitUsdEach * impliedRate
      : undefined;

    const inSgd = this.currency === 'SGD' && contributedSgdEach !== undefined;
    return MEMBER_NAMES.map((name) => ({
      name,
      initial: name.charAt(0),
      photo: MEMBER_PHOTOS[name],
      contributed: money(inSgd ? contributedSgdEach! : contributedUsdEach) + ' ' + (inSgd ? 'SGD' : 'USD'),
      profit: signed(inSgd ? profitSgdEach! : profitUsdEach) + ' ' + (inSgd ? 'SGD' : 'USD'),
      profitPct: pct(inSgd && profitPctSgd !== undefined ? profitPctSgd : profitPctUsd),
      getsBack: money(inSgd ? getsSgdEach! : getsUsdEach) + ' ' + (inSgd ? 'SGD' : 'USD'),
      profitClass: (inSgd && profitPctSgd !== undefined ? profitPctSgd : profitPctUsd) >= 0 ? 'pos' : 'neg',
      fxNote: inSgd && fxPct !== undefined
        ? 'Currency conversion ' + (fxPct >= 0 ? 'gain ' : 'loss ') + pct(fxPct) + ' *'
        : undefined,
      fxSub: inSgd && fxPct !== undefined
        ? '* If realised the final settlement in SGD (USD is the base portfolio currency) — this is the conversion profit / loss you would incur.'
        : undefined,
      fxClass: fxPct !== undefined && fxPct >= 0 ? 'pos' : 'neg',
    }));
  }
}

