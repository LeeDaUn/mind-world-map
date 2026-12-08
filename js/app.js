// 화면 흐름: 시작 → 문제(→ 정답) × 10 → 결과(평면 지도 / 내 머릿속 지구)
(function () {
  const C = window.CONFIG;
  const $ = (id) => document.getElementById(id);

  const store = {
    get(key, fallback) {
      try { const v = localStorage.getItem(key); return v == null ? fallback : JSON.parse(v); } catch { return fallback; }
    },
    set(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch {} },
  };

  const state = {
    countries: [],
    level: null,
    questions: [],
    index: 0,
    guess: null,      // 지금 찍은 위치 [lon, lat]
    answers: [],      // {country, guess, km, score, nearest}
    hintShown: false,
  };
  let globe, startGlobe, rmap, mindGlobe; // 문제 지구본, 시작 화면 지구본, 평면 결과 지도, 내 머릿속 지구

  function shuffle(a) {
    a = a.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function show(screen) {
    for (const s of document.querySelectorAll(".screen")) s.hidden = s.id !== "screen-" + screen;
  }

  const fmtKm = (km) => Math.round(km).toLocaleString("ko-KR") + "km";

  // ---------- 시작 ----------
  function renderStart() {
    const best = store.get("mwm.best", {});
    for (const node of document.querySelectorAll("[data-best]")) {
      const v = best[node.dataset.best];
      node.textContent = v == null ? "도전!" : `최고 ${v}점`;
    }
    const plays = Object.values(store.get("mwm.history", {})).reduce((s, l) => s + l.length, 0);
    const hasRecord = plays > 0 || Object.keys(best).length > 0;
    renderConfuse();
    $("btn-reset").disabled = !hasRecord;
    $("btn-reset").textContent = hasRecord ? `기록 지우기 (${plays}번 찍은 기록)` : "기록 없음";
    state.phase = "start";
    show("start");
    startGlobe.redraw();
  }

  // 나라 영역은 나라별 파일로 나뉘어 있어서, 이번 판에 나온 나라만 받음 (한 번 받으면 기억)
  const loadGeometry = (c) =>
    c.geometry ? Promise.resolve(c) :
    (c.loading ||= fetch(`data/countries/${c.id}.json`).then((r) => {
      if (!r.ok) throw new Error(c.id);
      return r.json();
    }).then((g) => { c.geometry = g; return c; }).catch((e) => { c.loading = null; throw e; }));

  let starting = false;
  // 평균 오차가 큰 나라 5개 (3개 나라 이상 찍었을 때만)
  function renderConfuse() {
    const history = store.get("mwm.history", {});
    const byId = Object.fromEntries(state.countries.map((c) => [c.id, c]));
    const rows = Object.entries(history)
      .filter(([id, l]) => byId[id] && l.length)
      .map(([id, l]) => ({ c: byId[id], n: l.length, km: l.reduce((s, x) => s + x.km, 0) / l.length }));
    const top = rows.filter((r) => r.km >= 1).sort((a, b) => b.km - a.km).slice(0, 5);
    $("confuse").hidden = rows.length < 3 || !top.length;
    const ol = $("confuse-list");
    ol.textContent = "";
    top.forEach((r, i) => {
      const li = document.createElement("li");
      li.innerHTML = `<span class="rank">${i + 1}</span><img alt=""><span class="name"></span><span class="km"></span>`;
      li.querySelector("img").src = `flags/${r.c.id}.svg`;
      li.querySelector(".name").textContent = r.c.ko;
      const km = li.querySelector(".km");
      km.textContent = "평균 " + fmtKm(r.km);
      const small = document.createElement("small");
      small.textContent = r.n + "번";
      km.append(small);
      ol.append(li);
    });
  }

  async function startGame(level) {
    if (starting) return;
    starting = true;
    // 단계별 풀(인구 순위 구간)에서 매번 무작위로 10개
    const pool = state.countries.filter((c) => c.level === level);
    const picked = shuffle(pool).slice(0, C.QUESTIONS_PER_GAME);
    const slow = setTimeout(() => toast("지도를 불러오는 중…"), 400);
    try {
      await Promise.all([state.fineReady, ...picked.map(loadGeometry)]);
    } catch (err) {
      console.error(err);
      toast("나라 지도를 불러오지 못했어요. 다시 눌러 주세요.");
      return;
    } finally {
      clearTimeout(slow);
      starting = false;
    }
    state.level = level;
    state.questions = picked;
    state.index = 0;
    state.answers = [];
    show("game");
    showQuestion();
  }

  // ---------- 문제 ----------
  function setPhase(phase) {
    state.phase = phase;
    const answer = phase === "answer";
    $("btn-confirm").hidden = answer;
    $("btn-next").hidden = !answer;
    $("answer-info").hidden = !answer;
    $("screen-game").classList.toggle("is-answer", answer);
  }

  function showQuestion() {
    const q = state.questions[state.index];
    setPhase("question");
    globe.clearAnswer();
    $("q-count").textContent = `${state.index + 1} / ${state.questions.length}`;
    $("q-name").textContent = q.ko;
    $("q-flag").src = `flags/${q.id}.svg`;
    $("q-flag").alt = q.ko + " 국기";
    const card = document.querySelector(".q-card");
    card.classList.remove("pop"); void card.offsetWidth; card.classList.add("pop");
    state.guess = null;
    globe.setPin(null);
    globe.resetView(state.index > 0);
    updateConfirm();
    $("map-hint").hidden = state.hintShown;
    // 처음 하는 사람에게만: 첫 문제에서 손가락 그림으로 "끌어서 돌리기 · 톡 찍기"를 보여줌
    if (state.index === 0 && !store.get("mwm.tutorial", false)) {
      store.set("mwm.tutorial", true);
      const demo = $("gesture-demo");
      demo.hidden = false;
      clearTimeout(state.demoTimer);
      state.demoTimer = setTimeout(hideDemo, 5600);
    }
  }
  function hideDemo() {
    clearTimeout(state.demoTimer);
    $("gesture-demo").hidden = true;
  }

  function updateConfirm() {
    const b = $("btn-confirm");
    b.disabled = !state.guess;
    b.textContent = state.guess ? "여기예요!" : "지구본을 톡 찍어 주세요";
  }

  function onTap(lonlat) {
    if (state.phase !== "question") return;
    state.guess = lonlat;
    globe.setPin(lonlat);
    if (!state.hintShown) { state.hintShown = true; $("map-hint").hidden = true; }
    updateConfirm();
  }

  // ---------- 정답 ----------
  function confirmGuess() {
    if (!state.guess || state.phase !== "question") return;
    const country = state.questions[state.index];
    const r = Geo.distanceToCountry(state.guess, country.geometry);
    const score = Geo.scoreFor(r.km, C, state.level);
    state.answers.push({ country, guess: state.guess, km: r.km, score, nearest: r.nearest });
    saveHistory(country.id, state.guess, r.km);

    setPhase("answer");
    globe.showAnswer(country, state.guess, r.nearest, r.inside);

    $("answer-main").textContent = r.inside ? "정답! 나라 안이에요 🎉" : `${fmtKm(r.km)} 빗나갔어요`;
    $("answer-main").classList.toggle("hit", r.inside);
    $("answer-score").textContent = "+" + score;
    const total = state.answers.reduce((s, a) => s + a.score, 0);
    $("answer-total").textContent = `· 합계 ${total}점`;
    const last = state.index === state.questions.length - 1;
    $("btn-next").textContent = last ? "결과 보기" : "다음";
  }

  function next() {
    if (state.phase !== "answer") return;
    state.index++;
    if (state.index < state.questions.length) showQuestion();
    else showResult();
  }

  // 지금까지 푼 모든 기록 (내 머릿속 지구에 반영)
  function saveHistory(id, guess, km) {
    const h = store.get("mwm.history", {});
    const list = h[id] || [];
    list.push({ g: [round3(guess[0]), round3(guess[1])], km: Math.round(km) });
    h[id] = list.slice(-C.MIND_HISTORY_PER_COUNTRY);
    store.set("mwm.history", h);
  }
  const round3 = (v) => Math.round(v * 1000) / 1000;

  // ---------- 결과 ----------
  function showResult() {
    prefetchAllCountries();
    state.phase = "result";
    show("result");
    setTab("flat");
    if (!rmap) rmap = new MapView($("r-map"), $("r-map-wrap"), state.land, { borders: state.borders });
    else rmap._fit(false);

    const answers = state.answers;
    const total = answers.reduce((s, a) => s + a.score, 0);
    const avg = answers.reduce((s, a) => s + a.km, 0) / answers.length;
    const worst = answers.reduce((w, a) => (a.km > w.km ? a : w), answers[0]);

    $("r-level").textContent = C.LEVEL_NAMES[state.level];
    $("r-total").textContent = total;
    $("r-total-max").textContent = "/" + answers.length * C.SCORE_MAX_PER_QUESTION;
    $("r-avg").textContent = Math.round(avg).toLocaleString("ko-KR");
    if (worst.km > 0) {
      $("r-worst-flag").src = `flags/${worst.country.id}.svg`;
      $("r-worst-flag").alt = worst.country.ko + " 국기";
      $("r-worst-name").textContent = worst.country.ko;
      $("r-worst-km").textContent = fmtKm(worst.km);
    } else {
      $("r-worst-flag").removeAttribute("src");
      $("r-worst-name").textContent = "없음";
      $("r-worst-km").textContent = "모두 정답!";
    }

    const best = store.get("mwm.best", {});
    const isNew = best[state.level] == null || total > best[state.level];
    if (isNew) { best[state.level] = total; store.set("mwm.best", best); }
    $("r-new-best").hidden = !isNew;

    state.summary = {
      levelName: C.LEVEL_NAMES[state.level],
      total,
      maxTotal: answers.length * C.SCORE_MAX_PER_QUESTION,
      avgKm: avg,
      worst: worst.km > 0 ? worst : null,
    };
    setCompare(false);
    rmap.setFlags(answers);
    fitResult(0);
    mind.invalidate();
  }

  function setTab(which) {
    const mindOn = which === "mind";
    $("tab-flat").setAttribute("aria-selected", String(!mindOn));
    $("tab-mind").setAttribute("aria-selected", String(mindOn));
    $("r-map-wrap").hidden = mindOn;
    $("mind-wrap").hidden = !mindOn;
    if (mindOn) mind.open();
    else if (rmap) { rmap._fit(false); }
  }

  function fitResult(ms) {
    const compare = $("btn-compare").getAttribute("aria-pressed") === "true";
    const geos = compare ? state.answers.map((a) => a.country.geometry) : [];
    rmap.fitBounds(geos, state.answers.map((a) => a.guess), { pad: 44, maxZoom: 4, shiftY: 14, ms });
  }

  function setCompare(on) {
    const b = $("btn-compare");
    b.setAttribute("aria-pressed", String(on));
    b.textContent = on ? "실제 위치 숨기기" : "실제 위치 보기";
    if (on) rmap.showComparison(state.answers);
    else rmap.clearAnswer();
    prepareImage(); // 저장 이미지도 화면과 같게
  }

  // ---------- 내 머릿속 지구 ----------
  const mind = {
    warp: null,
    records: [],
    safe: 3,
    t: 1,           // 0 = 정상 지구, 1 = 내 머릿속 지구 (전환 애니메이션)
    target: 1,
    dirty: true,
    selected: null, // 말풍선을 띄운 나라 id

    invalidate() { this.dirty = true; },

    open() {
      if (!mindGlobe) {
        mindGlobe = new GlobeView($("mind-globe"), {
          land: state.landCoarse, landCoarse: state.landCoarse, autoRotate: true, padding: 0.8,
          onTap: (ll, x, y) => {
            // 국기를 누르면 말풍선, 다른 곳을 누르면 닫기
            const m = mindGlobe.markerAt(x, y);
            this.selected = m && m.id !== this.selected ? m.id : null;
            if (this.selected) mindGlobe.autoPausedUntil = performance.now() + 6000;
            this.apply();
          },
        });
        mindGlobe.home = null;
        mindGlobe.tapOutside = true;
      }
      if (this.dirty) this.rebuild();
      mindGlobe.redraw();
    },

    rebuild() {
      this.dirty = false;
      const history = store.get("mwm.history", {});
      this.records = MindWarp.recordsFrom(history, state.countries, labelPoint);
      this.warp = MindWarp.create(this.records, C);
      const nCountries = this.records.length;
      const nPlays = this.records.reduce((s, r) => s + r.n, 0);
      $("mind-note").textContent = "계산 중…";
      // 한계 계산은 조금 걸리므로 화면을 먼저 그린 뒤에
      setTimeout(() => {
        this.limited = this.warp.fitLimits(C.MIND_LAMBDA);  // 부딪히는 나라만 덜 과장
        this.safe = this.warp.safeLambda(C.MIND_LAMBDA);    // 그래도 남는 위험이 있으면 전체 과장을 낮춤 (드묾)
        this.statsText = `지금까지 ${nCountries}개 나라 · ${nPlays}번 찍은 기록`;
        // 처음엔 정상 지구에서 머릿속 지구로 천천히 바뀌는 걸 보여줌
        this.t = 0; this.target = 0;
        this.syncToggle();
        this.apply();
        setTimeout(() => this.toggle(1800), 350);
      }, 30);
      // 처음엔 가장 크게 빗나간 나라 쪽을 보여줌
      const far = this.records.slice().sort((a, b) => b.km - a.km)[0];
      if (far && mindGlobe) mindGlobe.flyTo(far.g, 1, 0);
      this.t = 0; this.target = 0; this.selected = null;
      this.syncToggle();
    },

    lambda() { return Math.min(C.MIND_LAMBDA, this.safe); },

    apply() {
      if (!this.warp || !mindGlobe) return;
      const lam = this.lambda() * this.t;
      mindGlobe.landOverride = this.warp.warpGeometry(state.landCoarse, lam);
      mindGlobe.bordersOverride = state.bordersCoarse ? this.warp.warpGeometry(state.bordersCoarse, lam) : null;
      const pos = this.records.map((r) => this.warp.warp(r.s, lam));
      mindGlobe.markers = this.records.map((r, i) => ({
        lonlat: pos[i], type: "flag", id: r.id, text: r.ko, pri: r.km, selected: r.id === this.selected,
      }));
      // 국기(머릿속 위치) → 실제 위치 옅은 점선. 거의 안 움직였으면 생략
      mindGlobe.ghostLines = this.records.map((r, i) => [pos[i], r.s]).filter(([p, s]) => d3.geoDistance(p, s) > 0.02);
      const sel = this.records.find((r) => r.id === this.selected);
      mindGlobe.bubble = !sel ? null : {
        lonlat: pos[this.records.indexOf(sel)],
        lines: [sel.ko, sel.km < 1 ? `${sel.n}번 모두 정답!` : `평균 ${fmtKm(sel.km)} 빗나감 · ${sel.n}번 찍음`],
      };
      mindGlobe.redraw();
      const notes = [`틀린 만큼 ${C.MIND_LAMBDA}배로 과장했어요 · 국기를 눌러 보세요`];
      if (this.statsText) notes.push(this.statsText);
      $("mind-note").textContent = notes.join(" · ");
    },

    // 정상 ↔ 머릿속 부드럽게 전환
    toggle(ms = 900) {
      this.target = this.target === 1 ? 0 : 1;
      this.syncToggle();
      const from = this.t, to = this.target, t0 = performance.now();
      cancelAnimationFrame(this.raf);
      const step = (now) => {
        const k = Math.min(1, (now - t0) / ms), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        this.t = from + (to - from) * e;
        this.apply();
        if (k < 1) this.raf = requestAnimationFrame(step);
      };
      this.raf = requestAnimationFrame(step);
    },
    syncToggle() {
      const b = $("btn-mind-toggle");
      b.setAttribute("aria-pressed", String(this.target === 1));
      b.textContent = this.target === 1 ? "정상 지구 보기" : "내 머릿속 지구 보기";
    },
  };

  // ---------- 자랑하기 (카톡 등으로 점수 + 링크 보내기) ----------
  async function brag() {
    const s = state.summary;
    const url = location.origin + "/";
    const text = `🌏 내 머릿속 세계지도 ${s.levelName} ${s.total}점! (평균 ${fmtKm(s.avgKm)} 빗나감)\n너는 몇 점 나와? 해 봐!`;
    if (navigator.share) {
      try { await navigator.share({ title: "내 머릿속 세계지도", text, url }); return; }
      catch (e) { if (e && e.name === "AbortError") return; }
    }
    try {
      await navigator.clipboard.writeText(`${text}\n${url}`);
      toast("복사했어요. 카톡에 붙여 넣어 보세요!");
    } catch {
      toast("이 브라우저에서는 공유가 안 돼요");
    }
  }

  // ---------- 이미지 저장 ----------
  let imageToken = 0;
  function prepareImage() {
    const token = ++imageToken;
    const btn = $("r-save");
    state.imageBlob = null;
    btn.disabled = true;
    btn.textContent = "이미지 준비 중…";
    const compare = $("btn-compare").getAttribute("aria-pressed") === "true";
    ResultImage.render({ ...state.summary, answers: state.answers, land: state.land, borders: state.borders, compare })
      .then(ResultImage.toBlob)
      .then((blob) => { if (token === imageToken) state.imageBlob = blob; })
      .catch((err) => console.error(err))
      .finally(() => {
        if (token !== imageToken) return;
        btn.disabled = false;
        btn.textContent = "이미지 저장";
      });
  }

  async function saveImage() {
    if (!state.imageBlob) { prepareImage(); toast("이미지를 만들지 못했어요. 다시 눌러 주세요."); return; }
    const name = `내머릿속세계지도_${state.summary.levelName}_${state.summary.total}점.png`;
    const result = await ResultImage.save(state.imageBlob, name);
    if (result === "downloaded") toast("이미지를 저장했어요");
  }

  let toastTimer;
  function toast(msg) {
    const t = $("toast");
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (t.hidden = true), 2200);
  }

  // ---------- 오프라인 (서비스 워커) ----------
  function registerSW() {
    if (!("serviceWorker" in navigator) || !window.isSecureContext) return;
    navigator.serviceWorker.register("sw.js").catch((e) => console.warn("서비스 워커 등록 실패", e));
  }
  // 한 판 끝나면, 아직 안 받은 나라 지도를 조용히 받아 둠 → 다음부터 인터넷 없이도 아무 나라나 출제 가능
  let prefetched = false;
  function prefetchAllCountries() {
    if (prefetched || !navigator.serviceWorker || !navigator.serviceWorker.controller) return;
    prefetched = true;
    const idle = window.requestIdleCallback || ((f) => setTimeout(f, 1500));
    idle(async () => {
      for (const c of state.countries) {
        if (c.level === "none" || c.geometry) continue;
        try { await fetch(`data/countries/${c.id}.json`); await fetch(`flags/${c.id}.svg`); } catch { return; }
      }
    });
  }

  // ---------- 시작하기 ----------
  async function init() {
    try {
      const json = (f) => fetch(f).then((r) => r.json());
      const none = Promise.resolve(null);
      // 시작 화면에 필요한 가벼운 지도(약 160KB)만 먼저 받고,
      // 정밀 지도(약 800KB)는 화면이 뜬 뒤 뒤에서 받음. 게임 시작 때 다 받았는지 기다림.
      const [coarse, data, bordersCoarse] = await Promise.all([
        json("data/land-coarse.json"),
        json("data/countries/index.json"),
        C.SHOW_BORDERS ? json("data/borders-coarse.json") : none,
      ]);
      state.countries = data.countries;
      state.landCoarse = coarse;
      state.bordersCoarse = bordersCoarse;
      show("game"); // 크기를 재려면 화면이 보여야 함
      globe = new GlobeView($("globe"), {
        land: state.landCoarse, landCoarse: state.landCoarse, borders: bordersCoarse, bordersCoarse, onTap, padding: 0.84,
      });
      const loadFine = () => Promise.all([
        json("data/land.json"),
        C.SHOW_BORDERS ? json("data/borders.json") : none,
      ]).then(([land, borders]) => {
        state.land = topojson.feature(land, land.objects.land);
        state.borders = borders;
        globe.land = state.land;
        globe.borders = borders || bordersCoarse;
        globe.redraw();
      });
      // 실패하면 게임 시작 때 한 번 더 시도
      state.fineReady = loadFine().catch(() => { state.fineReady = loadFine(); return state.fineReady; });
      startGlobe = new GlobeView($("start-globe"), {
        land: state.landCoarse, landCoarse: state.landCoarse, borders: bordersCoarse,
        autoRotate: true, padding: 0.92, center: [127, 20],
      });
      renderStart();
      $("loading").hidden = true;
      registerSW();
    } catch (err) {
      console.error(err);
      $("loading").textContent = "지도를 불러오지 못했어요. 새로고침해 주세요.";
    }

    for (const b of document.querySelectorAll(".level-btn")) b.addEventListener("click", () => startGame(b.dataset.level));
    $("globe").addEventListener("pointerdown", hideDemo); // 직접 만지면 안내는 바로 닫음
    $("btn-confirm").addEventListener("click", confirmGuess);
    $("btn-next").addEventListener("click", next);
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" || $("screen-game").hidden) return;
      e.preventDefault();
      if (state.phase === "question") confirmGuess(); else next();
    });
    $("btn-reset").addEventListener("click", () => {
      if (!confirm("최고 점수와 '내 머릿속 지구'에 쓰이는 모든 기록을 지울까요?\n지운 기록은 되돌릴 수 없어요.")) return;
      try { localStorage.removeItem("mwm.best"); localStorage.removeItem("mwm.history"); } catch {}
      mind.invalidate();
      renderStart();
      toast("기록을 모두 지웠어요");
    });
    $("btn-home").addEventListener("click", renderStart);
    $("r-home").addEventListener("click", renderStart);
    $("r-save").addEventListener("click", saveImage);
    $("r-brag").addEventListener("click", brag);
    $("r-again").addEventListener("click", () => startGame(state.level));
    $("btn-compare").addEventListener("click", () => {
      setCompare($("btn-compare").getAttribute("aria-pressed") !== "true");
      fitResult(500);
    });
    $("r-zoom-in").addEventListener("click", () => rmap.zoomBy(2));
    $("r-zoom-out").addEventListener("click", () => rmap.zoomBy(0.5));
    $("zoom-in").addEventListener("click", () => globe.zoomBy(2));
    $("zoom-out").addEventListener("click", () => globe.zoomBy(0.5));

    $("tab-flat").addEventListener("click", () => setTab("flat"));
    $("tab-mind").addEventListener("click", () => setTab("mind"));
    $("btn-mind-toggle").addEventListener("click", () => mind.toggle());
    $("btn-auto").addEventListener("click", () => {
      const on = !mindGlobe.autoRotate;
      mindGlobe.autoRotate = on;
      mindGlobe.autoPausedUntil = 0;
      $("btn-auto").setAttribute("aria-pressed", String(on));
      $("btn-auto").textContent = on ? "자동 회전 켬" : "자동 회전 끔";
    });
  }

  init();
})();
