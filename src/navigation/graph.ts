import type { RoadData } from '../world/types';

/** Road / footpath graph with A* routing in local metre coordinates. */

export type TravelMode = 'walk' | 'drive';

export interface RouteResult {
  points: [number, number][];
  distance: number;
  nodeIds: number[];
}

interface Edge { to: number; len: number; walk: boolean; drive: boolean }
interface GNode { id: number; x: number; z: number; walk: boolean; drive: boolean }

const WALK_SKIP = new Set<string>();
const DRIVE_SKIP = new Set(['footway', 'path', 'steps', 'pedestrian', 'cycleway', 'bridleway']);
const DRIVE_ONLY = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street', 'service', 'track', 'primary_link', 'secondary_link', 'tertiary_link', 'motorway_link', 'trunk_link']);
const SNAP = 0.5;

class MinHeap {
  private keys: number[] = [];
  private vals: number[] = [];
  get size() { return this.keys.length; }
  push(key: number, val: number) {
    this.keys.push(key); this.vals.push(val);
    let i = this.keys.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.keys[p] <= this.keys[i]) break;
      [this.keys[p], this.keys[i]] = [this.keys[i], this.keys[p]];
      [this.vals[p], this.vals[i]] = [this.vals[i], this.vals[p]];
      i = p;
    }
  }
  pop(): [number, number] {
    const key = this.keys[0], val = this.vals[0];
    const lk = this.keys.pop()!, lv = this.vals.pop()!;
    if (this.keys.length) {
      this.keys[0] = lk; this.vals[0] = lv;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1;
        let m = i;
        if (l < this.keys.length && this.keys[l] < this.keys[m]) m = l;
        if (r < this.keys.length && this.keys[r] < this.keys[m]) m = r;
        if (m === i) break;
        [this.keys[m], this.keys[i]] = [this.keys[i], this.keys[m]];
        [this.vals[m], this.vals[i]] = [this.vals[i], this.vals[m]];
        i = m;
      }
    }
    return [key, val];
  }
}

export class RoadGraph {
  nodes: GNode[] = [];
  adj: Edge[][] = [];
  nodeCount = 0;
  edgeCount = 0;

  static build(roads: RoadData[]): RoadGraph {
    const g = new RoadGraph();
    const map = new Map<string, number>();
    const key = (x: number, z: number) => `${Math.round(x / SNAP)}:${Math.round(z / SNAP)}`;
    const node = (x: number, z: number): number => {
      const k = key(x, z);
      let id = map.get(k);
      if (id === undefined) {
        id = g.nodes.length;
        map.set(k, id);
        g.nodes.push({ id, x: Math.round(x / SNAP) * SNAP, z: Math.round(z / SNAP) * SNAP, walk: false, drive: false });
        g.adj.push([]);
      }
      return id;
    };
    for (const r of roads) {
      const walk = !WALK_SKIP.has(r.cls);
      const drive = DRIVE_ONLY.has(r.cls);
      if (!walk && !drive) continue;
      let prev = -1;
      for (const p of r.pts) {
        const id = node(p[0], p[1]);
        if (walk) g.nodes[id].walk = true;
        if (drive) g.nodes[id].drive = true;
        if (prev >= 0 && prev !== id) {
          const a = g.nodes[prev], b = g.nodes[id];
          const len = Math.hypot(b.x - a.x, b.z - a.z);
          if (len > 0.01) {
            const forwardOnly = r.oneway && !r.reverse;
            const reverseOnly = r.oneway && r.reverse;
            g.adj[prev].push({ to: id, len, walk, drive: drive && !reverseOnly });
            g.adj[id].push({ to: prev, len, walk, drive: drive && !forwardOnly });
            g.edgeCount++;
          }
        }
        prev = id;
      }
    }
    g.nodeCount = g.nodes.length;
    return g;
  }

  nearestNode(x: number, z: number, mode: TravelMode = 'walk'): { id: number; x: number; z: number; dist: number } | null {
    let best = -1, bd = Infinity;
    for (const n of this.nodes) {
      if (mode === 'walk' ? !n.walk : !n.drive) continue;
      const d = (n.x - x) ** 2 + (n.z - z) ** 2;
      if (d < bd) { bd = d; best = n.id; }
    }
    if (best < 0) return null;
    const n = this.nodes[best];
    return { id: n.id, x: n.x, z: n.z, dist: Math.sqrt(bd) };
  }

  route(from: [number, number], to: [number, number], opts: { mode?: TravelMode } = {}): RouteResult | null {
    const mode = opts.mode ?? 'walk';
    const n = this.nodes.length;
    if (!n) return null;
    const start = this.nearestNode(from[0], from[1], mode);
    const goal = this.nearestNode(to[0], to[1], mode);
    if (!start || !goal) return null;
    const open = new MinHeap();
    const gScore = new Float64Array(n).fill(Infinity);
    const came = new Int32Array(n).fill(-1);
    const closed = new Uint8Array(n);
    gScore[start.id] = 0;
    const h = (id: number) => Math.hypot(this.nodes[id].x - goal.x, this.nodes[id].z - goal.z);
    open.push(h(start.id), start.id);
    let found = false;
    while (open.size) {
      const [, cur] = open.pop();
      if (closed[cur]) continue;
      closed[cur] = 1;
      if (cur === goal.id) { found = true; break; }
      for (const e of this.adj[cur]) {
        if (mode === 'walk' ? !e.walk : !e.drive) continue;
        const tentative = gScore[cur] + e.len;
        if (tentative < gScore[e.to]) {
          gScore[e.to] = tentative;
          came[e.to] = cur;
          open.push(tentative + h(e.to), e.to);
        }
      }
    }
    if (!found) return null;
    const ids: number[] = [];
    for (let c = goal.id; c !== -1; c = came[c]) ids.push(c);
    ids.reverse();
    const points: [number, number][] = [[from[0], from[1]]];
    for (const id of ids) points.push([this.nodes[id].x, this.nodes[id].z]);
    points.push([to[0], to[1]]);
    let distance = 0;
    for (let i = 1; i < points.length; i++) distance += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
    return { points, distance, nodeIds: ids };
  }
}
