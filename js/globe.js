// 3D 지구본 (canvas + d3 정사영)
// 손가락으로 돌리기 · 두 손가락/휠로 확대 · 짧게 탭하면 onTap(lonlat) · 관성 · 자동 회전
(function () {
  const RAD = Math.PI / 180;
  const flagImgs = {};
  const instances = [];
  function flagImg(id) {
    if (!flagImgs[id]) {
      const i = new Image();
      i.onload = () => instances.forEach((g) => g.redraw()); // 국기가 늦게 오면 다시 그림
      i.src = `flags/${id}.svg`;
      flagImgs[id] = i;
    }
    return flagImgs[id];
  }

  class GlobeView {
    // opts: land(정밀), landCoarse(돌릴 때), onTap, center, autoRotate, interactive, padding
    constructor(canvas, opts = {}) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      this.cfg = window.CONFIG;
      this.T = this.cfg.THEME;
      this.onTap = opts.onTap || null;
      this.interactive = opts.interactive !== false;
      this.land = opts.land;
      this.landCoarse = opts.landCoarse || opts.land;
      this.landOverride = null; // 변형된 땅 (내 머릿속 지구)
      this.borders = opts.borders || null;
      this.bordersCoarse = opts.bordersCoarse || opts.borders || null;
      this.bordersOverride = null;
      this.padding = opts.padding ?? 0.86;
      this.projection = d3.geoOrthographic().clipAngle(90).precision(0.4);
      this.path = d3.geoPath(this.projection, this.ctx);
      const c = opts.center || this.cfg.GLOBE_START;
      this.rot = [-c[0], -c[1], 0];
      this.z = 1;
      this.autoRotate = !!opts.autoRotate;
      this.autoPausedUntil = 0;
      this.vel = null;           // 관성 [도/ms, 도/ms]
      this.lastMove = 0;
      this.drewCoarse = false;
      this.dirty = true;

      this.highlight = null;     // 정답 나라
      this.lines = [];           // [[from, to]]
      this.markers = [];         // {lonlat, type, ...}
      this.pin = null;
      this.home = this.cfg.HOME;

      instances.push(this);
      this._resize();
      new ResizeObserver(() => this._resize()).observe(canvas);
      if (this.interactive) this._bindPointer();
      this._t0 = performance.now();
      requestAnimationFrame((t) => this._loop(t));
    }

    // ---------- 상태 ----------
    get center() { return [-this.rot[0], -this.rot[1]]; }
    get radius() { return (Math.min(this.w, this.h) / 2) * this.padding * this.z; }
    redraw() { this.dirty = true; }

    _resize() {
      const r = this.canvas.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.w = r.width; this.h = r.height; this.dpr = dpr;
      this.canvas.width = Math.round(r.width * dpr);
      this.canvas.height = Math.round(r.height * dpr);
      this.dirty = true;
    }

    _visible() { return this.w > 0 && this.canvas.offsetParent !== null; }

    _loop(now) {
      const dt = Math.min(64, now - (this._last || now));
      this._last = now;
      if (this._visible()) {
        if (this.anim) this._stepAnim(now);
        else if (this.vel && !this.dragging) {
          this.rot[0] += this.vel[0] * dt;
          this.rot[1] = clampLat(this.rot[1] + this.vel[1] * dt);
          this.vel[0] *= 0.93; this.vel[1] *= 0.93;
          if (Math.abs(this.vel[0]) + Math.abs(this.vel[1]) < 0.002) this.vel = null;
          this._moved();
        } else if (this.autoRotate && !this.dragging && now > this.autoPausedUntil) {
          this.rot[0] += (this.cfg.GLOBE_AUTO_SPEED * dt) / 1000;
          this._moved();
        }
        // 멈추면 정밀한 땅으로 한 번 더 그림
        if (this.drewCoarse && now - this.lastMove > 180 && !this.dragging) this.dirty = true;
        if (this.dirty) this.draw(now);
      }
      requestAnimationFrame((t) => this._loop(t));
    }

    _moved() { this.lastMove = performance.now(); this.dirty = true; }

    // ---------- 그리기 ----------
    draw(now = performance.now()) {
      const { ctx, w, h, T } = this;
      if (!w) return;
      this.dirty = false;
      const R = this.radius, cx = w / 2, cy = h / 2;
      this.projection.scale(R).translate([cx, cy]).rotate(this.rot);
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      // 그림자
      if (this.z < 1.6) {
        ctx.save();
        ctx.fillStyle = "rgba(43,45,66,0.12)";
        ctx.beginPath();
        ctx.ellipse(cx + R * 0.06, cy + R * 0.08, R, R, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 바다
      const sphere = { type: "Sphere" };
      const g = ctx.createRadialGradient(cx - R * 0.35, cy - R * 0.4, R * 0.1, cx, cy, R);
      g.addColorStop(0, T.oceanLight);
      g.addColorStop(0.55, T.ocean);
      g.addColorStop(1, T.oceanDeep);
      ctx.beginPath(); this.path(sphere); ctx.fillStyle = g; ctx.fill();

      ctx.beginPath(); this.path(d3.geoGraticule10());
      ctx.strokeStyle = T.grid; ctx.lineWidth = 1; ctx.stroke();

      // 땅: 움직이는 중엔 가벼운 데이터
      const moving = this.dragging || this.vel || this.anim || (this.autoRotate && now > this.autoPausedUntil) || now - this.lastMove < 180;
      const land = this.landOverride || (moving ? this.landCoarse : this.land);
      this.drewCoarse = !this.landOverride && land === this.landCoarse && this.land !== this.landCoarse;
      ctx.beginPath(); this.path(land);
      ctx.fillStyle = T.land; ctx.fill();
      ctx.lineJoin = "round"; ctx.lineCap = "round";
      ctx.strokeStyle = T.landEdge; ctx.lineWidth = 1.6; ctx.stroke();

      // 나라 경계선
      const borders = this.landOverride ? this.bordersOverride : (moving ? this.bordersCoarse : this.borders);
      if (borders) {
        ctx.beginPath(); this.path(borders);
        ctx.strokeStyle = T.border; ctx.lineWidth = 1; ctx.stroke();
      }

      // 정답 나라
      if (this.highlight) {
        ctx.beginPath(); this.path(this.highlight);
        ctx.fillStyle = "rgba(255,90,95,0.75)"; ctx.fill();
        ctx.strokeStyle = "#c8323a"; ctx.lineWidth = 2; ctx.stroke();
      }
      // 선
      if (this.lines.length) {
        ctx.beginPath();
        for (const [a, b] of this.lines) this.path({ type: "LineString", coordinates: [a, b] });
        ctx.setLineDash([]);
        ctx.strokeStyle = "#fff"; ctx.lineWidth = 6; ctx.stroke();
        ctx.setLineDash([8, 7]);
        ctx.strokeStyle = T.line; ctx.lineWidth = 3; ctx.stroke();
        ctx.setLineDash([]);
      }

      // 테두리 + 반짝임
      ctx.beginPath(); this.path(sphere);
      ctx.strokeStyle = T.ink; ctx.lineWidth = 3; ctx.stroke();
      if (this.z < 2.5) {
        const s = ctx.createRadialGradient(cx - R * 0.42, cy - R * 0.48, 0, cx - R * 0.42, cy - R * 0.48, R * 0.7);
        s.addColorStop(0, "rgba(255,255,255,0.45)");
        s.addColorStop(1, "rgba(255,255,255,0)");
        ctx.beginPath(); this.path(sphere); ctx.fillStyle = s; ctx.fill();
      }

      // 표시들 (보이는 쪽만)
      const all = [];
      if (this.home) all.push({ lonlat: this.home.lonlat, type: "home", text: this.home.name });
      all.push(...this.markers);
      if (this.pin) all.push(this.pin);
      for (const m of all) {
        if (d3.geoDistance(m.lonlat, this.center) > Math.PI / 2 - 0.03) continue;
        const [x, y] = this.projection(m.lonlat);
        drawMarker(ctx, m, x, y, T, now);
        if (m.type === "pin" && now - m.t0 < 300) this.dirty = true; // 떨어지는 애니메이션
      }
    }

    // ---------- 보기 이동 ----------
    flyTo(lonlat, z, ms = 700) {
      this.vel = null;
      if (!ms) { this.anim = null; this.rot = [-lonlat[0], -clampLat(lonlat[1]), 0]; this.z = z; this._moved(); return; }
      const from = this.center, z0 = this.z;
      const interp = d3.geoInterpolate(from, lonlat);
      this.anim = { t0: performance.now(), ms, interp, z0, z1: z };
      this.autoPausedUntil = performance.now() + ms + 2500;
    }
    _stepAnim(now) {
      const a = this.anim;
      const t = Math.min(1, (now - a.t0) / a.ms), e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      const c = a.interp(e);
      this.rot = [-c[0], -clampLat(c[1]), 0];
      this.z = Math.exp(Math.log(a.z0) + (Math.log(a.z1) - Math.log(a.z0)) * e);
      if (t >= 1) this.anim = null;
      this._moved();
    }
    resetView(animate) {
      if (animate) this.flyTo(this.cfg.GLOBE_START, 1, 600);
      else { this.anim = null; this.vel = null; this.rot = [-this.cfg.GLOBE_START[0], -this.cfg.GLOBE_START[1], 0]; this.z = 1; this._moved(); }
    }
    zoomBy(f) {
      this.flyTo(this.center, clamp(this.z * f, 1, this.cfg.GLOBE_MAX_ZOOM), 250);
    }

    // ---------- 핀 / 정답 ----------
    setPin(lonlat) {
      this.pin = lonlat ? { lonlat, type: "pin", t0: performance.now(), hit: false } : null;
      this.redraw();
    }
    showAnswer(country, guess, nearest, inside) {
      this.highlight = country.geometry;
      this.lines = inside ? [] : [[guess, nearest]];
      this.markers = inside ? [] : [
        { lonlat: nearest, type: "dot" },
        { lonlat: labelPoint(country.geometry), type: "label", text: country.ko },
      ];
      if (this.pin) this.pin.hit = inside;
      // 핀, 가장 가까운 국경, 나라가 모두 보이게
      const center = inside ? guess : d3.geoInterpolate(guess, nearest)(0.5);
      let maxA = Math.max(d3.geoDistance(center, guess), d3.geoDistance(center, nearest));
      const polys = country.geometry.coordinates;
      for (const p of polys) {
        const ring = p[0], step = Math.max(1, Math.floor(ring.length / 60));
        for (let i = 0; i < ring.length; i += step) maxA = Math.max(maxA, d3.geoDistance(center, ring[i]));
      }
      const z = maxA >= 1.3 ? 1 : clamp(0.72 / Math.sin(Math.max(maxA, 0.01)), 1, this.cfg.MAX_FIT_ZOOM);
      this.flyTo(center, z, 750);
      this.redraw();
    }
    clearAnswer() {
      this.highlight = null; this.lines = []; this.markers = [];
      this.redraw();
    }

    // ---------- 입력 ----------
    _bindPointer() {
      const cv = this.canvas;
      const pts = new Map();
      let g = null;
      const local = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
      const pair = () => {
        const [a, b] = [...pts.values()];
        return { cx: (a[0] + b[0]) / 2, cy: (a[1] + b[1]) / 2, d: Math.hypot(a[0] - b[0], a[1] - b[1]) };
      };
      const rotateBy = (dx, dy) => {
        const k = 1 / (this.radius * RAD);
        this.rot[0] += dx * k;
        this.rot[1] = clampLat(this.rot[1] - dy * k);
        this._moved();
        return [dx * k, -dy * k];
      };

      cv.addEventListener("pointerdown", (e) => {
        if (e.pointerType === "mouse" && e.button !== 0) return;
        try { cv.setPointerCapture(e.pointerId); } catch {}
        this.anim = null; this.vel = null;
        this.dragging = true;
        this.autoPausedUntil = Infinity;
        const p = local(e);
        pts.set(e.pointerId, p);
        if (pts.size === 1) {
          g = { sx: p[0], sy: p[1], t0: performance.now(), moved: false, multi: false, lastT: performance.now(),
                slop: e.pointerType === "mouse" ? this.cfg.TAP_SLOP_MOUSE : this.cfg.TAP_SLOP_TOUCH };
        } else if (g) { g.multi = true; g.pinch = pair(); }
      });

      cv.addEventListener("pointermove", (e) => {
        if (!pts.has(e.pointerId) || !g) return;
        const prev = pts.get(e.pointerId);
        const p = local(e);
        pts.set(e.pointerId, p);
        if (pts.size >= 2) {
          const now = pair();
          if (g.pinch && g.pinch.d > 0) {
            this.z = clamp(this.z * (now.d / g.pinch.d), 1, this.cfg.GLOBE_MAX_ZOOM);
            rotateBy(now.cx - g.pinch.cx, now.cy - g.pinch.cy);
          }
          g.pinch = now;
          return;
        }
        if (!g.moved && Math.hypot(p[0] - g.sx, p[1] - g.sy) > g.slop) g.moved = true;
        if (g.moved || g.multi) {
          const t = performance.now();
          const d = rotateBy(p[0] - prev[0], p[1] - prev[1]);
          const dt = Math.max(8, t - g.lastT);
          g.v = [d[0] / dt, d[1] / dt];
          g.lastT = t;
        }
      });

      const end = (e) => {
        if (!pts.has(e.pointerId)) return;
        pts.delete(e.pointerId);
        if (!g) return;
        if (pts.size === 1) { g.pinch = null; return; }
        if (pts.size === 0) {
          this.dragging = false;
          this.autoPausedUntil = performance.now() + 2500;
          const isTap = e.type === "pointerup" && !g.moved && !g.multi && performance.now() - g.t0 < this.cfg.TAP_MAX_MS;
          if (g.moved && g.v && performance.now() - g.lastT < 80) this.vel = g.v;
          g = null;
          if (isTap && this.onTap) {
            const [x, y] = local(e);
            const ll = this.lonlatAt(x, y);
            if (ll) this.onTap(ll);
          }
          this._moved();
        }
      };
      cv.addEventListener("pointerup", end);
      cv.addEventListener("pointercancel", end);

      cv.addEventListener("wheel", (e) => {
        e.preventDefault();
        this.anim = null;
        this.z = clamp(this.z * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), 1, this.cfg.GLOBE_MAX_ZOOM);
        this.autoPausedUntil = performance.now() + 2500;
        this._moved();
      }, { passive: false });
      for (const t of ["gesturestart", "gesturechange"]) cv.addEventListener(t, (e) => e.preventDefault());
    }

    lonlatAt(x, y) {
      this.projection.scale(this.radius).translate([this.w / 2, this.h / 2]).rotate(this.rot);
      if (Math.hypot(x - this.w / 2, y - this.h / 2) > this.radius) return null; // 지구 밖
      const ll = this.projection.invert([x, y]);
      return ll && isFinite(ll[0]) && isFinite(ll[1]) ? ll : null;
    }
  }

  // ---------- 표시 그리기 ----------
  function haloText(ctx, text, x, y, fill, size, weight = 700) {
    ctx.font = `${weight} ${size}px Jua, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif`;
    ctx.textAlign = "center";
    ctx.lineJoin = "round";
    ctx.lineWidth = 4;
    ctx.strokeStyle = "#fff";
    ctx.strokeText(text, x, y);
    ctx.fillStyle = fill;
    ctx.fillText(text, x, y);
  }

  function drawMarker(ctx, m, x, y, T, now) {
    if (m.type === "home") {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 ? 3.2 : 7.5, a = (Math.PI / 5) * i - Math.PI / 2;
        ctx[i ? "lineTo" : "moveTo"](x + r * Math.cos(a), y + r * Math.sin(a));
      }
      ctx.closePath();
      ctx.lineWidth = 3; ctx.strokeStyle = "#fff"; ctx.lineJoin = "round"; ctx.stroke();
      ctx.fillStyle = "#ffb703"; ctx.fill();
      ctx.lineWidth = 1.2; ctx.strokeStyle = T.ink; ctx.stroke();
      ctx.textAlign = "left";
      haloTextLeft(ctx, m.text, x + 10, y + 4, T.ink, 12);
    } else if (m.type === "pin") {
      const t = Math.min(1, (now - m.t0) / 280);
      const drop = (1 - easeOutBack(t)) * -16;
      // 그림자
      ctx.fillStyle = "rgba(0,0,0,0.25)";
      ctx.beginPath(); ctx.ellipse(x, y, 5, 2.2, 0, 0, Math.PI * 2); ctx.fill();
      const top = y - 26 + drop;
      ctx.strokeStyle = T.ink; ctx.lineWidth = 2.5; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(x, y + drop * 0.2); ctx.lineTo(x, top); ctx.stroke();
      ctx.beginPath(); ctx.arc(x, top, 10, 0, Math.PI * 2);
      ctx.fillStyle = m.hit ? T.hit : T.pin; ctx.fill();
      ctx.lineWidth = 2.5; ctx.strokeStyle = T.ink; ctx.stroke();
      ctx.beginPath(); ctx.arc(x - 3.5, top - 3.5, 3, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255,255,255,0.85)"; ctx.fill();
    } else if (m.type === "dot") {
      ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2);
      ctx.fillStyle = "#fff"; ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = "#c8323a"; ctx.stroke();
    } else if (m.type === "label") {
      haloText(ctx, m.text, x, y - 10, "#a11d24", 15);
    } else if (m.type === "flag") {
      const img = flagImg(m.id);
      const fw = 26, fh = 19.5;
      ctx.strokeStyle = T.ink; ctx.lineWidth = 2; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 30); ctx.stroke();
      ctx.fillStyle = "#fff";
      roundRect(ctx, x - 1.5, y - 31.5, fw + 3, fh + 3, 3); ctx.fill();
      ctx.lineWidth = 1.5; ctx.stroke();
      if (img.complete && img.naturalWidth) ctx.drawImage(img, x, y - 30, fw, fh);
      ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fillStyle = T.ink; ctx.fill();
      if (m.text) haloText(ctx, m.text, x, y + 14, T.ink, 11);
    }
  }
  function haloTextLeft(ctx, text, x, y, fill, size) {
    ctx.font = `${size}px Jua, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif`;
    ctx.textAlign = "left"; ctx.lineJoin = "round"; ctx.lineWidth = 4; ctx.strokeStyle = "#fff";
    ctx.strokeText(text, x, y); ctx.fillStyle = fill; ctx.fillText(text, x, y);
  }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function easeOutBack(t) { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function clampLat(v) { return clamp(v, -89, 89); }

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

  window.GlobeView = GlobeView;
  window.labelPoint = labelPoint;
})();
