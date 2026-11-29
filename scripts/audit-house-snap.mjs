// Checks where the road network thinks each house is.
//
// The order is built from distances that depend on which road a house sits on and which way the car is facing
// there. If a house's stored point snaps to the wrong road, a neighbour across the street, or a lane behind it,
// the model will believe a loop is needed where none is, and the house gets left for a later pass.
//
// usage: node scripts/audit-house-snap.mjs     (public OSRM, cached in scripts/.cache)

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { loadApp } from "./lib/load-app.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CACHE = path.join(HERE, ".cache");
fs.mkdirSync(CACHE, { recursive: true });
const file = path.join(CACHE, "house-snap.json");
const cache = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
const save = () => { fs.writeFileSync(file + ".tmp", JSON.stringify(cache)); fs.renameSync(file + ".tmp", file); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const { lib, data, cleanup } = loadApp();
const { normalizeStreet, streetOf } = lib("streets");
const { SUBSCRIBERS } = data("subscribers");

async function nearest(s) {
  const key = `${s.lng.toFixed(6)},${s.lat.toFixed(6)}`;
  if (!cache[key]) {
    for (let attempt = 0; ; attempt++) {
      let res = null;
      try {
        res = await fetch(`https://router.project-osrm.org/nearest/v1/driving/${key}?number=3`,
          { headers: { "User-Agent": "NightRoute/0.1 (demo)" } });
      } catch { /* retried below */ }
      if (res && res.ok) {
        const j = await res.json();
        if (j.code !== "Ok") throw new Error("OSRM " + j.code);
        cache[key] = j.waypoints.map((w) => ({ name: w.name ?? "", distance: w.distance }));
        save();
        await sleep(1100);
        break;
      }
      if (attempt >= 4) throw new Error("OSRM kept failing");
      await sleep(3000 * (attempt + 1));
    }
  }
  return cache[key];
}

const wrong = [], far = [], ok = [];
let done = 0;
for (const s of SUBSCRIBERS) {
  const want = streetOf(s.address);
  const cands = await nearest(s);
  const first = cands[0];
  const match = cands.findIndex((c) => normalizeStreet(c.name) === want);
  if (match !== 0) {
    wrong.push({ s, want, got: normalizeStreet(first.name) || "(unnamed)", d: first.distance, alsoOn: match > 0 ? Math.round(cands[match].distance) : null });
  } else {
    ok.push(first.distance);
  }
  if (first.distance > 40) far.push({ s, d: first.distance });
  if (++done % 50 === 0) console.error(`  ${done}/${SUBSCRIBERS.length}`);
}

const med = (xs) => xs.length === 0 ? 0 : [...xs].sort((a, b) => a - b)[xs.length >> 1];
console.log(`${SUBSCRIBERS.length} houses checked against the road network`);
console.log(`nearest road is the one in the address: ${ok.length} (median ${Math.round(med(ok))} m away)`);
console.log(`nearest road is a different one:       ${wrong.length}`);
console.log(`over 40 m from any road:               ${far.length}\n`);
if (wrong.length) {
  console.log("houses whose nearest road is not their own street (the order is built from where these sit):");
  for (const w of wrong.sort((a, b) => a.d - b.d)) {
    console.log(`  ${w.s.address.padEnd(30)} ${w.s.routeId.padEnd(4)} nearest: ${w.got} at ${Math.round(w.d)} m` +
      (w.alsoOn === null ? `   (its own street is not even close)` : `   (its own street is ${w.alsoOn} m away)`));
  }
}
cleanup();
