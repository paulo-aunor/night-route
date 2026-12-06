// Draws the README's route pictures with the app's own drawing code, so they can never drift from what the
// phone shows. src/lib/routeMap.ts is pure, so this needs no emulator, no device and no network.
//
// Each repo draws its own data: run it in the private build and you get the real routes, run it in the public
// twin and you get the synthetic ones. docs/ is outside the sync's COPY_DIRS, so the two never cross.
//
// usage: node scripts/make-readme-images.mjs
//
// writes docs/images/route-map.svg   one route, every stop numbered in the order it is delivered
//        docs/images/shift-map.svg   the same route part way through: delivered grey, the next house ringed
//
// All five routes on one picture was tried and dropped: they sit in separate parts of the city, so the page is
// mostly empty black and the ordering, which is the point, is too small to read. One route fills the frame.

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { loadApp } from "./lib/load-app.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const OUT = path.join(ROOT, "docs/images");

const { lib, data } = loadApp();
const { routeMapSvg, colorFor } = lib("routeMap");
const { SUBSCRIBERS } = data("subscribers");
const { ROUTES, LIBRARY } = data("routes");
const { SEED_ORDERS } = data("seed-orders");

const WIDTH = 1200, HEIGHT = 900;   // the app leaves these at 1000 square; a README reads better wide
const houses = new Map(SUBSCRIBERS.map((s) => [s.id, s]));
const start = { lat: LIBRARY.lat, lng: LIBRARY.lng };

// app/map.tsx builds its groups exactly this way: a stop per house in the order it is delivered, and the
// route's colour taken from its position in ROUTES so a route keeps one colour everywhere in the app.
const stopsOf = (order, onlyRoute) => {
  const out = [];
  for (const id of order) {
    const h = houses.get(id);
    if (!h || (onlyRoute && h.routeId !== onlyRoute)) continue;
    out.push({ id, address: h.address, lat: h.lat, lng: h.lng, done: false });
  }
  return out;
};

// The route drawn. C13 is the biggest of the five, so it shows the most ordering in one frame. The sync
// rewrites this id along with every other, so the public twin draws its own equivalent route.
const SHOWN = "C13";
const shownIndex = ROUTES.findIndex((r) => r.id === SHOWN);
if (shownIndex < 0) throw new Error(`${SHOWN} is not in ROUTES`);
const order = SEED_ORDERS[SHOWN];
if (!order) throw new Error(`no baked order for ${SHOWN}; run the bake first`);
const color = colorFor(shownIndex);

// No start dot: the depot is well away from the houses, so including it shrinks the route to a corner.
const full = routeMapSvg({
  groups: [{ label: SHOWN, color, stops: stopsOf(order) }],
  width: WIDTH, height: HEIGHT,
});

// Part way through, as the map screen draws an open shift: delivered grey, the one being driven to ringed.
const doneCount = Math.round(order.length * 0.55);
const delivered = new Set(order.slice(0, doneCount));
const nextId = order[doneCount];
const partway = routeMapSvg({
  groups: [{ label: SHOWN, color, stops: stopsOf(order).map((s) => ({ ...s, done: delivered.has(s.id) })) }],
  nextId, width: WIDTH, height: HEIGHT,
});

fs.mkdirSync(OUT, { recursive: true });
const write = (name, svg) => {
  fs.writeFileSync(path.join(OUT, name), svg + "\n");
  console.log(`${name}  ${(svg.length / 1024).toFixed(0)} kB`);
};

write("route-map.svg", full);
write("shift-map.svg", partway);
console.log(`${SHOWN}, ${order.length} houses; the shift picture has ${doneCount} delivered and is driving to ${nextId}`);
