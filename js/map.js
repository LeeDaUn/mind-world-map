// 지도 그리기 + 이동/확대 + 탭 받기
// 지도 좌표(기준 1000px 폭) → 화면 좌표: screen = base × K + T,  K = s0 × k
(function () {
  const NS = "http://www.w3.org/2000/svg";
  const W0 = 1000;

  function el(name, attrs, parent) {
    const n = document.createElementNS(NS, name);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }

  class MapView {
    constructor(svg, wrap, land, opts = {}) {
      this.svg = svg;
      this.wrap = wrap;
      this.cfg = window.CONFIG;
      this.onTap = opts.onTap || (() => {});

      const sphere = { type: "Sphere" };
      this.projection = d3.geoNaturalEarth1().rotate(this.cfg.ROTATE).fitWidth(W0, sphere);
      this.path = d3.geoPath(this.projection);
      const b = this.path.bounds(sphere);
      this.H0 = b[1][1];

      // 확대되는 층(지도 자체)
      this.world = el("g", { class: "world" }, svg);
      el("path", { class: "ocean", d: this.path(sphere) }, this.world);
      el("path", { class: "graticule", d: this.path(d3.geoGraticule10()) }, this.world);
      el("path", { class: "equator", d: this.path({ type: "LineString", coordinates: [[-180, 0], [-90, 0], [0, 0], [90, 0], [180, 0]] }) }, this.world);
      el("path", { class: "land", d: this.path(land) }, this.world);
      if (opts.borders) el("path", { class: "borders", d: this.path(opts.borders) }, this.world);
      this.answerLayer = el("g", { class: "answer-layer" }, this.world);
      el("path", { class: "sphere-edge", d: this.path(sphere) }, this.world);

      // 크기가 고정된 층(핀, 표시)
      this.overlay = el("g", { class: "overlay" }, svg);
      this.items = []; // {base:[x,y], node}

      this.k = 1; this.tx = 0; this.ty = 0; this.s0 = 1;
      this.vw = 0; this.vh = 0;

      this.pin = null;
      this._addHome();
      this._bindPointer();
      this._fit(true);
      new ResizeObserver(() => this._fit(false)).observe(wrap);
    }

    // ---------- 좌표 변환 ----------
    get K() { return this.s0 * this.k; }
    toScreen(base) { return [base[0] * this.K + this.tx, base[1] * this.K + this.ty]; }
    lonlatFromScreen(sx, sy) {
      const bx = (sx - this.tx) / this.K, by = (sy - this.ty) / this.K;
      if (bx < 0 || bx > W0 || by < 0 || by > this.H0) return null;
      const ll = this.projection.invert([bx, by]);
      if (!ll || !isFinite(ll[0]) || !isFinite(ll[1]) || Math.abs(ll[1]) > 90) return null;
      const back = this.projection(ll);
      // 지도(타원) 바깥을 찍으면 무시
      if (!back || Math.hypot(back[0] - bx, back[1] - by) > 0.5) return null;
      return ll;
    }

    // ---------- 보기 상태 ----------
    _fit(initial) {
      const r = this.wrap.getBoundingClientRect();
      if (!r.width || !r.height) return;
      // 화면 크기가 바뀌어도 가운데 보던 곳 유지
      const cx = this.vw ? (this.vw / 2 - this.tx) / this.K : W0 / 2;
      const cy = this.vh ? (this.vh / 2 - this.ty) / this.K : this.H0 / 2;
      this.vw = r.width; this.vh = r.height;
      this.svg.setAttribute("width", this.vw);
      this.svg.setAttribute("height", this.vh);
      this.s0 = Math.min(this.vw / W0, this.vh / this.H0);
      if (initial) { this.k = 1; this.tx = 0; this.ty = 0; }
      else { this.tx = this.vw / 2 - cx * this.K; this.ty = this.vh / 2 - cy * this.K; }
      this._clamp();
      this._render();
    }

    resetView(animate) {
      this._animateTo(1, (this.vw - W0 * this.s0) / 2, (this.vh - this.H0 * this.s0) / 2, animate ? 350 : 0);
    }

    _clamp() {
      const cw = W0 * this.K, ch = this.H0 * this.K;
      this.tx = cw <= this.vw ? (this.vw - cw) / 2 : Math.min(0, Math.max(this.vw - cw, this.tx));
      this.ty = ch <= this.vh ? (this.vh - ch) / 2 : Math.min(0, Math.max(this.vh - ch, this.ty));
    }

    zoomAt(factor, sx, sy) {
      const nk = Math.min(this.cfg.MAX_ZOOM, Math.max(this.cfg.MIN_ZOOM, this.k * factor));
      const f = nk / this.k;
      this.tx = sx - (sx - this.tx) * f;
      this.ty = sy - (sy - this.ty) * f;
      this.k = nk;
      this._clamp();
      this._render();
    }

    zoomBy(factor) {
      const nk = Math.min(this.cfg.MAX_ZOOM, Math.max(this.cfg.MIN_ZOOM, this.k * factor));
      const f = nk / this.k, sx = this.vw / 2, sy = this.vh / 2;
      this._animateTo(nk, sx - (sx - this.tx) * f, sy - (sy - this.ty) * f, 220);
    }

    _animateTo(k, tx, ty, ms) {
      cancelAnimationFrame(this._anim);
      const from = { k: this.k, tx: this.tx, ty: this.ty };
      if (!ms) { this.k = k; this.tx = tx; this.ty = ty; this._clamp(); this._render(); return; }
      const t0 = performance.now();
      const step = (now) => {
        const t = Math.min(1, (now - t0) / ms), e = 1 - Math.pow(1 - t, 3);
        this.k = from.k + (k - from.k) * e;
        this.tx = from.tx + (tx - from.tx) * e;
        this.ty = from.ty + (ty - from.ty) * e;
        this._clamp();
        this._render();
        if (t < 1) this._anim = requestAnimationFrame(step);
      };
      this._anim = requestAnimationFrame(step);
    }

    _render() {
      this.world.setAttribute("transform", `translate(${this.tx},${this.ty}) scale(${this.K})`);
      for (const it of this.items) {
        const [x, y] = this.toScreen(it.base);
        it.node.setAttribute("transform", `translate(${x.toFixed(1)},${y.toFixed(1)})`);
      }
    }

    // ---------- 고정 크기 표시 ----------
    addItem(lonlat, node) {
      const it = { base: this.projection(lonlat), node };
      this.overlay.appendChild(node);
      this.items.push(it);
      const [x, y] = this.toScreen(it.base);
      node.setAttribute("transform", `translate(${x},${y})`);
      return it;
    }
    removeItem(it) {
      if (!it) return;
      it.node.remove();
      this.items = this.items.filter((x) => x !== it);
    }

    _addHome() {
      const g = el("g", { class: "home-mark" });
      el("path", { d: starPath(7, 3, 5), class: "home-star" }, g);
      const t = el("text", { x: 9, y: 4, class: "home-label" }, g);
      t.textContent = this.cfg.HOME.name;
      this.addItem(this.cfg.HOME.lonlat, g);
    }

    setPin(lonlat) {
      this.removeItem(this.pin);
      this.pin = null;
      if (!lonlat) return;
      const g = el("g", { class: "pin" });
      const inner = el("g", { class: "pin-drop" }, g);
      el("ellipse", { cx: 0, cy: 0, rx: 5, ry: 2, class: "pin-shadow" }, inner);
      el("path", { d: "M0,0 C-2,-7 -11,-12 -11,-22 A11,11 0 1 1 11,-22 C11,-12 2,-7 0,0Z", class: "pin-body" }, inner);
      el("circle", { cx: 0, cy: -22, r: 4.2, class: "pin-dot" }, inner);
      this.pin = this.addItem(lonlat, g);
    }

    // ---------- 정답 표시 ----------
    // country: {ko, geometry}, guess/nearest: [lon, lat]
    showAnswer(country, guess, nearest, inside) {
      this.clearAnswer();
      el("path", { class: "answer-country", d: this.path(country.geometry) }, this.answerLayer);
      if (!inside) {
        el("path", { class: "guess-line", d: this.path({ type: "LineString", coordinates: [guess, nearest] }) }, this.answerLayer);
        const dot = el("g", { class: "nearest-mark" });
        el("circle", { r: 4.5 }, dot);
        this.answerItems.push(this.addItem(nearest, dot));
      }
      if (this.pin) this.pin.node.classList.toggle("hit", inside);

      // 나라 이름표: 가장 큰 땅덩어리의 중심 (정답이면 핀과 겹치므로 생략)
      if (!inside) {
        const label = el("g", { class: "answer-label" });
        const t = el("text", { y: -12 }, label);
        t.textContent = country.ko;
        this.answerItems.push(this.addItem(labelPoint(country.geometry), label));
      }
      // 핀 뒤로 보내기 (핀이 위에 보이게)
      if (this.pin) this.overlay.appendChild(this.pin.node);

      this.fitTo(country.geometry, guess);
    }

    clearAnswer() {
      this.answerLayer.replaceChildren();
      for (const it of this.answerItems || []) this.removeItem(it);
      this.answerItems = [];
    }

    // 나라 영역과 점이 모두 보이게 이동/확대
    fitTo(geometry, point) {
      this.fitBounds([geometry], [point]);
    }

    // 여러 나라 영역(geometries)과 점(points)이 모두 보이게
    fitBounds(geometries, points, opts = {}) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      const add = (x, y) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
      for (const g of geometries) { const b = this.path.bounds(g); add(b[0][0], b[0][1]); add(b[1][0], b[1][1]); }
      for (const p of points) { const q = this.projection(p); add(q[0], q[1]); }
      if (!isFinite(x0)) return this.resetView(true);
      const pad = opts.pad ?? 56;
      const maxK = opts.maxZoom ?? this.cfg.MAX_FIT_ZOOM;
      const k = Math.max(this.cfg.MIN_ZOOM, Math.min(maxK,
        (this.vw - pad * 2) / ((x1 - x0) * this.s0 || 1),
        (this.vh - pad * 2) / ((y1 - y0) * this.s0 || 1)));
      const K = this.s0 * k, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
      this._animateTo(k, this.vw / 2 - cx * K, this.vh / 2 - cy * K + (opts.shiftY ?? 10), opts.ms ?? 600);
    }

    // ---------- 결과 지도: 내가 꽂은 국기 ----------
    // answers: [{country:{id, ko, geometry}, guess, nearest, km}]
    setFlags(answers) {
      for (const it of this.flagItems || []) this.removeItem(it);
      this.flagItems = [];
      for (const a of answers) {
        const g = el("g", { class: "flag-mark" });
        el("line", { x1: 0, y1: 0, x2: 0, y2: -30, class: "flag-pole" }, g);
        el("rect", { x: -0.5, y: -30.5, width: 25, height: 19, class: "flag-frame" }, g);
        el("image", { href: `flags/${a.country.id}.svg`, x: 0, y: -30, width: 24, height: 18, preserveAspectRatio: "none" }, g);
        el("circle", { r: 2.6, class: "flag-foot" }, g);
        const t = el("text", { y: 13, class: "flag-name" }, g);
        t.textContent = a.country.ko;
        this.flagItems.push(this.addItem(a.guess, g));
      }
    }

    // 실제 위치 비교: 실제 나라 강조 + 내 국기에서 가장 가까운 국경까지 선
    showComparison(answers) {
      this.clearAnswer();
      for (const a of answers) {
        el("path", { class: "answer-country soft", d: this.path(a.country.geometry) }, this.answerLayer);
      }
      for (const a of answers) {
        if (a.km > 0) el("path", { class: "guess-line", d: this.path({ type: "LineString", coordinates: [a.guess, a.nearest] }) }, this.answerLayer);
      }
    }

    // ---------- 입력: 탭 / 드래그 / 핀치 / 휠 ----------
    _bindPointer() {
      const svg = this.svg;
      const pts = new Map();
      let g = null; // 지금 진행 중인 손동작

      const local = (e) => {
        const r = svg.getBoundingClientRect();
        return [e.clientX - r.left, e.clientY - r.top];
      };
      const pair = () => {
        const [a, b] = [...pts.values()];
        return { cx: (a[0] + b[0]) / 2, cy: (a[1] + b[1]) / 2, d: Math.hypot(a[0] - b[0], a[1] - b[1]) };
      };

      svg.addEventListener("pointerdown", (e) => {
        if (e.pointerType === "mouse" && e.button !== 0) return;
        cancelAnimationFrame(this._anim);
        try { svg.setPointerCapture(e.pointerId); } catch {}
        const p = local(e);
        pts.set(e.pointerId, p);
        if (pts.size === 1) {
          g = { sx: p[0], sy: p[1], t0: performance.now(), moved: false, multi: false,
                slop: e.pointerType === "mouse" ? this.cfg.TAP_SLOP_MOUSE : this.cfg.TAP_SLOP_TOUCH };
        } else if (g) {
          g.multi = true; // 두 손가락이 닿으면 이번 손동작에서는 핀을 찍지 않음
          g.pinch = pair();
        }
      });

      svg.addEventListener("pointermove", (e) => {
        if (!pts.has(e.pointerId) || !g) return;
        const prev = pts.get(e.pointerId);
        const p = local(e);
        pts.set(e.pointerId, p);
        if (pts.size >= 2) {
          const now = pair();
          if (g.pinch && g.pinch.d > 0) {
            this.tx += now.cx - g.pinch.cx;
            this.ty += now.cy - g.pinch.cy;
            this.zoomAt(now.d / g.pinch.d, now.cx, now.cy);
          }
          g.pinch = now;
          return;
        }
        if (!g.moved && Math.hypot(p[0] - g.sx, p[1] - g.sy) > g.slop) g.moved = true;
        if (g.moved || g.multi) {
          this.tx += p[0] - prev[0];
          this.ty += p[1] - prev[1];
          this._clamp();
          this._render();
        }
      });

      const end = (e) => {
        if (!pts.has(e.pointerId)) return;
        pts.delete(e.pointerId);
        if (!g) return;
        if (pts.size === 1) { g.pinch = null; return; } // 한 손가락 남음 → 이어서 이동만
        if (pts.size === 0) {
          const isTap = e.type === "pointerup" && !g.moved && !g.multi &&
                        performance.now() - g.t0 < this.cfg.TAP_MAX_MS;
          g = null;
          if (isTap) {
            const [x, y] = local(e);
            const ll = this.lonlatFromScreen(x, y);
            if (ll) this.onTap(ll);
          }
        }
      };
      svg.addEventListener("pointerup", end);
      svg.addEventListener("pointercancel", end);

      svg.addEventListener("wheel", (e) => {
        e.preventDefault();
        const [x, y] = local(e);
        this.zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002)), x, y);
      }, { passive: false });

      // iOS Safari의 페이지 확대 막기
      for (const t of ["gesturestart", "gesturechange"]) svg.addEventListener(t, (e) => e.preventDefault());
    }
  }

  function labelPoint(geometry) {
    const polys = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
    let best = null, bestArea = -1;
    for (const p of polys) {
      const g = { type: "Polygon", coordinates: p };
      const a = d3.geoArea(g);
      if (a > bestArea) { bestArea = a; best = g; }
    }
    return d3.geoCentroid(best);
  }

  function starPath(R, r, n) {
    let d = "";
    for (let i = 0; i < n * 2; i++) {
      const rad = i % 2 ? r : R, a = (Math.PI / n) * i - Math.PI / 2;
      d += (i ? "L" : "M") + (rad * Math.cos(a)).toFixed(2) + "," + (rad * Math.sin(a)).toFixed(2);
    }
    return d + "Z";
  }

  window.MapView = MapView;
})();
