import { Component, OnInit, PLATFORM_ID, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { HttpClient } from '@angular/common/http';

export interface BenchmarkPoint {
  date: string;
  label: string;
  invested: number | null;
  sp500: number | null;
  ours: number | null;
}

export interface BenchmarkHistory {
  currency: string;
  fxUsdSgd: number;
  fxNote: string;
  seed: { usd: number; monthlySgd: number; note: string; sources: string };
  sp500: { note: string; closes: Record<string, number>; closeSources: string };
  oursNote: string;
  points: BenchmarkPoint[];
}

type SeriesKey = 'ours' | 'sp500' | 'invested';

interface SeriesDef {
  key: SeriesKey;
  name: string;
  color: string;
  width: number;
  dashed: boolean;
}

/**
 * "Us vs the S&P 500" — same money, two destinations, since Sep 2026, in SGD.
 * Drawn in code (inline SVG, no chart library), same as the milestone strip.
 * Data comes from public/benchmark-history.json, so a new month is a data
 * edit + push, not a code change. A point is null where the value is not
 * on record (our value before 18 Nov 2026) — the line simply starts later.
 * If the JSON fails to load the whole section hides; the rest of the page
 * is unaffected.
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

  protected history = signal<BenchmarkHistory | null>(null);

  private static readonly SERIES: SeriesDef[] = [
    { key: 'ours', name: 'Our value', color: '#0f766e', width: 2.5, dashed: false },
    { key: 'sp500', name: 'S&P 500, same money', color: '#64748b', width: 2, dashed: false },
    { key: 'invested', name: 'Invested', color: '#a86e0a', width: 2, dashed: true },
  ];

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
    return BenchmarkChartComponent.SERIES;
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
    for (const p of this.points) for (const k of ['invested', 'sp500', 'ours'] as SeriesKey[]) {
      if (p[k] != null) v.push(p[k] as number);
    }
    return v;
  }

  /** Y range, snapped to 10k steps so the grid stays round. */
  protected get yMin(): number {
    return Math.floor(Math.min(...this.allValues) / 10000) * 10000;
  }

  protected get yMax(): number {
    return Math.ceil(Math.max(...this.allValues) / 10000) * 10000;
  }

  protected y(value: number): number {
    const span = this.yMax - this.yMin || 1;
    return this.padT + (1 - (value - this.yMin) / span) * this.plotH;
  }

  /** Gridlines every 10k across the range. */
  protected get gridlines(): { value: number; y: number; label: string }[] {
    const out = [];
    for (let v = this.yMin; v <= this.yMax; v += 10000) {
      out.push({ value: v, y: Math.round(this.y(v) * 10) / 10, label: `${Math.round(v / 1000)}k` });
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
   * Dots for one line, only at key points (first, last, last of a month,
   * or any point where our value is recorded). The S&P line is daily now,
   * so a dot on every point would be clutter.
   */
  protected dotsFor(key: SeriesKey): { date: string; x: number; y: number }[] {
    const pts = this.points;
    return pts
      .filter((p, i) => {
        if (p[key] == null) return false;
        if (i === 0 || i === pts.length - 1) return true;
        if (p['ours'] != null) return true;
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

  /** Legend text: latest value per line. */
  protected latestLabel(key: SeriesKey): string {
    const last = this.lastOf(key);
    return last ? `SGD ${last.value.toLocaleString('en-SG')} · ${last.label}` : '—';
  }

  /** Plain-language summary for screen readers. */
  protected get ariaLabel(): string {
    const o = this.lastOf('ours');
    const s = this.lastOf('sp500');
    const i = this.lastOf('invested');
    const parts = [
      o ? `Our value SGD ${o.value.toLocaleString('en-SG')}` : null,
      s ? `S&P 500 same money SGD ${s.value.toLocaleString('en-SG')}` : null,
      i ? `invested SGD ${i.value.toLocaleString('en-SG')}` : null,
    ].filter(Boolean);
    return `Portfolio versus the S&P 500 since September 2026, in Singapore dollars. Latest: ${parts.join(', ')}.`;
  }
}
