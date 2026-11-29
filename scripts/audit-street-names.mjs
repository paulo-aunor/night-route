// Checks that a street named in the route lists is recognised in what the router calls it, so marking a road
// blocked (src/lib/blocked.ts) actually matches the legs that drive down it.
//
// The lists write a street in capitals and abbreviated, "AVE" where the router writes "Avenue", and the router
// spells it in title case. src/lib/streets.ts reduces both to one form.
// This drives every baked order through the router, collects the road names it reports, and reports any street
// the app knows that never turns up, and any road name the reducer leaves looking like something else.
//
// usage: node scripts/audit-street-names.mjs     (public OSRM, cached in scripts/.cache)

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { loadApp } from "./lib/load-app.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CACHE = path.join(HERE, ".cache");
fs.mkdirSync(CACHE, { recursive: true });
const cacheFile = path.join(CACHE, "street-names.json");
const cache = fs.existsSync(cacheFile) ? JSON.parse(fs.readFileSync(cacheFile, "utf8")) : {};
const save = () => { fs.writeFileSync(cacheFile + ".tmp", JSON.stringify(cache)); fs.renameSync(cacheFile + ".tmp", cacheFile); };

const { lib, data, cleanup } = loadApp();
const { normalizeStreet, streetOf } = lib("streets");
const { SUBSCRIBERS } = data("subscribers");
const { SEED_ORDERS } = data("seed-orders");
const by = new Map(SUBSCRIBERS.map((s) => [s.id, s]));
const lonlat = (p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function namesAlong(order) {
  const pts = order.map((id) => by.get(id));
  const seen = new Set();
  for (let i = 0; i < pts.length - 1; i += 40) {
    const part = pts.slice(i, Math.min(i + 41, pts.length));
    const key = part.map(lonlat).join(">");
    if (!cache[key]) {
      for (let attempt = 0; ; attempt++) {
        let res = null;
        try {
          res = await fetch(`https://router.project-osrm.org/route/v1/driving/${part.map(lonlat).join(";")}?overview=false&steps=true`,
            { headers: { "User-Agent": "NightRoute/0.1 (demo)" } });
        } catch { /* retried below */ }
        if (res && res.ok) {
          const j = await res.json();
          if (j.code !== "Ok") throw new Error("OSRM " + j.code);
          cache[key] = [...new Set(j.routes[0].legs.flatMap((l) => l.steps).map((s) => s.name).filter(Boolean))];
          save();
          await sleep(1100);
          break;
        }
        if (attempt >= 4) throw new Error("OSRM kept failing");
        await sleep(3000 * (attempt + 1));
      }
    }
    for (const n of cache[key]) seen.add(n);
  }
  return seen;
}

const routerNames = new Set();
for (const key of ["B21", "C3", "C13", "A7", "A11"]) {
  for (const n of await namesAlong(SEED_ORDERS[key])) routerNames.add(n);
}
const routerReduced = new Map();
for (const n of routerNames) {
  const r = normalizeStreet(n);
  if (!routerReduced.has(r)) routerReduced.set(r, []);
  routerReduced.get(r).push(n);
}

const appStreets = new Map();
for (const s of SUBSCRIBERS) {
  const r = streetOf(s.address);
  if (!appStreets.has(r)) appStreets.set(r, s.address);
}

const missing = [...appStreets.entries()].filter(([r]) => !routerReduced.has(r));
console.log(`${appStreets.size} streets in the route lists, ${routerNames.size} road names from the router along the baked orders`);
console.log(`matched: ${appStreets.size - missing.length} of ${appStreets.size}`);
if (missing.length) {
  console.log("\nnot found in what the router reported (marking one of these blocked would match nothing):");
  for (const [r, example] of missing) console.log(`  ${r}   (from "${example}")`);
}
const collisions = [...routerReduced.entries()].filter(([, raw]) => new Set(raw.map((x) => x.toUpperCase())).size > 1);
if (collisions.length) {
  console.log("\ndifferent road names that reduce to the same thing:");
  for (const [r, raw] of collisions) console.log(`  ${r}  <- ${raw.join(" | ")}`);
}
cleanup();
process.exit(missing.length ? 1 : 0);
