import { Component, Input, inject } from '@angular/core';
import { StatGridComponent, type StatItem } from '../../shared/components/stat-grid/stat-grid.component';
import { EquityCashSplitComponent } from '../../shared/components/equity-cash-split/equity-cash-split.component';
import { BenchmarkChartComponent } from '../benchmark-chart/benchmark-chart.component';
import { PortfolioDataService } from '../../core/services/portfolio-data.service';
import { PortfolioFormatPipe } from '../../shared/pipes/portfolio-format.pipe';
import type { PortfolioData } from '../../core/models/portfolio.models';

/** "Both brokers" panel: combined totals only (no holdings list). */
@Component({
  selector: 'app-combined-overview',
  standalone: true,
  imports: [StatGridComponent, EquityCashSplitComponent, BenchmarkChartComponent],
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
}
