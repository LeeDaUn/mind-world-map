// "내 머릿속 지구": 실제 위치 → 내가 찍은 위치 쪽으로 주변 땅을 부드럽게 끌어당기는 구면 변형
//
// 나라마다 (실제 중심 s, 평균적으로 찍은 방향 g, 평균 오차 θ)가 있으면,
// 점 p는 s→g 방향 회전장을 따라 λ·θ·w(p) 만큼 밀림.  w = exp(−d²/2σ²),  d = p와 s 사이 각도.
//   σ = max(최소 반경, 비율 × λθ)  → 한 나라만으로는 접히지 않음 (비율 < √e ≈ 1.65)
// 여러 나라가 겹치면 접힐 수 있으므로, 격자에서 넓이 비(야코비안 행렬식)를 재어
// MIND_MIN_DET 아래로 내려가지 않는 최대 λ를 찾아 그 이상은 키우지 않음 (= 변형 한계).
// 브라우저와 Node 테스트에서 같이 씀.
(function (root) {
  const RAD = Math.PI / 180;
  const R_KM = 6371.0088;
  const vec = ([lon, lat]) => {
    const l = lon * RAD, p = lat * RAD, c = Math.cos(p);
    return [c * Math.cos(l), c * Math.sin(l), Math.sin(p)];
  };
  const toLL = ([x, y, z]) => [Math.atan2(y, x) / RAD, Math.atan2(z, Math.hypot(x, y)) / RAD];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (a) => Math.hypot(a[0], a[1], a[2]);
  const unit = (a) => { const n = norm(a); return [a[0] / n, a[1] / n, a[2] / n]; };
  const angle = (a, b) => Math.atan2(norm(cross(a, b)), dot(a, b));

  // history: { 나라id: [{g:[lon,lat], km}] },  countries: [{id, ko, lp 또는 geometry}]
  // → 변형에 쓸 나라별 기록
  function recordsFrom(history, countries, labelPoint) {
    const out = [];
    for (const c of countries) {
      const h = history[c.id];
      if (!h || !h.length) continue;
      const s = c.lp || labelPoint(c.geometry); // lp: 미리 계산한 이름표 위치
      const km = h.reduce((t, x) => t + x.km, 0) / h.length;
      const sum = h.reduce((t, x) => { const v = vec(x.g); return [t[0] + v[0], t[1] + v[1], t[2] + v[2]]; }, [0, 0, 0]);
      const g = norm(sum) > 1e-9 ? toLL(unit(sum)) : h[h.length - 1].g;
      out.push({ id: c.id, ko: c.ko, s, g, km, n: h.length });
    }
    return out;
  }

  function create(records, cfg) {
    const minSigma = cfg.MIND_MIN_SIGMA_DEG * RAD;
    const ratio = cfg.MIND_SIGMA_RATIO;
    const maxShift = (cfg.MIND_MAX_SHIFT_DEG || 40) * RAD;
    const maxSigma = (cfg.MIND_MAX_SIGMA_DEG || 90) * RAD;
    // 범위 = 비율 × 이동량 (최소~최대 반경 사이). 이동량/범위 < √e 이면 한 나라만으로는 접히지 않음
    const sigmaOf = (amp) => Math.min(maxSigma, Math.max(minSigma, ratio * amp));
    const fields = [];
    for (const r of records) {
      if (r.km < 1) continue; // 맞힌 나라는 움직이지 않음
      const s = vec(r.s), gv = vec(r.g);
      let axis = cross(s, gv);
      if (norm(axis) < 1e-9) continue;
      axis = unit(axis);
      fields.push({ id: r.id, s, axis, theta: r.km / R_KM, limit: Infinity });
    }

    // 나라별 실제 이동량: 과장 × 오차, 단 나라별 한계(limit)와 최대 이동(maxShift)을 넘지 않음
    const ampOf = (f, lambda) => Math.min(lambda * f.theta, f.limit, maxShift);

    // p(단위벡터)를 λ배 변형한 위치
    function warpVec(p, lambda) {
      let vx = 0, vy = 0, vz = 0;
      for (const f of fields) {
        const amp = ampOf(f, lambda);
        const sigma = sigmaOf(amp);
        const d = angle(p, f.s);
        if (d > sigma * 3.2) continue;
        const w = amp * Math.exp(-(d * d) / (2 * sigma * sigma));
        const t = cross(f.axis, p); // 회전 방향(접선)
        vx += w * t[0]; vy += w * t[1]; vz += w * t[2];
      }
      const m = Math.hypot(vx, vy, vz);
      if (m < 1e-12) return p;
      const c = Math.cos(m), sn = Math.sin(m) / m;
      return unit([p[0] * c + vx * sn, p[1] * c + vy * sn, p[2] * c + vz * sn]);
    }
    const warp = (ll, lambda) => (lambda <= 0 || !fields.length ? ll : toLL(warpVec(vec(ll), lambda)));

    // 넓이 비(접평면 야코비안 행렬식)
    function det(lon, lat, lambda) {
      const h = 0.4 * RAD;
      const l = lon * RAD, p = lat * RAD;
      const e = [-Math.sin(l), Math.cos(l), 0];
      const n = [-Math.sin(p) * Math.cos(l), -Math.sin(p) * Math.sin(l), Math.cos(p)];
      const p0 = vec([lon, lat]);
      const pe = unit([p0[0] + h * e[0], p0[1] + h * e[1], p0[2] + h * e[2]]);
      const pn = unit([p0[0] + h * n[0], p0[1] + h * n[1], p0[2] + h * n[2]]);
      const q0 = warpVec(p0, lambda), qe = warpVec(pe, lambda), qn = warpVec(pn, lambda);
      const [ql, qp] = toLL(q0).map((v) => v * RAD);
      const e2 = [-Math.sin(ql), Math.cos(ql), 0];
      const n2 = [-Math.sin(qp) * Math.cos(ql), -Math.sin(qp) * Math.sin(ql), Math.cos(qp)];
      const de = [qe[0] - q0[0], qe[1] - q0[1], qe[2] - q0[2]];
      const dn = [qn[0] - q0[0], qn[1] - q0[1], qn[2] - q0[2]];
      return (dot(de, e2) * dot(dn, n2) - dot(dn, e2) * dot(de, n2)) / (h * h);
    }

    // 변형 영향권 안의 격자 점들
    const reach = (f, lambda) => { const amp = ampOf(f, lambda); return sigmaOf(amp) * 3.2 + amp; };
    function gridPoints(lambda) {
      const pts = [];
      for (let lat = -84; lat <= 84; lat += 3) {
        const step = 3 / Math.max(0.2, Math.cos(lat * RAD));
        for (let lon = -180; lon < 180; lon += step) {
          const p = vec([lon, lat]);
          if (fields.some((f) => angle(p, f.s) < reach(f, lambda))) pts.push([lon, lat]);
        }
      }
      return pts;
    }
    function minDet(lambda) {
      let m = Infinity;
      for (const [lon, lat] of gridPoints(lambda)) m = Math.min(m, det(lon, lat, lambda));
      return m;
    }

    // 나라별 한계 정하기: 최대 과장(lambdaMax)에서 넓이비가 너무 작아지는(접히기 직전) 곳이 있으면,
    // 그곳에 영향을 주는 나라들의 이동량만 20%씩 줄이기를 반복. 부딪히지 않는 나라는 그대로 과장됨.
    function fitLimits(lambdaMax) {
      for (const f of fields) f.limit = Infinity;
      for (let iter = 0; iter < 30; iter++) {
        const bad = gridPoints(lambdaMax).filter(([lon, lat]) => det(lon, lat, lambdaMax) < cfg.MIND_MIN_DET).map(vec);
        if (!bad.length) break;
        for (const f of fields) {
          const amp = ampOf(f, lambdaMax);
          const sigma = sigmaOf(amp);
          // 그 지점에서 이 나라가 끄는 힘이 15% 이상일 때만 (d < 1.95σ)
          if (bad.some((p) => angle(p, f.s) < sigma * 1.95)) f.limit = amp * 0.8;
        }
      }
      return fields.filter((f) => f.limit < Math.min(lambdaMax * f.theta, maxShift)).length;
    }

    // 접히지 않는 최대 λ (상한 maxLambda)
    function safeLambda(maxLambda) {
      if (!fields.length) return maxLambda;
      if (minDet(maxLambda) >= cfg.MIND_MIN_DET) return maxLambda;
      let lo = 0, hi = maxLambda;
      for (let i = 0; i < 9; i++) {
        const mid = (lo + hi) / 2;
        if (minDet(mid) >= cfg.MIND_MIN_DET) lo = mid; else hi = mid;
      }
      return lo;
    }

    function warpGeometry(geom, lambda) {
      const mapRing = (ring) => ring.map((pt) => warp(pt, lambda));
      if (geom.type === "Polygon" || geom.type === "MultiLineString") return { type: geom.type, coordinates: geom.coordinates.map(mapRing) };
      if (geom.type === "LineString") return { type: geom.type, coordinates: mapRing(geom.coordinates) };
      return { type: "MultiPolygon", coordinates: geom.coordinates.map((p) => p.map(mapRing)) };
    }

    return { fields, warp, det, minDet, fitLimits, safeLambda, warpGeometry };
  }

  root.MindWarp = { recordsFrom, create };
})(typeof window !== "undefined" ? window : globalThis);
