/** Local equirectangular projection shared with scripts/build_world.py and scripts/fetch_dem.py.
 *  World units are metres. x = east, z = south (north is -z), y = up. */
export const LAT0 = 3.67;
export const LON0 = 101.498;
export const M_PER_DEG_LAT = 110574;
export const M_PER_DEG_LON = 111320 * Math.cos((LAT0 * Math.PI) / 180);
export const WORLD = {
  latMin: 3.67,
  latMax: 3.736,
  lonMin: 101.498,
  lonMax: 101.552,
  /** metres */
  width: (101.552 - 101.498) * M_PER_DEG_LON,
  depth: (3.736 - 3.67) * M_PER_DEG_LAT,
  minX: 0,
  minZ: -(3.736 - LAT0) * M_PER_DEG_LAT,
};

export interface LonLat {
  lat: number;
  lon: number;
}

export function project(lat: number, lon: number): [number, number] {
  return [(lon - LON0) * M_PER_DEG_LON, -(lat - LAT0) * M_PER_DEG_LAT];
}

export function unproject(x: number, z: number): LonLat {
  return { lat: LAT0 - z / M_PER_DEG_LAT, lon: LON0 + x / M_PER_DEG_LON };
}

/** Landmark coordinates used for spawn points and the astronomical model. */
export const CAMPUS = {
  /** UPSI Kampus Sultan Abdul Jalil Shah (Tanjong Malim) */
  ksajs: { lat: 3.6849, lon: 101.5253, name: 'Kampus Sultan Abdul Jalil Shah' },
  /** UPSI Kampus Sultan Azlan Shah (Proton City) */
  ksas: { lat: 3.72405, lon: 101.52735, name: 'Kampus Sultan Azlan Shah' },
};
