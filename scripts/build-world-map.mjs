// Builds src/data/world-map.json (the admin traffic world map).
//
//   node scripts/build-world-map.mjs ne_110m_admin_0_countries.geojson \
//     india-composite.geojson src/data/world-map.json
//
// Sources:
//   - Countries: Natural Earth 1:110m admin 0 (public domain)
//     https://github.com/nvkelso/natural-earth-vector/tree/master/geojson
//   - India: DataMeet india-composite.geojson (CC BY 4.0), which follows the
//     Survey of India boundary. It replaces Natural Earth's India and is drawn
//     last, so the official boundary shows over neighbouring claims.
//
// Projects with Natural Earth I (Šavrič et al.), drops Antarctica, simplifies
// outlines (Douglas-Peucker, ~0.6px on a 1000px-wide canvas) and writes SVG
// paths plus the projection, so city coordinates land on the same canvas.
import { readFileSync, writeFileSync } from "node:fs";

const [, , worldPath, indiaPath, outPath] = process.argv;
const world = JSON.parse(readFileSync(worldPath, "utf8"));
const india = JSON.parse(readFileSync(indiaPath, "utf8"));

const RAD = Math.PI / 180;
/** Natural Earth I, in projection units. */
function naturalEarth([lon, lat]) {
  const l = lon * RAD;
  const p = lat * RAD;
  const p2 = p * p;
  const p4 = p2 * p2;
  return [
    l *
      (0.8707 -
        0.131979 * p2 +
        p4 * (-0.013791 + p4 * (0.003971 * p2 - 0.001529 * p4))),
    p *
      (1.007226 +
        p2 * (0.015085 + p4 * (-0.044475 + 0.028874 * p2 - 0.005916 * p4))),
  ];
}

const polygonsOf = (geometry) =>
  geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;

const countries = world.features
  .map((feature) => {
    const props = feature.properties;
    const code = props.ISO_A2_EH !== "-99" ? props.ISO_A2_EH : props.ISO_A2;
    return {
      code: code === "-99" ? null : code,
      name: props.NAME,
      polygons: polygonsOf(feature.geometry),
    };
  })
  .filter((country) => country.code !== "AQ" && country.code !== "IN");

countries.push({
  code: "IN",
  name: "India",
  polygons: india.features.flatMap((feature) => polygonsOf(feature.geometry)),
});

// Bounds of the projected world.
let minX = Infinity;
let maxX = -Infinity;
let minY = Infinity;
let maxY = -Infinity;
for (const country of countries) {
  for (const polygon of country.polygons) {
    for (const ring of polygon) {
      for (const point of ring) {
        const [x, y] = naturalEarth(point);
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
    }
  }
}
const W = 1000;
const scale = W / (maxX - minX);
const H = Math.round((maxY - minY) * scale);
const toCanvas = (point) => {
  const [x, y] = naturalEarth(point);
  return [(x - minX) * scale, (maxY - y) * scale];
};

function simplify(points, tolerance) {
  if (points.length < 3) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = points[a];
    const [bx, by] = points[b];
    const dx = bx - ax;
    const dy = by - ay;
    const length = Math.hypot(dx, dy);
    let maxDistance = 0;
    let index = -1;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = points[i];
      const distance =
        length === 0
          ? Math.hypot(px - ax, py - ay)
          : Math.abs(dy * px - dx * py + bx * ay - by * ax) / length;
      if (distance > maxDistance) {
        maxDistance = distance;
        index = i;
      }
    }
    if (maxDistance > tolerance && index > 0) {
      keep[index] = 1;
      stack.push([a, index], [index, b]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

const area = (ring) => {
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[(i + 1) % ring.length];
    sum += x1 * y2 - x2 * y1;
  }
  return Math.abs(sum / 2);
};

const output = countries
  .map((country) => {
    const parts = [];
    for (const polygon of country.polygons) {
      for (const ring of polygon) {
        const points = simplify(ring.map(toCanvas), 0.6);
        if (points.length < 4 || area(points) < 0.4) continue;
        parts.push(
          `M${points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join("L")}Z`,
        );
      }
    }
    return { code: country.code, name: country.name, d: parts.join("") };
  })
  .filter((country) => country.d);

const json = {
  attribution:
    "Countries: Natural Earth (public domain). India: DataMeet India community (github.com/datameet/maps), CC BY 4.0",
  width: W,
  height: H,
  projection: { type: "naturalEarth1", minX, maxY, scale },
  countries: output,
};
writeFileSync(outPath, JSON.stringify(json));
console.log(
  `countries ${output.length}, ${JSON.stringify(json).length} bytes, ${W}x${H}`,
);
