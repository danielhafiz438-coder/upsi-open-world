import { describe, expect, it } from 'vitest';
import { RoadGraph } from '../../src/navigation/graph';
import type { RoadData } from '../../src/world/types';

const road = (id: number, pts: [number, number][], cls = 'residential', oneway = false, reverse = false): RoadData => ({
  id, cls, name: null, pts, width: 6, oneway, reverse, bridge: false,
});

function grid(n: number, spacing: number): RoadData[] {
  const roads: RoadData[] = [];
  let id = 1;
  for (let i = 0; i < n; i++) {
    const row: [number, number][] = [];
    for (let j = 0; j < n; j++) row.push([i * spacing, j * spacing]);
    roads.push(road(id++, row));
  }
  for (let j = 0; j < n; j++) {
    const col: [number, number][] = [];
    for (let i = 0; i < n; i++) col.push([i * spacing, j * spacing]);
    roads.push(road(id++, col));
  }
  return roads;
}

describe('RoadGraph', () => {
  it('routes across a 3x3 grid with a sensible distance', () => {
    const g = RoadGraph.build(grid(3, 100));
    expect(g.nodeCount).toBe(9);
    expect(g.edgeCount).toBe(12);
    const r = g.route([0, 0], [200, 200]);
    expect(r).toBeTruthy();
    expect(r!.distance).toBeGreaterThan(399);
    expect(r!.distance).toBeLessThan(420);
    expect(r!.nodeIds.length).toBeGreaterThanOrEqual(3);
    for (const p of r!.points) expect(Number.isFinite(p[0]) && Number.isFinite(p[1])).toBe(true);
  });

  it('respects oneway direction', () => {
    // A -> B oneway, with a long detour back through C and D
    const roads: RoadData[] = [
      road(1, [[0, 0], [100, 0]], 'primary', true),
      road(2, [[100, 0], [100, 400]], 'primary'),
      road(3, [[100, 400], [0, 400]], 'primary'),
      road(4, [[0, 400], [0, 0]], 'primary'),
    ];
    const g = RoadGraph.build(roads);
    const forward = g.route([0, 0], [100, 0], { mode: 'drive' });
    expect(forward).toBeTruthy();
    expect(forward!.distance).toBeCloseTo(100, 0);
    const backward = g.route([100, 0], [0, 0], { mode: 'drive' });
    expect(backward).toBeTruthy();
    expect(backward!.distance).toBeGreaterThan(800);
  });

  it('lets walkers use footways while drivers cannot', () => {
    const roads: RoadData[] = [
      road(1, [[0, 0], [100, 0]], 'residential'),
      road(2, [[300, 0], [400, 0]], 'residential'),
      road(3, [[100, 0], [300, 0]], 'footway'),
    ];
    const g = RoadGraph.build(roads);
    const walk = g.route([0, 0], [400, 0], { mode: 'walk' });
    expect(walk).toBeTruthy();
    expect(walk!.distance).toBeCloseTo(400, 0);
    const drive = g.route([0, 0], [400, 0], { mode: 'drive' });
    expect(drive).toBeNull();
  });

  it('snaps nearestNode by travel mode', () => {
    const roads: RoadData[] = [
      road(1, [[0, 0], [100, 0]], 'residential'),
      road(2, [[50, 10], [50, 60]], 'footway'),
    ];
    const g = RoadGraph.build(roads);
    const drive = g.nearestNode(50, 10, 'drive')!;
    expect(Math.hypot(drive.x - 50, drive.z - 10)).toBeGreaterThan(8);
    const walk = g.nearestNode(50, 10, 'walk')!;
    expect(Math.hypot(walk.x - 50, walk.z - 10)).toBeLessThan(1);
  });

  it('builds and routes a larger network quickly', () => {
    const roads: RoadData[] = [];
    let id = 1;
    for (let k = 0; k < 300; k++) {
      const y = k * 30;
      const pts: [number, number][] = [];
      for (let i = 0; i < 10; i++) pts.push([i * 25, y + (i % 2) * 3]);
      roads.push(road(id++, pts));
    }
    for (let k = 0; k < 10; k++) {
      const col: [number, number][] = [];
      for (let j = 0; j < 301; j++) col.push([k * 25, j * 30]);
      roads.push(road(id++, col));
    }
    const t0 = performance.now();
    const g = RoadGraph.build(roads);
    const buildMs = performance.now() - t0;
    expect(buildMs).toBeLessThan(2000);
    const t1 = performance.now();
    const r = g.route([0, 0], [150, 8700]);
    const routeMs = performance.now() - t1;
    expect(r).toBeTruthy();
    expect(routeMs).toBeLessThan(200);
  });
});
