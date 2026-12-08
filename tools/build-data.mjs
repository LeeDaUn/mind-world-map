// 지도 데이터 만들기: node build-data.mjs
// - data/land.json      : 육지 (world-atlas land-50m, 국경선 없음)
// - data/countries.json : 출제 나라 30개의 "본토" 영역 (채점·정답 강조용)
// - flags/*.svg         : 국기 이미지 (flag-icons)
// - vendor/*.js         : d3-geo, d3-array, topojson-client (브라우저용)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as topojson from "topojson-client";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const nm = (...p) => path.join(here, "node_modules", ...p);

// keep: [최소경도, 최소위도, 최대경도, 최대위도] — 조각의 중심이 이 안에 있을 때만 정답 영역으로 씀.
// 해외 영토(프랑스령 기아나, 카나리아 제도 등)를 빼기 위한 것. 없으면 전부 사용.
const COUNTRIES = [
  // 쉬움
  { name: "United States of America", iso2: "us", ko: "미국", level: "easy" },
  { name: "China", iso2: "cn", ko: "중국", level: "easy" },
  { name: "Japan", iso2: "jp", ko: "일본", level: "easy" },
  { name: "Russia", iso2: "ru", ko: "러시아", level: "easy" },
  { name: "Canada", iso2: "ca", ko: "캐나다", level: "easy" },
  { name: "Australia", iso2: "au", ko: "호주", level: "easy" },
  { name: "Brazil", iso2: "br", ko: "브라질", level: "easy" },
  { name: "India", iso2: "in", ko: "인도", level: "easy" },
  { name: "United Kingdom", iso2: "gb", ko: "영국", level: "easy", keep: [-11, 49, 3, 61] },
  { name: "Italy", iso2: "it", ko: "이탈리아", level: "easy" },
  // 보통
  { name: "France", iso2: "fr", ko: "프랑스", level: "normal", keep: [-6, 41, 10, 52] },
  { name: "Spain", iso2: "es", ko: "스페인", level: "normal", keep: [-10, 35, 5, 44.5] },
  { name: "Germany", iso2: "de", ko: "독일", level: "normal" },
  { name: "Mexico", iso2: "mx", ko: "멕시코", level: "normal" },
  { name: "Argentina", iso2: "ar", ko: "아르헨티나", level: "normal" },
  { name: "Egypt", iso2: "eg", ko: "이집트", level: "normal" },
  { name: "Thailand", iso2: "th", ko: "태국", level: "normal" },
  { name: "Vietnam", iso2: "vn", ko: "베트남", level: "normal" },
  { name: "Philippines", iso2: "ph", ko: "필리핀", level: "normal" },
  { name: "Indonesia", iso2: "id", ko: "인도네시아", level: "normal" },
  // 어려움
  { name: "Portugal", iso2: "pt", ko: "포르투갈", level: "hard", keep: [-10, 36, -6, 42.5] },
  { name: "Netherlands", iso2: "nl", ko: "네덜란드", level: "hard", keep: [3, 50, 8, 54] },
  { name: "Switzerland", iso2: "ch", ko: "스위스", level: "hard" },
  { name: "Greece", iso2: "gr", ko: "그리스", level: "hard" },
  { name: "Turkey", iso2: "tr", ko: "튀르키예", level: "hard" },
  { name: "Saudi Arabia", iso2: "sa", ko: "사우디아라비아", level: "hard" },
  { name: "Morocco", iso2: "ma", ko: "모로코", level: "hard" },
  { name: "South Africa", iso2: "za", ko: "남아프리카공화국", level: "hard", keep: [15, -36, 34, -21] },
  { name: "New Zealand", iso2: "nz", ko: "뉴질랜드", level: "hard", keep: [-180, -53, 180, -29] },
  { name: "Mongolia", iso2: "mn", ko: "몽골", level: "hard" },
];

const round = (v) => Math.round(v * 1000) / 1000; // 약 100m 단위
// 꼭짓점 사이가 이보다 넓으면 경위도 직선으로 점을 채움.
// (지도 데이터의 직선 = 경위도 직선인데, 계산은 대권(구면 최단선)으로 하므로 긴 구간은 어긋남)
const MAX_STEP_DEG = 0.25;
const roundRing = (ring) => {
  const out = [];
  const push = (x, y) => {
    const p = [round(x), round(y)];
    const last = out[out.length - 1];
    if (!last || last[0] !== p[0] || last[1] !== p[1]) out.push(p);
  };
  for (let i = 0; i < ring.length; i++) {
    const [x, y] = ring[i];
    if (i > 0) {
      const [px, py] = ring[i - 1];
      const dx = x - px, dy = y - py;
      // 날짜변경선(±180)을 건너는 구간은 보간하지 않음
      const n = Math.abs(dx) > 180 ? 1 : Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / MAX_STEP_DEG);
      for (let s = 1; s < n; s++) push(px + (dx * s) / n, py + (dy * s) / n);
    }
    push(x, y);
  }
  return out;
};

// 고리의 대략적 중심 (날짜변경선 근처는 경도를 이어 붙여 계산)
function ringCenter(ring) {
  let sx = 0, sy = 0, prev = ring[0][0], off = 0;
  for (const [x, y] of ring) {
    if (x - prev > 180) off -= 360;
    else if (prev - x > 180) off += 360;
    prev = x;
    sx += x + off;
    sy += y;
  }
  let cx = sx / ring.length;
  cx = ((cx + 540) % 360) - 180;
  return [cx, sy / ring.length];
}

const world = JSON.parse(fs.readFileSync(nm("world-atlas", "countries-50m.json"), "utf8"));
const features = topojson.feature(world, world.objects.countries).features;

const out = [];
for (const c of COUNTRIES) {
  const f = features.find((x) => x.properties.name === c.name);
  if (!f) throw new Error("나라를 찾을 수 없음: " + c.name);
  const polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
  const kept = polys.filter((p) => {
    if (!c.keep) return true;
    const [x, y] = ringCenter(p[0]);
    const [x0, y0, x1, y1] = c.keep;
    return x >= x0 && x <= x1 && y >= y0 && y <= y1;
  });
  const coords = kept.map((p) => p.map(roundRing).filter((r) => r.length >= 4));
  out.push({
    id: c.iso2,
    ko: c.ko,
    level: c.level,
    geometry: { type: "MultiPolygon", coordinates: coords },
  });
  console.log(`${c.ko.padEnd(8, "　")} 조각 ${polys.length} → ${kept.length}`);
}

fs.mkdirSync(path.join(root, "data"), { recursive: true });
fs.writeFileSync(path.join(root, "data", "countries.json"), JSON.stringify({ countries: out }));
fs.copyFileSync(nm("world-atlas", "land-50m.json"), path.join(root, "data", "land.json"));

// 지구본을 돌리는 동안·"내 머릿속 지구" 변형용 가벼운 육지 (110m, 1도 간격으로 점을 채움 → 휘어도 매끄러움)
{
  const t = JSON.parse(fs.readFileSync(nm("world-atlas", "land-110m.json"), "utf8"));
  const land = topojson.feature(t, t.objects.land);
  const geom = land.type === "FeatureCollection" ? land.features[0].geometry : land.geometry;
  const polys = geom.type === "Polygon" ? [geom.coordinates] : geom.coordinates;
  const r2 = (v) => Math.round(v * 100) / 100;
  let n = 0;
  const dense = polys.map((p) => p.map((ring) => {
    const out = [];
    for (let i = 0; i < ring.length; i++) {
      const [x, y] = ring[i];
      if (i > 0) {
        const [qx, qy] = ring[i - 1];
        const dx = x - qx, dy = y - qy;
        const k = Math.abs(dx) > 180 ? 1 : Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 1);
        for (let s = 1; s < k; s++) out.push([r2(qx + (dx * s) / k), r2(qy + (dy * s) / k)]);
      }
      out.push([r2(x), r2(y)]);
    }
    n += out.length;
    return out;
  }));
  fs.writeFileSync(path.join(root, "data", "land-coarse.json"), JSON.stringify({ type: "MultiPolygon", coordinates: dense }));
  console.log("land-coarse 점 수:", n);
}

// 나라 경계선 (육지끼리 맞닿은 선만, 해안선 제외): 50m 정밀 / 110m 가벼운(1도 보간)
{
  const r = (d) => (v) => Math.round(v * d) / d;
  const writeMesh = (file, name, round, stepDeg) => {
    const t = JSON.parse(fs.readFileSync(nm("world-atlas", file), "utf8"));
    const mesh = topojson.mesh(t, t.objects.countries, (a, b) => a !== b);
    const lines = mesh.coordinates.map((line) => {
      const out = [];
      for (let i = 0; i < line.length; i++) {
        const [x, y] = line[i];
        if (stepDeg && i > 0) {
          const [qx, qy] = line[i - 1];
          const dx = x - qx, dy = y - qy;
          const k = Math.abs(dx) > 180 ? 1 : Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / stepDeg);
          for (let s = 1; s < k; s++) out.push([round(qx + (dx * s) / k), round(qy + (dy * s) / k)]);
        }
        out.push([round(x), round(y)]);
      }
      return out;
    });
    fs.writeFileSync(path.join(root, "data", name), JSON.stringify({ type: "MultiLineString", coordinates: lines }));
    console.log(name, (fs.statSync(path.join(root, "data", name)).size / 1024).toFixed(0) + "KB");
  };
  writeMesh("countries-50m.json", "borders.json", r(100), 0);
  writeMesh("countries-110m.json", "borders-coarse.json", r(100), 1);
}

fs.mkdirSync(path.join(root, "flags"), { recursive: true });
for (const code of [...COUNTRIES.map((c) => c.iso2), "kr"]) {
  // 캔버스(이미지 저장)에 그릴 때 크기를 알 수 있도록 width/height를 넣음
  const svg = fs.readFileSync(nm("flag-icons", "flags", "4x3", code + ".svg"), "utf8")
    .replace(/<svg\b(?![^>]*\bwidth=)/, '<svg width="640" height="480"');
  fs.writeFileSync(path.join(root, "flags", code + ".svg"), svg);
}

fs.mkdirSync(path.join(root, "vendor"), { recursive: true });
fs.copyFileSync(nm("d3-array", "dist", "d3-array.min.js"), path.join(root, "vendor", "d3-array.min.js"));
fs.copyFileSync(nm("d3-geo", "dist", "d3-geo.min.js"), path.join(root, "vendor", "d3-geo.min.js"));
fs.copyFileSync(nm("topojson-client", "dist", "topojson-client.min.js"), path.join(root, "vendor", "topojson-client.min.js"));

const kb = (f) => (fs.statSync(path.join(root, f)).size / 1024).toFixed(0) + "KB";
console.log("완료:", "countries.json", kb("data/countries.json"), "/ land.json", kb("data/land.json"));
