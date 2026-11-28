import { Component, Input, OnInit, PLATFORM_ID, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { HttpClient } from '@angular/common/http';

export interface BenchmarkPoint {
  date: string;
  label: string;
  voo: number | null;
  qqq: number | null;
}

export interface BenchmarkSection {
  note: string;
  closes: Record<string, number>;
  closeSources: string;
}

export interface BenchmarkHistory {
  currency: string;
  voo: BenchmarkSection;
  qqq: BenchmarkSection;
  points: BenchmarkPoint[];
}

type SeriesKey = 'voo' | 'qqq';

interface SeriesDef {
  key: SeriesKey;
  name: string;
  color: string;
  width: number;
  dashed: boolean;
}

/**
 * One index frame: VOO or QQQ, daily closing price since Sep 2026, in USD.
 * Just the index — no money, no seed, no comparison. The Both tab shows
 * the two frames side by side. Drawn in code (inline SVG, no chart
 * library), same as the milestone strip. Data comes from
 * public/benchmark-history.json, so a new month is a data edit + push,
 * not a code change. If the JSON fails to load the whole section hides;
 * the rest of the page is unaffected.
 */
@Component({
  selector: 'app-benchmark-chart',
  standalone: true,
  templateUrl: './benchmark-chart.component.html',
  styleUrl: './benchmark-chart.component.scss',
})
export class BenchmarkChartComponent implements OnInit {
  private http = inject(HttpClient);
  private platformId = inject(PLATFORM_ID);

  /** Which ETF this frame compares against: 'VOO' or 'QQQ'. */
  @Input() benchmark: 'VOO' | 'QQQ' = 'VOO';

  protected history = signal<BenchmarkHistory | null>(null);

  /** The benchmark line's key in each point ('voo' or 'qqq'). */
  protected get benchKey(): 'voo' | 'qqq' {
    return this.benchmark === 'VOO' ? 'voo' : 'qqq';
  }

  /** The benchmark's section of the JSON (note + closes). */
  protected get benchData(): BenchmarkSection | null {
    const h = this.history();
    return h ? h[this.benchKey] : null;
  }

  /** Frame heading: full ETF name. */
  protected get benchHeading(): string {
    return this.benchmark === 'VOO' ? 'VOO — Vanguard S&P 500 ETF' : 'QQQ — Nasdaq 100';
  }

  /** SVG geometry (viewBox 640 x 300). */
  protected readonly padL = 54;
  protected readonly padR = 10;
  protected readonly padT = 16;
  protected readonly padB = 30;
  protected readonly plotW = 640 - 54 - 10;
  protected readonly plotH = 300 - 16 - 30;

  ngOnInit(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    this.http.get<BenchmarkHistory>('benchmark-history.json').subscribe({
      next: (h) => { if (h?.points?.length) this.history.set(h); },
      error: () => { /* section stays hidden */ },
    });
  }

  protected get series(): SeriesDef[] {
    return [
      { key: this.benchKey, name: this.benchmark, color: '#0f766e', width: 2.5, dashed: false },
    ];
  }

  private get points(): BenchmarkPoint[] {
    return this.history()?.points ?? [];
  }

  private time(date: string): number {
    return new Date(date + 'T00:00:00').getTime();
  }

  private get t0(): number {
    return Math.min(...this.points.map((p) => this.time(p.date)));
  }

  private get t1(): number {
    return Math.max(...this.points.map((p) => this.time(p.date)));
  }

  protected x(date: string): number {
    const span = this.t1 - this.t0 || 1;
    return this.padL + ((this.time(date) - this.t0) / span) * this.plotW;
  }

  private get allValues(): number[] {
    const v: number[] = [];
    for (const p of this.points) {
      const val = p[this.benchKey];
      if (val != null) v.push(val);
    }
    return v;
  }

  /** Y range, snapped to $50 steps so the grid stays round. */
  protected get yMin(): number {
    return Math.floor(Math.min(...this.allValues) / 50) * 50;
  }

  protected get yMax(): number {
    return Math.ceil(Math.max(...this.allValues) / 50) * 50;
  }

  protected y(value: number): number {
    const span = this.yMax - this.yMin || 1;
    return this.padT + (1 - (value - this.yMin) / span) * this.plotH;
  }

  /** Gridlines every $50 across the range. */
  protected get gridlines(): { value: number; y: number; label: string }[] {
    const out = [];
    for (let v = this.yMin; v <= this.yMax; v += 50) {
      out.push({ value: v, y: Math.round(this.y(v) * 10) / 10, label: `$${v}` });
    }
    return out;
  }

  /** SVG path for one line; breaks wherever a point is null. */
  protected pathFor(key: SeriesKey): string {
    let d = '';
    let penDown = false;
    for (const p of this.points) {
      const v = p[key];
      if (v == null) { penDown = false; continue; }
      const px = Math.round(this.x(p.date) * 10) / 10;
      const py = Math.round(this.y(v) * 10) / 10;
      d += penDown ? ` L${px},${py}` : ` M${px},${py}`;
      penDown = true;
    }
    return d;
  }

  /**
   * Dots for the line, only at key points (first, last, last of a month).
   * The line is daily, so a dot on every point would be clutter.
   */
  protected dotsFor(key: SeriesKey): { date: string; x: number; y: number }[] {
    const pts = this.points;
    return pts
      .filter((p, i) => {
        if (p[key] == null) return false;
        if (i === 0 || i === pts.length - 1) return true;
        const next = pts[i + 1];
        return !!next && next.date.slice(0, 7) !== p.date.slice(0, 7);
      })
      .map((p) => ({ date: p.date, x: Math.round(this.x(p.date) * 10) / 10, y: Math.round(this.y(p[key] as number) * 10) / 10 }));
  }

  /** Last recorded point of one line (for the legend + value label). */
  protected lastOf(key: SeriesKey): { date: string; label: string; value: number } | null {
    for (let i = this.points.length - 1; i >= 0; i--) {
      const v = this.points[i][key];
      if (v != null) return { date: this.points[i].date, label: this.points[i].label, value: v };
    }
    return null;
  }

  /** X labels: first point, last point, and the last point of each month. */
  protected get xLabels(): { date: string; x: number; label: string }[] {
    const pts = this.points;
    return pts
      .filter((p, i) => {
        if (i === 0 || i === pts.length - 1) return true;
        const next = pts[i + 1];
        return next && next.date.slice(0, 7) !== p.date.slice(0, 7);
      })
      .map((p) => ({ date: p.date, x: Math.round(this.x(p.date) * 10) / 10, label: p.label }));
  }

  /** Legend text: latest closing price. */
  protected latestLabel(key: SeriesKey): string {
    const last = this.lastOf(key);
    return last ? `$${last.value.toLocaleString('en-SG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} · ${last.label}` : '—';
  }

  /** Plain-language summary for screen readers. */
  protected get ariaLabel(): string {
    const s = this.lastOf(this.benchKey);
    return s
      ? `${this.benchHeading} closing price since September 2026, in US dollars. Latest close $${s.value.toLocaleString('en-SG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} on ${s.label}.`
      : `${this.benchHeading} closing price since September 2026, in US dollars.`;
  }
}
