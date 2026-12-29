export type Confidence = 'verified' | 'reference-supported' | 'estimated' | 'unknown';

export interface BuildingData {
  id: number;
  name: string | null;
  kind: string;
  amenity?: string;
  levels: number;
  height: number;
  heightSource: string;
  area: number;
  footprint: [number, number][];
  center: [number, number];
  'roof:shape'?: string;
  'building:material'?: string;
  'building:colour'?: string;
  'roof:colour'?: string;
  description?: string;
}

export interface RoadData {
  id: number;
  cls: string;
  name: string | null;
  pts: [number, number][];
  width: number;
  oneway: boolean;
  reverse: boolean;
  bridge: boolean;
  surface?: string;
  lanes?: string;
}

export type AreaKind = 'forest' | 'scrub' | 'grass' | 'park' | 'pitch' | 'farmland' | 'residential' | 'commercial' | 'industrial' | 'education' | 'religious' | 'cemetery' | 'water' | 'bare';

export interface AreaData {
  id: number;
  kind: AreaKind;
  name: string | null;
  pts: [number, number][];
  area: number;
}

export interface PoiData {
  id: number;
  name: string;
  kind: string;
  x: number;
  z: number;
}

export interface WorldMeta {
  name: string;
  projection: string;
  lat0: number;
  lon0: number;
  mPerDegLat: number;
  mPerDegLon: number;
  units: string;
  boundsLat: [number, number];
  boundsLon: [number, number];
  source: string;
  license: string;
  fetchedAt: string;
  builtAt: string;
  counts: Record<string, number>;
}

export interface WorldData {
  meta: WorldMeta;
  buildings: BuildingData[];
  roads: RoadData[];
  areas: AreaData[];
  water: AreaData[];
  pois: PoiData[];
  busStops: { id: number; name: string | null; x: number; z: number }[];
}

/** Per-building architectural parameters (data/overrides/landmarks.json). */
export interface LandmarkSpec {
  match: string;
  name: string;
  style: 'heritage' | 'modern' | 'glass' | 'mosque' | 'hall' | 'industrial' | 'residential';
  levels?: number;
  height?: number;
  roof?: 'flat' | 'gable' | 'hip' | 'dome' | 'sawtooth';
  walls?: string;
  roofColor?: string;
  features?: ('canopy' | 'columns' | 'dome' | 'minaret' | 'parapet' | 'balconies' | 'glazing' | 'arches' | 'spire')[];
  interior?: 'library' | null;
  confidence: Confidence;
  note?: string;
  source?: string;
}
