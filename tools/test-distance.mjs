// 거리 계산 테스트: node test-distance.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as d3 from "d3-geo";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
globalThis.d3 = d3;
await import(pathToFileURL(path.join(root, "js", "geo.js")).href);
const { Geo } = globalThis;

// 나라 목록 + 나라별 영역 파일을 합쳐서 씀
const { countries } = JSON.parse(fs.readFileSync(path.join(root, "data", "countries", "index.json"), "utf8"));
for (const c of countries) c.geometry = JSON.parse(fs.readFileSync(path.join(root, "data", "countries", c.id + ".json"), "utf8"));
const byName = Object.fromEntries(countries.map((c) => [c.ko, c]));
// 변형 테스트는 예전 버전의 30개 나라로 (결과가 흔들리지 않게)
const ORIG30 = "us cn jp ru ca au br in gb it fr es de mx ar eg th vn ph id pt nl ch gr tr sa ma za nz mn".split(" ").map((id) => countries.find((c) => c.id === id));
const config = { SCORE_MAX_PER_QUESTION: 100, SCORE_ZERO_KM: 3000 };

let fail = 0;
function check(label, actual, expected, tol) {
  const ok = Math.abs(actual - expected) <= tol;
  if (!ok) fail++;
  console.log(`${ok ? "통과" : "실패"}  ${label}: ${actual.toFixed(1)} (기대 ${expected}±${tol})`);
}
const dist = (ko, lonlat) => Geo.distanceToCountry(lonlat, byName[ko].geometry).km;

console.log("\n[두 지점 거리] 알려진 값과 비교");
check("서울–도쿄 km", Geo.distanceKm([126.978, 37.5665], [139.6917, 35.6895]), 1159, 10);
check("런던–파리 km", Geo.distanceKm([-0.1276, 51.5072], [2.3522, 48.8566]), 344, 4);
check("뉴욕–로스앤젤레스 km", Geo.distanceKm([-74.006, 40.7128], [-118.2437, 34.0522]), 3936, 20);
check("시드니–산티아고 km (태평양 횡단)", Geo.distanceKm([151.2093, -33.8688], [-70.6693, -33.4489]), 11340, 60);
check("적도 경도 1도 km", Geo.distanceKm([0, 0], [1, 0]), 111.2, 0.2);

console.log("\n[나라 안쪽] 0km 이어야 함");
check("파리 → 프랑스", dist("프랑스", [2.35, 48.86]), 0, 0);
check("코르시카 → 프랑스", dist("프랑스", [9.1, 42.1]), 0, 0);
check("모스크바 → 러시아", dist("러시아", [37.62, 55.75]), 0, 0);
check("추코트카(서경 175도) → 러시아", dist("러시아", [-175, 66]), 0, 0);
check("추코트카(동경 179도) → 러시아", dist("러시아", [179, 67]), 0, 0);
check("앵커리지(알래스카) → 미국", dist("미국", [-149.9, 61.2]), 0, 0);
check("호놀룰루 → 미국", dist("미국", [-157.86, 21.31]), 0, 0);
check("베른 → 스위스", dist("스위스", [7.45, 46.95]), 0, 0);
check("홋카이도 → 일본", dist("일본", [142.5, 43.5]), 0, 0);

console.log("\n[보통·어려움 나라 안쪽] 0km 이어야 함");
const insidePoints = {
  스페인: [-3.7, 40.42], 독일: [13.4, 52.52], 멕시코: [-99.13, 19.43], 아르헨티나: [-64, -34],
  이집트: [31.2, 30.0], 태국: [100.5, 13.75], 베트남: [105.85, 21.03], 필리핀: [121.0, 14.6],
  인도네시아: [106.85, -6.3], 포르투갈: [-8, 39.5], 네덜란드: [5.3, 52.1], 그리스: [23.73, 37.98],
  튀르키예: [32.85, 39.93], 사우디아라비아: [46.7, 24.7], 모로코: [-6, 33], 남아프리카공화국: [25, -29],
  뉴질랜드: [175.5, -39], 몽골: [106.9, 47.9],
};
for (const [ko, p] of Object.entries(insidePoints)) check(`${ko} 안쪽`, dist(ko, p), 0, 0);
check("나라 수 (인구 1~100위 + 예전 나라 3개)", countries.length, 103, 0);
const LV_COUNT = { easy: 15, normal: 24, hard: 60 };
for (const lv of Object.keys(LV_COUNT)) check(`${lv} 풀 크기`, countries.filter((c) => c.level === lv).length, LV_COUNT[lv], 0);
check("한국은 출제 안 함", countries.find((c) => c.id === "kr").level === "none" ? 1 : 0, 1, 0);
const fileOk = countries.filter((c) => c.geometry.coordinates.length && fs.existsSync(path.join(root, "flags", c.id + ".svg"))).length;
check("모든 나라에 영역·국기 파일", fileOk, countries.length, 0);
// 국기·이름표 위치(lp)가 자기 나라에서 너무 멀지 않은지 (초승달 모양 나라는 중심이 밖일 수 있음)
const farLp = countries.map((c) => [c.ko, Geo.distanceToCountry(c.lp, c.geometry).km]).filter(([, km]) => km > 150);
check(`국기 위치가 나라에서 150km 넘게 벗어난 나라 ${farLp.map((x) => x[0]).join(",") || "없음"}`, farLp.length, 0, 0);

console.log("\n[새로 추가한 나라 안쪽] 0km 이어야 함");
for (const [ko, p] of Object.entries({
  파키스탄: [73.05, 33.7], 나이지리아: [7.5, 9.05], 콩고민주공화국: [15.3, -4.33], 소말리아: [45.3, 2.05],
  "소말리아(소말릴란드)": [44.06, 9.56], 코트디부아르: [-5.3, 6.8], 대만: [121.5, 25.03], 칠레: [-70.65, -33.45],
  에콰도르: [-78.5, -0.2], 오스트리아: [16.37, 48.2],
})) check(`${ko} 안쪽`, dist(ko.replace(/\(.*\)/, ""), p), 0, 0);
check("갈라파고스 → 에콰도르 (본토 아님, 900km 이상)", Math.min(dist("에콰도르", [-90.5, -0.7]), 1200), 1000, 200);

console.log("\n[나라 밖] 국경까지 거리");
// 이집트 남쪽 국경은 북위 22도 직선 → 북위 20도에서 위도 2도(≈222km)
check("수단(동경 28, 북위 20) → 이집트", dist("이집트", [28, 20]), 222.4, 3);
// 미국–캐나다 국경은 북위 49도 → 북위 51도에서 ≈222km
check("캐나다(서경 100, 북위 51) → 미국", dist("미국", [-100, 51]), 222.4, 3);
check("캐나다(서경 100, 북위 51) → 캐나다", dist("캐나다", [-100, 51]), 0, 0);
// 날짜변경선 너머에서 재기: 알래스카 서쪽 끝 근처 바다
const nearAleut = dist("러시아", [-172, 64.0]);
check("베링해협 바다 → 러시아 (날짜변경선 근처, 100km 미만)", nearAleut, 50, 50);

console.log("\n[해외 영토는 정답 아님]");
check("프랑스령 기아나 → 프랑스 (6,000km 이상)", Math.min(dist("프랑스", [-53, 4]), 7500), 7000, 1000);
check("카나리아 제도 → 스페인 (1,000km 이상)", Math.min(dist("스페인", [-15.5, 28]), 1500), 1250, 250);

console.log("\n[교차 검증] 무작위 300점: 정밀 계산 ≤ 꼭짓점 최소거리, 차이 15km 미만");
{
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  let bad = 0, worst = 0;
  for (let i = 0; i < 300; i++) {
    const c = countries[i % countries.length];
    const p = [rand() * 360 - 180, rand() * 160 - 80];
    const exact = Geo.distanceToCountry(p, c.geometry);
    if (exact.inside) continue;
    let vmin = Infinity;
    for (const poly of c.geometry.coordinates) for (const ring of poly) for (const v of ring) vmin = Math.min(vmin, Geo.distanceKm(p, v));
    const gap = vmin - exact.km;
    worst = Math.max(worst, gap);
    // 가장 가까운 점까지의 거리도 km와 같아야 함
    if (gap < -1e-6 || gap > 15 || Math.abs(Geo.distanceKm(p, exact.nearest) - exact.km) > 0.01) bad++;
  }
  check(`어긋난 점 수 (최대 차이 ${worst.toFixed(1)}km)`, bad, 0, 0);
}

console.log("\n[점수]");
check("0km → 100점", Geo.scoreFor(0, config), 100, 0);
check("1,500km → 50점", Geo.scoreFor(1500, config), 50, 0);
check("3,000km 이상 → 0점", Geo.scoreFor(5000, config), 0, 0);

console.log("\n[내 머릿속 지구 변형]");
{
  await import(pathToFileURL(path.join(root, "js", "warp.js")).href);
  const { MindWarp } = globalThis;
  const cfg = { MIND_MIN_SIGMA_DEG: 9, MIND_SIGMA_RATIO: 1.25, MIND_MIN_DET: 0.25, MIND_MAX_SHIFT_DEG: 30 };
  const labelPoint = (geom) => {
    let best = null, area = -1;
    for (const p of geom.coordinates) { const g = { type: "Polygon", coordinates: p }; const a = d3.geoArea(g); if (a > area) { area = a; best = g; } }
    return d3.geoCentroid(best);
  };
  // 프랑스를 동쪽으로 1,500km 빗나가게 찍은 기록 하나
  const fr = byName["프랑스"];
  const frC = labelPoint(fr.geometry);
  const history1 = { fr: [{ g: [frC[0] + 20, frC[1]], km: 1500 }] };
  const rec1 = MindWarp.recordsFrom(history1, countries, labelPoint);
  const w1 = MindWarp.create(rec1, cfg);
  const moved = w1.warp(frC, 1);
  check("과장 1배: 프랑스 중심이 오차만큼 이동 (km)", Geo.distanceKm(frC, moved), 1500, 1);
  check("이동 방향: 동쪽(경도 증가)", moved[0] > frC[0] ? 1 : 0, 1, 0);
  check("과장 2배: 2배 이동 (km)", Geo.distanceKm(frC, w1.warp(frC, 2)), 3000, 2);
  check("과장 0배: 그대로", Geo.distanceKm(frC, w1.warp(frC, 0)), 0, 0);
  check("멀리 떨어진 곳(호주)은 거의 그대로 (km, 3배)", Geo.distanceKm([134, -25], w1.warp([134, -25], 3)), 0, 30);
  check("한 나라만이면 3배에서도 한계 없음", w1.fitLimits(3), 0, 0);

  // 이웃 나라를 서로를 향해 크게 끌어당겨 엇갈리게 → 접힘 위험 → 한계가 걸려야 함
  const de = byName["독일"], es = byName["스페인"];
  const deC = labelPoint(de.geometry), esC = labelPoint(es.geometry);
  const history2 = {
    fr: [{ g: [frC[0] + 30, frC[1] + 4], km: 2000 }],   // 프랑스 → 동쪽
    de: [{ g: [deC[0] - 30, deC[1] - 4], km: 2000 }],   // 독일 → 서쪽 (서로 엇갈림)
    es: [{ g: [esC[0] + 25, esC[1] + 12], km: 1800 }],  // 스페인 → 북동쪽
  };
  // 멀리 떨어진 뉴질랜드도 하나 빗나감 → 유럽 충돌과 상관없이 그대로 과장돼야 함
  const nzC = labelPoint(byName["뉴질랜드"].geometry);
  history2.nz = [{ g: [nzC[0] - 10, nzC[1] + 5], km: 900 }];
  const w2 = MindWarp.create(MindWarp.recordsFrom(history2, countries, labelPoint), cfg);
  const before = w2.minDet(3);
  const limited = w2.fitLimits(3);
  const safe = w2.safeLambda(3);
  console.log(`  유럽 3개국 + 뉴질랜드: 한계 전 3배 최소 넓이비 ${before.toFixed(2)} → 나라별 한계 ${limited}개 적용, 전체 허용 ${safe.toFixed(2)}배`);
  check("나라별 한계 후 3배에서도 최소 넓이비 ≥ 0.25", w2.minDet(3) >= 0.25 ? 1 : 0, 1, 0);
  check("전체 과장은 3배 그대로", safe, 3, 0);
  check("뉴질랜드는 한계 없이 3배 이동 (km)", Geo.distanceKm(nzC, w2.warp(nzC, 3)), 2700, 3);
  let minFine = Infinity;
  for (const lam of [1, 2, 3]) for (let lat = 20; lat <= 70; lat += 1) for (let lon = -40; lon <= 60; lon += 1) minFine = Math.min(minFine, w2.det(lon, lat, lam));
  check("1·2·3배, 1도 간격 촘촘한 격자에서도 뒤집힘 없음", minFine > 0 ? 1 : 0, 1, 0);
  console.log(`  (촘촘한 격자 최소 넓이비 ${minFine.toFixed(2)})`);

  // 지구 반대편을 찍어도 최대 40도까지만 이동
  const w4 = MindWarp.create(MindWarp.recordsFrom({ ar: [{ g: [100, 30], km: 15000 }] }, countries, labelPoint), cfg);
  const arC = labelPoint(byName["아르헨티나"].geometry);
  check("반대편 오답: 최대 이동 30도(≈3,336km)", Geo.distanceKm(arC, w4.warp(arC, 3)), 3336, 5);

  // 30개 나라 전부 무작위로 크게 빗나감
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const history3 = {};
  for (const c of ORIG30) { const s = labelPoint(c.geometry); history3[c.id] = [{ g: [s[0] + (rnd() - 0.5) * 60, Math.max(-80, Math.min(80, s[1] + (rnd() - 0.5) * 40))], km: 500 + rnd() * 3000 }]; }
  const w3 = MindWarp.create(MindWarp.recordsFrom(history3, countries, labelPoint), cfg);
  const t0 = performance.now();
  const before3 = w3.minDet(3);
  check(`30개 나라 무작위: 한계 전에는 기준 아래로 찌그러짐 (넓이비 ${before3.toFixed(2)})`, before3 < 0.25 ? 1 : 0, 1, 0);
  const lim3 = w3.fitLimits(3);
  const safe3 = w3.safeLambda(3);
  const ms = performance.now() - t0;
  check(`30개 나라 무작위: 최소 넓이비 ≥ 0.25 (한계 ${lim3}개, 전체 ${safe3.toFixed(2)}배, 계산 ${ms.toFixed(0)}ms)`, w3.minDet(safe3) >= 0.25 ? 1 : 0, 1, 0);
  check("30개 나라 무작위: 전체 과장은 3배 유지", safe3, 3, 0);

  // 실제 설정(10배 고정, 넓은 범위)으로도 접히지 않는지
  const real = { MIND_LAMBDA: 10, MIND_MIN_SIGMA_DEG: 25, MIND_MAX_SIGMA_DEG: 60, MIND_SIGMA_RATIO: 1.25, MIND_MIN_DET: 0.1, MIND_MAX_SHIFT_DEG: 70 };
  const L = real.MIND_LAMBDA;
  for (const [name, spread, kmMin, kmMax] of [["보통 실력(오차 200~1,000km)", 12, 200, 1000], ["크게 빗나감(오차 500~3,500km)", 60, 500, 3500]]) {
    seed = 7;
    const h = {};
    for (const c of ORIG30) { const s = labelPoint(c.geometry); h[c.id] = [{ g: [s[0] + (rnd() - 0.5) * spread, Math.max(-80, Math.min(80, s[1] + (rnd() - 0.5) * spread * 0.6))], km: kmMin + rnd() * (kmMax - kmMin) }]; }
    const recs = MindWarp.recordsFrom(h, countries, labelPoint);
    const w = MindWarp.create(recs, real);
    const t = performance.now();
    const lim = w.fitLimits(L), safe = w.safeLambda(L), dt = performance.now() - t;
    const moved = recs.map((r) => Geo.distanceKm(r.s, w.warp(r.s, safe)));
    const avg = moved.reduce((a, b) => a + b, 0) / moved.length;
    console.log(`  10배 ${name}: 한계 ${lim}개, 전체 ${safe.toFixed(2)}배, 평균 이동 ${avg.toFixed(0)}km, 최대 ${Math.max(...moved).toFixed(0)}km, ${dt.toFixed(0)}ms`);
    check(`10배 ${name}: 최소 넓이비 ≥ 0.1 (안 뒤집힘)`, w.minDet(safe) >= 0.1 ? 1 : 0, 1, 0);
  }
}

console.log(fail ? `\n실패 ${fail}개` : "\n모두 통과");
process.exit(fail ? 1 : 0);
