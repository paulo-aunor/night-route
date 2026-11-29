// Draws routes as a picture: the stops in the order they are delivered, joined up, so the shape of the night can
// be seen at a glance, including anywhere it doubles back.
//
// It is plain SVG with no map library and no tiles, so it costs nothing, needs no key and works with no signal.
// There is no street map behind it: what is drawn is the stops and the path between them. With a signal the
// caller can hand in the real road geometry (`roadPath`) and the line follows the streets instead of cutting
// straight between houses.

export type MapStop = { id: string; address: string; lat: number; lng: number; done: boolean };
export type MapPoint = { lat: number; lng: number };

// One route drawn in its own colour. Several of them make the consolidated map.
export type MapGroup = {
  label: string;
  color: string;
  stops: readonly MapStop[];
  roadPath?: readonly MapPoint[];   // the real road line, when it has been fetched
};

export type RouteMapInput = {
  groups: readonly MapGroup[];
  start?: MapPoint | null;   // the library, or wherever the shift began
  nextId?: string | null;    // the house being driven to now
  width?: number;
  height?: number;
};

// Enough colours for the five routes, told apart in the dark as well as in daylight.
export const ROUTE_COLORS = ["#4ade80", "#60a5fa", "#fbbf24", "#f472b6", "#a78bfa", "#2dd4bf"] as const;
export const colorFor = (i: number): string => ROUTE_COLORS[i % ROUTE_COLORS.length];

export const DONE_COLOR = "#3f3f3f";
export const NEXT_COLOR = "#facc15";

const PAD = 26;   // room for the dots and their numbers at the edges

type Projected = { x: number; y: number };

// Flat projection. Over a few kilometres the error is far below the width of a dot, and longitude is squeezed by
// the latitude so the shape isn't stretched sideways.
export function project(points: readonly MapPoint[], width: number, height: number): { at: (p: MapPoint) => Projected; scale: number } {
  if (points.length === 0) return { at: () => ({ x: width / 2, y: height / 2 }), scale: 1 };
  const midLat = points.reduce((t, p) => t + p.lat, 0) / points.length;
  const k = Math.cos((midLat * Math.PI) / 180);
  const xs = points.map((p) => p.lng * k), ys = points.map((p) => -p.lat);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const spanX = maxX - minX || 1e-6, spanY = maxY - minY || 1e-6;
  const scale = Math.min((width - 2 * PAD) / spanX, (height - 2 * PAD) / spanY);
  // centred, so a long thin route doesn't sit against one edge
  const offX = (width - spanX * scale) / 2, offY = (height - spanY * scale) / 2;
  return { at: (p) => ({ x: (p.lng * k - minX) * scale + offX, y: (-p.lat - minY) * scale + offY }), scale };
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const n2 = (v: number) => Math.round(v * 10) / 10;

export function routeMapSvg(input: RouteMapInput): string {
  const width = input.width ?? 1000, height = input.height ?? 1000;
  const groups = input.groups;
  const all: MapPoint[] = [
    ...groups.flatMap((g) => [...g.stops, ...(g.roadPath ?? [])]),
    ...(input.start ? [input.start] : []),
  ];
  const { at } = project(all, width, height);
  const xy = (p: MapPoint) => { const q = at(p); return `${n2(q.x)},${n2(q.y)}`; };

  const lines = groups.map((g) => {
    const pts = g.roadPath && g.roadPath.length > 1
      ? g.roadPath
      : [...(groups.length === 1 && input.start ? [input.start] : []), ...g.stops];
    if (pts.length < 2) return "";
    return `<polyline points="${pts.map(xy).join(" ")}" fill="none" stroke="${g.color}" stroke-opacity="0.45" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>`;
  }).join("");

  const dots = groups.map((g) => g.stops.map((s, i) => {
    const q = at(s);
    const isNext = input.nextId === s.id;
    const fill = isNext ? NEXT_COLOR : s.done ? DONE_COLOR : g.color;
    const r = isNext ? 11 : 7;
    return `<g class="stop" data-label="${esc(`${g.label} ${i + 1}. ${s.address}`)}" data-x="${n2(q.x)}" data-y="${n2(q.y)}">`
      + `<circle cx="${n2(q.x)}" cy="${n2(q.y)}" r="${r}" fill="${fill}" stroke="#0a0a0a" stroke-width="2"/>`
      + `<text x="${n2(q.x)}" y="${n2(q.y) + 3.5}" font-size="9" text-anchor="middle" fill="#0a0a0a" font-family="sans-serif">${i + 1}</text>`
      + `</g>`;
  }).join("")).join("");

  const startDot = input.start
    ? (() => { const q = at(input.start as MapPoint);
        return `<circle cx="${n2(q.x)}" cy="${n2(q.y)}" r="9" fill="none" stroke="#e5e7eb" stroke-width="3"/>`
          + `<text x="${n2(q.x)}" y="${n2(q.y) - 14}" font-size="11" text-anchor="middle" fill="#e5e7eb" font-family="sans-serif">start</text>`; })()
    : "";

  // sits on top of whichever stop was last tapped
  const highlight = `<circle id="hl" cx="0" cy="0" r="18" fill="none" stroke="#ffffff" stroke-width="3" opacity="0"/>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">`
    + `<rect width="${width}" height="${height}" fill="#0a0a0a"/>`
    + lines + startDot + dots + highlight + `</svg>`;
}

// The whole page: the drawing, pinch and drag to get around it, and a tap on a stop to ring it and read its address.
export function routeMapHtml(input: RouteMapInput): string {
  return `<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<style>
  html,body{margin:0;height:100%;background:#0a0a0a;overflow:hidden;font-family:-apple-system,system-ui,sans-serif}
  #wrap{position:absolute;inset:0;touch-action:none}
  #inner{position:absolute;transform-origin:0 0}
  #label{position:absolute;left:8px;right:8px;bottom:8px;color:#f5f5f5;background:#161616;
    box-shadow:0 0 0 1px #222;border-radius:10px;padding:10px 12px;font-size:14px;min-height:19px}
</style></head><body>
<div id="wrap"><div id="inner">${routeMapSvg(input)}</div></div>
<div id="label">Tap a stop to ring it and see the address. Pinch or drag to move around.</div>
<script>
(function(){
  var inner=document.getElementById('inner'), wrap=document.getElementById('wrap'), label=document.getElementById('label');
  var hl=document.getElementById('hl');
  var s=1,tx=0,ty=0;
  function apply(){inner.style.transform='translate('+tx+'px,'+ty+'px) scale('+s+')';}
  var svg=inner.querySelector('svg'), vb=svg.getAttribute('width')|0;
  s=Math.min(wrap.clientWidth/vb, wrap.clientHeight/vb); apply();
  var pts={},last=null,lastDist=0,moved=false;
  wrap.addEventListener('pointerdown',function(e){pts[e.pointerId]={x:e.clientX,y:e.clientY};last={x:e.clientX,y:e.clientY};moved=false;wrap.setPointerCapture(e.pointerId);});
  wrap.addEventListener('pointermove',function(e){
    if(!pts[e.pointerId])return;
    pts[e.pointerId]={x:e.clientX,y:e.clientY};
    var ids=Object.keys(pts);
    if(ids.length>=2){
      var a=pts[ids[0]],b=pts[ids[1]];
      var d=Math.hypot(a.x-b.x,a.y-b.y), mx=(a.x+b.x)/2, my=(a.y+b.y)/2;
      if(lastDist){var f=d/lastDist; var ns=Math.max(0.2,Math.min(12,s*f));
        tx=mx-(mx-tx)*(ns/s); ty=my-(my-ty)*(ns/s); s=ns; apply();}
      lastDist=d; moved=true;
    } else if(last){
      tx+=e.clientX-last.x; ty+=e.clientY-last.y; last={x:e.clientX,y:e.clientY}; moved=true; apply();
    }
  });
  function up(e){delete pts[e.pointerId]; if(Object.keys(pts).length<2)lastDist=0; last=null;}
  wrap.addEventListener('pointerup',up); wrap.addEventListener('pointercancel',up);
  wrap.addEventListener('click',function(e){
    if(moved)return;
    var g=e.target.closest ? e.target.closest('.stop') : null;
    if(!g)return;
    label.textContent=g.getAttribute('data-label');
    hl.setAttribute('cx',g.getAttribute('data-x'));
    hl.setAttribute('cy',g.getAttribute('data-y'));
    hl.setAttribute('opacity','1');
  });
})();
</script></body></html>`;
}
