import { Component, Input } from '@angular/core';
import { StatGridComponent, type StatItem } from '../../shared/components/stat-grid/stat-grid.component';
import { EquityCashSplitComponent } from '../../shared/components/equity-cash-split/equity-cash-split.component';
import { PortfolioFormatPipe } from '../../shared/pipes/portfolio-format.pipe';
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
  contributed: string;
  profit: string;
  profitPct: string;
  getsBack: string;
  profitClass: 'pos' | 'neg';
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
  private fmt = new PortfolioFormatPipe();

  protected get stats(): StatItem[] {
    // Every number here is computed live — no hardcoded percentages.
    // Bars show each figure as % of its base (value for invested, invested
    // for the P/L rows), capped at 100.
    const c = this.data.challenge;
    const t = this.data.tiger.totals;
    const i = this.data.ibkr.totals;
    const unrealPct = c.invested ? +((c.unrealised / c.invested) * 100).toFixed(1) : 0;
    const realisedPct = c.invested ? +((c.realised / c.invested) * 100).toFixed(1) : 0;
    const investedPct = c.combined ? +((c.invested / c.combined) * 100).toFixed(1) : 0;
    return [
      { label: 'Combined value', value: this.fmt.transform(c.combined, 'usd'), barPct: c.combinedPct, barColor: 'var(--gold)', graphLabel: `${c.combinedPct}% of $1M`, sub: `Tiger ${this.fmt.transform(t.totalWithProfit, 'usd')} · IBKR ${this.fmt.transform(i.totalWithProfit, 'usd')}` },
      { label: 'Total invested', value: this.fmt.transform(c.invested, 'usd'), barPct: investedPct, barColor: 'var(--tiger)', graphLabel: `${investedPct}% of value`, sub: `Tiger ${this.fmt.transform(t.invested, 'usd')} · IBKR ${this.fmt.transform(i.invested, 'usd')}` },
      { label: 'Unrealised P/L', value: this.fmt.transform(c.unrealised, 'signed'), valueClass: c.unrealised >= 0 ? 'pos' : 'neg', barPct: Math.min(100, Math.abs(unrealPct)), barColor: 'var(--green)', graphLabel: `${unrealPct >= 0 ? '+' : ''}${unrealPct}% on invested`, graphLabelClass: 'pos', sub: `Tiger ${this.fmt.transform(t.unrealised, 'signed')} · IBKR ${this.fmt.transform(i.unrealised, 'signed')}` },
      { label: 'Realised P/L', value: this.fmt.transform(c.realised, 'signed'), valueClass: 'pos', barPct: Math.min(100, Math.abs(realisedPct)), barColor: 'var(--green)', graphLabel: `+${realisedPct}% on invested`, graphLabelClass: 'pos', sub: i.realised === 0 ? 'All from Tiger so far' : `Tiger ${this.fmt.transform(t.realised, 'signed')} · IBKR ${this.fmt.transform(i.realised, 'signed')}` },
    ];
  }

  /**
   * Combined equity/cash split (28 Nov 2026, Senthil's ask): the Both tab
   * showed no split while Tiger/IBKR tabs did. Computed live from the two
   * brokers' totals: cash and contributed are plain sums; the percentages
   * are shares of the COMBINED value (total with profit), so equity +
   * cash = 100%. Note the per-broker tabs use the sheet's own side-panel
   * fractions instead, so the combined % is not a blend of the two tabs'
   * % — it is the same split measured on the combined value.
   */
  protected get split(): { equityPct: number; cashPct: number; cash: number; contributed: number } {
    const t = this.data.tiger.totals;
    const i = this.data.ibkr.totals;
    const cash = Math.round((t.cash + i.cash) * 100) / 100;
    const contributed = Math.round((t.contributed + i.contributed) * 100) / 100;
    const value = t.totalWithProfit + i.totalWithProfit;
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
    const t = this.data.tiger.totals;
    const pd = this.data.profitDashboard;
    const expenses = pd?.expensesUsd ?? t.expenses ?? 0;
    const investment = pd?.investmentUsd ?? t.contributed;
    const realised = pd?.realisedUsd ?? t.realised + expenses;
    const unrealised = pd?.unrealisedUsd ?? t.unrealised;
    const totalWithProfit = pd?.totalWithProfitUsd ?? investment + realised + unrealised;
    const afterExpenses = pd?.profitAfterExpensesUsd ?? totalWithProfit - expenses;
    const pctOf = (v: number): number => (investment ? (v / investment) * 100 : 0);
    const profitPct = pd?.profitPctUsd ?? pctOf(realised + unrealised);
    const profitPctAfter = pd?.profitPctAfterExpensesUsd ?? pctOf(realised + unrealised - expenses);

    const money = (v: number): string =>
      v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const pct = (v: number): string => v.toFixed(2);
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
    if (pd?.profitAfterExpensesSgd !== undefined) {
      rows.push(row('Profit After Expenses (SGD)', pd.profitAfterExpensesSgd, 'green'));
      if (pd.profitPctSgd !== undefined) {
        rows.push(row('Profit % (SGD)', pd.profitPctSgd, 'pct', true));
      }
    }
    return rows;
  }

  /**
   * Per-member cards under the Profit Dashboard (Senthil, 19 Dec 2026):
   * the six Super Six members by name, equal shares (group / 6), each with
   * what they get back in USD and SGD and the profit/loss %.
   */
  protected get memberCards(): MemberCard[] {
    const t = this.data.tiger.totals;
    const pd = this.data.profitDashboard;
    const expenses = pd?.expensesUsd ?? t.expenses ?? 0;
    const investment = pd?.investmentUsd ?? t.contributed;
    const realised = pd?.realisedUsd ?? t.realised + expenses;
    const unrealised = pd?.unrealisedUsd ?? t.unrealised;
    const totalWithProfit = pd?.totalWithProfitUsd ?? investment + realised + unrealised;
    const afterExpenses = pd?.profitAfterExpensesUsd ?? totalWithProfit - expenses;
    const pctAfter = pd?.profitPctAfterExpensesUsd ??
      (investment ? ((realised + unrealised - expenses) / investment) * 100 : 0);

    const money = (v: number): string =>
      v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const pct = (v: number): string => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(2) + '%';

    const investedEach = investment / 6;
    const getsUsdEach = afterExpenses / 6;
    const getsSgdEach = pd?.profitAfterExpensesSgd !== undefined ? pd.profitAfterExpensesSgd / 6 : undefined;
    // SGD contributed per member: sheet data only (Profit Dashboard
    // "Investment Amount (SGD)" row if present, else the sheet's
    // "Total Amount" SGD column). No hardcoding, no derivation.
    const contributedSgdGroup = pd?.investmentSgd ?? t.contributedSgd;
    const contributedSgdEach = contributedSgdGroup ? contributedSgdGroup / 6 : undefined;

    const signed = (v: number): string => (v >= 0 ? '+' : '−') + money(Math.abs(v));
    const profitUsdEach = getsUsdEach - investedEach;
    const profitSgdEach = getsSgdEach !== undefined && contributedSgdEach !== undefined
      ? getsSgdEach - contributedSgdEach
      : undefined;

    return MEMBER_NAMES.map((name) => ({
      name,
      initial: name.charAt(0),
      contributed: money(investedEach) + ' USD' + (contributedSgdEach !== undefined ? ' · ' + money(contributedSgdEach) + ' SGD' : ''),
      profit: signed(profitUsdEach) + ' USD' + (profitSgdEach !== undefined ? ' · ' + signed(profitSgdEach) + ' SGD' : ''),
      profitPct: pct(pctAfter) + ' USD' + (pd?.profitPctSgd !== undefined ? ' · ' + pct(pd.profitPctSgd) + ' SGD' : ''),
      getsBack: money(getsUsdEach) + ' USD' + (getsSgdEach !== undefined ? ' · ' + money(getsSgdEach) + ' SGD' : ''),
      profitClass: pctAfter >= 0 ? 'pos' : 'neg',
    }));
  }
}

