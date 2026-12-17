export interface PerfLongTask {
  startTime: number;
  duration: number;
}

export interface PerfResourceSummary {
  name: string;
  initiatorType: string;
  transferSize: number;
  encodedBodySize: number;
  decodedBodySize: number;
  durationMs: number;
  startTimeMs: number;
}

export interface CrossroadsPerfReport {
  runId: number;
  reason: string;
  mountCount: number;
  startedAtMs: number;
  phasesMs: Record<string, number>;
  cumulativePhasesMs: Record<string, number>;
  milestonesMs: Record<string, number>;
  longTasks: {
    count: number;
    maxMs: number;
    totalBlockingMs: number;
    entries: PerfLongTask[];
  };
  memoryMB: {
    usedJSHeap: number | null;
    totalJSHeap: number | null;
    jsHeapLimit: number | null;
  };
  renderer?: {
    drawCalls: number;
    triangles: number;
    geometries: number;
    textures: number;
    programs: number;
    isLowPower: boolean;
    pixelRatio: number;
  };
  resources: PerfResourceSummary[];
  duplicateAssets: Array<{ name: string; count: number }>;
  vegetationRequestsCount: number;
}

interface PerformanceMemoryLike {
  usedJSHeapSize: number;
  totalJSHeapSize: number;
  jsHeapSizeLimit: number;
}

declare global {
  interface Window {
    __SR_PERF_HISTORY__?: CrossroadsPerfReport[];
    __SR_LAST_PERF__?: CrossroadsPerfReport;
  }
}

const VEGETATION_ASSET_DIRS = [
  'boulder_01',
  'celandine_01',
  'dandelion_01',
  'flower_heliophila',
  'grass_bermuda_01',
  'grass_medium_01',
  'grass_medium_02',
  'periwinkle_plant',
  'searsia_lucida',
  'shrub_02',
  'shrub_03',
  'stone_01',
];

let globalRunSeq = 0;

export class CrossroadsPerfSession {
  readonly runId: number;
  readonly startedAtMs: number;
  readonly reason: string;
  mountCount = 0;
  phasesMs: Record<string, number> = {};
  cumulativePhasesMs: Record<string, number> = {};
  milestonesMs: Record<string, number> = {};
  private longTaskEntries: PerfLongTask[] = [];
  private observer: PerformanceObserver | null = null;
  private resourceStartCursor = 0;

  constructor(reason: string) {
    this.runId = ++globalRunSeq;
    this.reason = reason;
    this.startedAtMs = performance.now();
    this.resourceStartCursor = performance.getEntriesByType('resource').length;

    if (typeof PerformanceObserver !== 'undefined') {
      try {
        const supported = PerformanceObserver.supportedEntryTypes ?? [];
        if (supported.includes('longtask')) {
          this.observer = new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
              this.longTaskEntries.push({
                startTime: Number((entry.startTime - this.startedAtMs).toFixed(1)),
                duration: Number(entry.duration.toFixed(1)),
              });
            }
          });
          this.observer.observe({ type: 'longtask', buffered: false });
        }
      } catch {
        // Ignore unsupported longtask observer
      }
    }
  }

  recordMount(): void {
    this.mountCount += 1;
  }

  addPhase(name: string, durationMs: number): void {
    const rounded = Number(durationMs.toFixed(2));
    this.phasesMs[name] = rounded;
    this.cumulativePhasesMs[name] = Number(
      ((this.cumulativePhasesMs[name] ?? 0) + rounded).toFixed(2)
    );
  }

  markMilestone(name: string): void {
    if (!(name in this.milestonesMs)) {
      this.milestonesMs[name] = Number((performance.now() - this.startedAtMs).toFixed(1));
    }
  }

  snapshot(renderer?: CrossroadsPerfReport['renderer']): CrossroadsPerfReport {
    const perfMem = (performance as Performance & { memory?: PerformanceMemoryLike }).memory;
    const allRes = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
    const relevantRes = allRes
      .slice(this.resourceStartCursor)
      .filter((r) => r.name.includes('/assets/') || r.name.includes('/api/'))
      .map((r) => ({
        name: r.name.replace(/^https?:\/\/[^/]+/, ''),
        initiatorType: r.initiatorType,
        transferSize: r.transferSize,
        encodedBodySize: r.encodedBodySize,
        decodedBodySize: r.decodedBodySize,
        durationMs: Number(r.duration.toFixed(1)),
        startTimeMs: Number(r.startTime.toFixed(1)),
      }));

    const assetCounts = new Map<string, number>();
    let vegetationRequestsCount = 0;
    for (const r of relevantRes) {
      if (r.name.includes('/assets/')) {
        assetCounts.set(r.name, (assetCounts.get(r.name) ?? 0) + 1);
        if (VEGETATION_ASSET_DIRS.some((dir) => r.name.includes(`/assets/environment/${dir}/`))) {
          vegetationRequestsCount += 1;
        }
      }
    }

    const duplicateAssets = Array.from(assetCounts.entries())
      .filter(([, count]) => count > 1)
      .map(([name, count]) => ({ name, count }));

    let maxMs = 0;
    let totalBlockingMs = 0;
    for (const t of this.longTaskEntries) {
      if (t.duration > maxMs) maxMs = t.duration;
      totalBlockingMs += Math.max(0, t.duration - 50);
    }

    const report: CrossroadsPerfReport = {
      runId: this.runId,
      reason: this.reason,
      mountCount: this.mountCount,
      startedAtMs: Number(this.startedAtMs.toFixed(1)),
      phasesMs: { ...this.phasesMs },
      cumulativePhasesMs: { ...this.cumulativePhasesMs },
      milestonesMs: { ...this.milestonesMs },
      longTasks: {
        count: this.longTaskEntries.length,
        maxMs: Number(maxMs.toFixed(1)),
        totalBlockingMs: Number(totalBlockingMs.toFixed(1)),
        entries: [...this.longTaskEntries],
      },
      memoryMB: {
        usedJSHeap: perfMem ? Number((perfMem.usedJSHeapSize / (1024 * 1024)).toFixed(2)) : null,
        totalJSHeap: perfMem ? Number((perfMem.totalJSHeapSize / (1024 * 1024)).toFixed(2)) : null,
        jsHeapLimit: perfMem ? Number((perfMem.jsHeapSizeLimit / (1024 * 1024)).toFixed(2)) : null,
      },
      renderer,
      resources: relevantRes,
      duplicateAssets,
      vegetationRequestsCount,
    };

    if (typeof window !== 'undefined') {
      window.__SR_LAST_PERF__ = report;
      if (!window.__SR_PERF_HISTORY__) {
        window.__SR_PERF_HISTORY__ = [];
      }
      const existingIdx = window.__SR_PERF_HISTORY__.findIndex((h) => h.runId === report.runId);
      if (existingIdx >= 0) {
        window.__SR_PERF_HISTORY__[existingIdx] = report;
      } else {
        window.__SR_PERF_HISTORY__.push(report);
      }
    }

    return report;
  }

  disconnect(): void {
    this.observer?.disconnect();
    this.observer = null;
  }
}
