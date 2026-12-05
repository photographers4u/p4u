// Builds src/data/india-map.json (the admin traffic map) from DataMeet's
// state boundaries, which follow the Survey of India boundary:
//   https://github.com/datameet/maps/tree/master/States (Admin2.shp/.dbf)
//   CC BY 4.0, DataMeet India community. Attribution is shown on the map.
//
//   node scripts/build-india-map.mjs Admin2.shp Admin2.dbf src/data/india-map.json
//
// Reads the shapefile, projects it with Mercator to a 1000px-wide canvas,
// simplifies each outline (Douglas-Peucker, ~1px) and writes SVG paths plus
// the projection, so city coordinates can be placed on the same canvas.
import { readFileSync, writeFileSync } from "node:fs";

const [, , shpPath, dbfPath, outPath] = process.argv;

// --- DBF (names)
const dbf = readFileSync(dbfPath);
const nRecords = dbf.readUInt32LE(4),
  headerLen = dbf.readUInt16LE(8),
  recLen = dbf.readUInt16LE(10);
const fields = [];
for (let off = 32; dbf[off] !== 0x0d; off += 32) {
  fields.push({
    name: dbf.toString("latin1", off, off + 11).replace(/\0.*$/, ""),
    len: dbf[off + 16],
  });
}
const names = [];
for (let i = 0; i < nRecords; i++) {
  let off = headerLen + i * recLen + 1;
  const rec = {};
  for (const f of fields) {
    rec[f.name] = dbf.toString("utf8", off, off + f.len).trim();
    off += f.len;
  }
  names.push(rec.ST_NM);
}

// --- SHP (polygons)
const shp = readFileSync(shpPath);
const shapes = [];
let off = 100;
while (off < shp.length) {
  const contentLen = shp.readInt32BE(off + 4) * 2;
  const start = off + 8;
  const type = shp.readInt32LE(start);
  if (type === 5) {
    const numParts = shp.readInt32LE(start + 36),
      numPoints = shp.readInt32LE(start + 40);
    const parts = [];
    for (let p = 0; p < numParts; p++)
      parts.push(shp.readInt32LE(start + 44 + p * 4));
    const ptsStart = start + 44 + numParts * 4;
    const rings = [];
    for (let p = 0; p < numParts; p++) {
      const s = parts[p],
        e = p + 1 < numParts ? parts[p + 1] : numPoints;
      const ring = [];
      for (let k = s; k < e; k++)
        ring.push([
          shp.readDoubleLE(ptsStart + k * 16),
          shp.readDoubleLE(ptsStart + k * 16 + 8),
        ]);
      rings.push(ring);
    }
    shapes.push(rings);
  } else shapes.push([]);
  off = start + contentLen;
}

// --- Projection (Mercator, fit to width 1000)
const merc = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
let minLon = Infinity,
  maxLon = -Infinity,
  minLat = Infinity,
  maxLat = -Infinity;
for (const rings of shapes)
  for (const r of rings)
    for (const [x, y] of r) {
      minLon = Math.min(minLon, x);
      maxLon = Math.max(maxLon, x);
      minLat = Math.min(minLat, y);
      maxLat = Math.max(maxLat, y);
    }
const W = 1000;
const kx = W / (maxLon - minLon);
const yTop = merc(maxLat),
  yBottom = merc(minLat);
const k = kx * (180 / Math.PI); // radians -> same scale as degrees
const H = Math.round((yTop - yBottom) * k);
const project = ([lon, lat]) => [(lon - minLon) * kx, (yTop - merc(lat)) * k];

// --- Douglas-Peucker
function simplify(pts, tol) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let maxD = 0,
      idx = -1;
    const [ax, ay] = pts[a],
      [bx, by] = pts[b];
    const dx = bx - ax,
      dy = by - ay;
    const len = Math.hypot(dx, dy);
    for (let i = a + 1; i < b; i++) {
      const d =
        len === 0
          ? Math.hypot(pts[i][0] - ax, pts[i][1] - ay)
          : Math.abs(dy * pts[i][0] - dx * pts[i][1] + bx * ay - by * ax) / len;
      if (d > maxD) {
        maxD = d;
        idx = i;
      }
    }
    if (maxD > tol && idx > 0) {
      keep[idx] = 1;
      stack.push([a, idx], [idx, b]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}
const area = (r) => {
  let s = 0;
  for (let i = 0; i < r.length; i++) {
    const [x1, y1] = r[i],
      [x2, y2] = r[(i + 1) % r.length];
    s += x1 * y2 - x2 * y1;
  }
  return Math.abs(s / 2);
};

const states = shapes
  .map((rings, i) => {
    const parts = [];
    for (const ring of rings) {
      const projected = simplify(ring.map(project), 0.9);
      if (projected.length < 4 || area(projected) < 2) continue;
      parts.push(
        "M" +
          projected
            .map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`)
            .join("L") +
          "Z",
      );
    }
    return { name: names[i], d: parts.join("") };
  })
  .filter((s) => s.d);

const out = {
  attribution:
    "India state boundaries: DataMeet India community (github.com/datameet/maps), CC BY 4.0",
  width: W,
  height: H,
  projection: { minLon, maxLat, kx, k },
  states,
};
writeFileSync(outPath, JSON.stringify(out));
console.log(
  "states",
  states.length,
  "size",
  JSON.stringify(out).length,
  "W",
  W,
  "H",
  H,
  { minLon, maxLon, minLat, maxLat },
);
console.log(states.map((s) => s.name).join(" | "));
