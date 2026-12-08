// 지도 데이터 만들기: node build-data.mjs
// - data/land.json      : 육지 (world-atlas land-50m, 국경선 없음)
// - data/countries/    : index.json(나라 목록·순위·이름표 위치) + 나라별 "본토" 영역 xx.json (채점·정답 강조용)
// - flags/*.svg         : 국기 이미지 (flag-icons)
// - vendor/*.js         : d3-geo, d3-array, topojson-client (브라우저용)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as topojson from "topojson-client";
import { geoArea, geoCentroid } from "d3-geo";

// 이름표·국기를 놓을 점: 가장 큰 조각의 중심 (앱의 labelPoint와 같음)
function labelPoint(geometry) {
  let best = null, area = -1;
  for (const p of geometry.coordinates) { const g = { type: "Polygon", coordinates: p }; const a = geoArea(g); if (a > area) { area = a; best = g; } }
  return geoCentroid(best);
}

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const nm = (...p) => path.join(here, "node_modules", ...p);

// 출제 나라: 인구 순위(UN 세계인구전망 2024 기준 대략값) 1~100위.
//   쉬움 = 1~15위, 보통 = 16~40위, 어려움 = 41~100위. 게임마다 각 풀에서 10개를 무작위로 뽑음.
//   한국은 기준점이라 출제하지 않음. EXTRA는 예전 버전에서 출제했던 나라(기록 보존용, 출제 안 함).
// [순위, 지도 이름들(합칠 조각), iso2, 한국어, keep?]
// keep: [최소경도, 최소위도, 최대경도, 최대위도] — 조각의 중심이 이 안에 있을 때만 정답 영역으로 씀.
// 해외 영토(프랑스령 기아나, 갈라파고스 등)를 빼기 위한 것. 없으면 전부 사용.
const RANKED = [
  [1, ["India"], "in", "인도"],
  [2, ["China"], "cn", "중국"],
  [3, ["United States of America"], "us", "미국"],
  [4, ["Indonesia"], "id", "인도네시아"],
  [5, ["Pakistan"], "pk", "파키스탄"],
  [6, ["Nigeria"], "ng", "나이지리아"],
  [7, ["Brazil"], "br", "브라질"],
  [8, ["Bangladesh"], "bd", "방글라데시"],
  [9, ["Russia"], "ru", "러시아"],
  [10, ["Ethiopia"], "et", "에티오피아"],
  [11, ["Mexico"], "mx", "멕시코"],
  [12, ["Japan"], "jp", "일본"],
  [13, ["Egypt"], "eg", "이집트"],
  [14, ["Philippines"], "ph", "필리핀"],
  [15, ["Dem. Rep. Congo"], "cd", "콩고민주공화국"],
  [16, ["Vietnam"], "vn", "베트남"],
  [17, ["Iran"], "ir", "이란"],
  [18, ["Turkey"], "tr", "튀르키예"],
  [19, ["Germany"], "de", "독일"],
  [20, ["Thailand"], "th", "태국"],
  [21, ["Tanzania"], "tz", "탄자니아"],
  [22, ["United Kingdom"], "gb", "영국", [-11,49,3,61]],
  [23, ["France"], "fr", "프랑스", [-6,41,10,52]],
  [24, ["South Africa"], "za", "남아프리카공화국", [15,-36,34,-21]],
  [25, ["Italy"], "it", "이탈리아"],
  [26, ["Kenya"], "ke", "케냐"],
  [27, ["Myanmar"], "mm", "미얀마"],
  [28, ["Colombia"], "co", "콜롬비아", [-80,-5,-66,13]],
  [29, ["South Korea"], "kr", "한국"],
  [30, ["Sudan"], "sd", "수단"],
  [31, ["Uganda"], "ug", "우간다"],
  [32, ["Spain"], "es", "스페인", [-10,35,5,44.5]],
  [33, ["Algeria"], "dz", "알제리"],
  [34, ["Iraq"], "iq", "이라크"],
  [35, ["Argentina"], "ar", "아르헨티나"],
  [36, ["Afghanistan"], "af", "아프가니스탄"],
  [37, ["Yemen"], "ye", "예멘"],
  [38, ["Canada"], "ca", "캐나다"],
  [39, ["Angola"], "ao", "앙골라"],
  [40, ["Ukraine"], "ua", "우크라이나"],
  [41, ["Morocco"], "ma", "모로코"],
  [42, ["Poland"], "pl", "폴란드"],
  [43, ["Uzbekistan"], "uz", "우즈베키스탄"],
  [44, ["Malaysia"], "my", "말레이시아"],
  [45, ["Mozambique"], "mz", "모잠비크"],
  [46, ["Ghana"], "gh", "가나"],
  [47, ["Peru"], "pe", "페루"],
  [48, ["Saudi Arabia"], "sa", "사우디아라비아"],
  [49, ["Madagascar"], "mg", "마다가스카르"],
  [50, ["Côte d'Ivoire"], "ci", "코트디부아르"],
  [51, ["Nepal"], "np", "네팔"],
  [52, ["Cameroon"], "cm", "카메룬"],
  [53, ["Venezuela"], "ve", "베네수엘라"],
  [54, ["Niger"], "ne", "니제르"],
  [55, ["Australia"], "au", "호주"],
  [56, ["North Korea"], "kp", "북한"],
  [57, ["Syria"], "sy", "시리아"],
  [58, ["Mali"], "ml", "말리"],
  [59, ["Burkina Faso"], "bf", "부르키나파소"],
  [60, ["Taiwan"], "tw", "대만"],
  [61, ["Sri Lanka"], "lk", "스리랑카"],
  [62, ["Malawi"], "mw", "말라위"],
  [63, ["Zambia"], "zm", "잠비아"],
  [64, ["Kazakhstan"], "kz", "카자흐스탄"],
  [65, ["Chad"], "td", "차드"],
  [66, ["Chile"], "cl", "칠레", [-76,-56,-66,-17]],
  [67, ["Romania"], "ro", "루마니아"],
  [68, ["Somalia", "Somaliland"], "so", "소말리아"],
  [69, ["Senegal"], "sn", "세네갈"],
  [70, ["Guatemala"], "gt", "과테말라"],
  [71, ["Netherlands"], "nl", "네덜란드", [3,50,8,54]],
  [72, ["Ecuador"], "ec", "에콰도르", [-82,-6,-75,2]],
  [73, ["Cambodia"], "kh", "캄보디아"],
  [74, ["Zimbabwe"], "zw", "짐바브웨"],
  [75, ["Guinea"], "gn", "기니"],
  [76, ["Benin"], "bj", "베냉"],
  [77, ["Rwanda"], "rw", "르완다"],
  [78, ["Burundi"], "bi", "부룬디"],
  [79, ["Bolivia"], "bo", "볼리비아"],
  [80, ["Tunisia"], "tn", "튀니지"],
  [81, ["S. Sudan"], "ss", "남수단"],
  [82, ["Haiti"], "ht", "아이티"],
  [83, ["Belgium"], "be", "벨기에"],
  [84, ["Jordan"], "jo", "요르단"],
  [85, ["Dominican Rep."], "do", "도미니카공화국"],
  [86, ["United Arab Emirates"], "ae", "아랍에미리트"],
  [87, ["Cuba"], "cu", "쿠바"],
  [88, ["Honduras"], "hn", "온두라스"],
  [89, ["Sweden"], "se", "스웨덴"],
  [90, ["Czechia"], "cz", "체코"],
  [91, ["Tajikistan"], "tj", "타지키스탄"],
  [92, ["Papua New Guinea"], "pg", "파푸아뉴기니"],
  [93, ["Azerbaijan"], "az", "아제르바이잔"],
  [94, ["Greece"], "gr", "그리스"],
  [95, ["Portugal"], "pt", "포르투갈", [-10,36,-6,42.5]],
  [96, ["Hungary"], "hu", "헝가리"],
  [97, ["Israel"], "il", "이스라엘"],
  [98, ["Togo"], "tg", "토고"],
  [99, ["Belarus"], "by", "벨라루스"],
  [100, ["Austria"], "at", "오스트리아"],
];
const EXTRA = [
  [null, ["Switzerland"], "ch", "스위스"],
  [null, ["New Zealand"], "nz", "뉴질랜드", [-180, -53, 180, -29]],
  [null, ["Mongolia"], "mn", "몽골"],
];
const levelOf = (rank, id) => (id === "kr" || !rank ? "none" : rank <= 15 ? "easy" : rank <= 40 ? "normal" : "hard");
const COUNTRIES = [...RANKED, ...EXTRA].map(([rank, names, iso2, ko, keep]) => ({ rank, names, iso2, ko, keep, level: levelOf(rank, iso2) }));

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
fs.rmSync(path.join(root, "data", "countries"), { recursive: true, force: true });
fs.mkdirSync(path.join(root, "data", "countries"), { recursive: true });
for (const c of COUNTRIES) {
  const fs_ = c.names.map((n) => features.find((x) => x.properties.name === n));
  if (fs_.some((f) => !f)) throw new Error("나라를 찾을 수 없음: " + c.names.join("+"));
  const polys = fs_.flatMap((f) => (f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates));
  const kept = polys.filter((p) => {
    if (!c.keep) return true;
    const [x, y] = ringCenter(p[0]);
    const [x0, y0, x1, y1] = c.keep;
    return x >= x0 && x <= x1 && y >= y0 && y <= y1;
  });
  const coords = kept.map((p) => p.map(roundRing).filter((r) => r.length >= 4));
  const geometry = { type: "MultiPolygon", coordinates: coords };
  // 나라별 파일: 게임에 나온 나라만 그때 받음
  fs.writeFileSync(path.join(root, "data", "countries", c.iso2 + ".json"), JSON.stringify(geometry));
  out.push({ id: c.iso2, ko: c.ko, level: c.level, rank: c.rank, lp: labelPoint(geometry).map(round) });
  if (polys.length !== kept.length) console.log(`${c.ko} 조각 ${polys.length} → ${kept.length}`);
}

fs.mkdirSync(path.join(root, "data"), { recursive: true });
fs.rmSync(path.join(root, "data", "countries.json"), { force: true });
fs.writeFileSync(path.join(root, "data", "countries", "index.json"), JSON.stringify({ countries: out }));
const lv = (l) => out.filter((c) => c.level === l).length;
console.log(`나라 ${out.length}개 (쉬움 ${lv("easy")}, 보통 ${lv("normal")}, 어려움 ${lv("hard")})`);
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
fs.rmSync(path.join(root, "flags"), { recursive: true, force: true });
fs.mkdirSync(path.join(root, "flags"), { recursive: true });
for (const code of COUNTRIES.map((c) => c.iso2)) {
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
console.log("완료:", "countries/index.json", kb("data/countries/index.json"), "/ land.json", kb("data/land.json"));
