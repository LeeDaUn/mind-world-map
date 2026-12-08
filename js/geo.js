// 채점용 거리 계산 (브라우저와 Node 테스트에서 같이 씀)
// - 나라 안: 0km (d3.geoContains, 구면 기준)
// - 나라 밖: 가장 가까운 국경(해안선 포함)까지의 구면 거리
//   국경을 이루는 각 선분을 대권 호로 보고, 점에서 호까지의 최단 거리를 정확히 계산.
//   3차원 단위벡터로 계산하므로 날짜변경선(러시아, 미국)에 걸쳐도 따로 처리할 것이 없음.
(function (root) {
  const R = 6371.0088; // 지구 평균 반지름(km)
  const RAD = Math.PI / 180;

  const vec = ([lon, lat]) => {
    const l = lon * RAD, p = lat * RAD, c = Math.cos(p);
    return [c * Math.cos(l), c * Math.sin(l), Math.sin(p)];
  };
  const lonlat = ([x, y, z]) => [Math.atan2(y, x) / RAD, Math.atan2(z, Math.hypot(x, y)) / RAD];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (a) => Math.hypot(a[0], a[1], a[2]);
  // 두 단위벡터 사이 각도 (짧은 거리에서도 정확한 atan2 방식)
  const angle = (a, b) => Math.atan2(norm(cross(a, b)), dot(a, b));

  // 두 경위도 점 사이 거리(km)
  function distanceKm(a, b) {
    return angle(vec(a), vec(b)) * R;
  }

  // 나라 경계 선분을 미리 벡터로 바꿔 둠 (나라마다 한 번)
  const cache = new WeakMap();
  function segmentsOf(geometry) {
    let segs = cache.get(geometry);
    if (segs) return segs;
    segs = [];
    const polys = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
    for (const poly of polys) {
      for (const ring of poly) {
        let prev = vec(ring[0]);
        for (let i = 1; i < ring.length; i++) {
          const cur = vec(ring[i]);
          const n = cross(prev, cur);
          const len = norm(n);
          segs.push({ a: prev, b: cur, n: len > 1e-12 ? [n[0] / len, n[1] / len, n[2] / len] : null });
          prev = cur;
        }
      }
    }
    cache.set(geometry, segs);
    return segs;
  }

  // 점 p에서 호 a→b 위의 가장 가까운 점과 그 각거리
  function closestOnArc(p, s) {
    if (s.n) {
      const d = dot(p, s.n);
      const c = [p[0] - d * s.n[0], p[1] - d * s.n[1], p[2] - d * s.n[2]];
      const cl = norm(c);
      if (cl > 1e-12) {
        const q = [c[0] / cl, c[1] / cl, c[2] / cl];
        // q가 a와 b 사이(호 안)에 있는지
        if (dot(cross(s.a, q), s.n) >= 0 && dot(cross(q, s.b), s.n) >= 0) {
          return { ang: Math.asin(Math.min(1, Math.abs(d))), q };
        }
      }
    }
    const da = angle(p, s.a), db = angle(p, s.b);
    return da <= db ? { ang: da, q: s.a } : { ang: db, q: s.b };
  }

  // 결과: { km, inside, nearest: [lon, lat] }
  function distanceToCountry(point, geometry) {
    if (root.d3.geoContains(geometry, point)) return { km: 0, inside: true, nearest: point };
    const p = vec(point);
    let best = Infinity, bestQ = null;
    for (const s of segmentsOf(geometry)) {
      const r = closestOnArc(p, s);
      if (r.ang < best) { best = r.ang; bestQ = r.q; }
    }
    return { km: best * R, inside: false, nearest: lonlat(bestQ) };
  }

  function scoreFor(km, cfg, level) {
    const max = cfg.SCORE_MAX_PER_QUESTION;
    const zero = (level && cfg.SCORE_ZERO_KM_BY_LEVEL && cfg.SCORE_ZERO_KM_BY_LEVEL[level]) || cfg.SCORE_ZERO_KM;
    return Math.max(0, Math.round(max * (1 - km / zero)));
  }

  root.Geo = { distanceKm, distanceToCountry, scoreFor, EARTH_RADIUS_KM: R };
})(typeof window !== "undefined" ? window : globalThis);
