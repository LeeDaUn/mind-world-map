// 결과를 이미지(1080×1350 PNG)로 그리고 저장/공유
(function () {
  const W = 1080, H = 1350;
  const FONT = '-apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Pretendard", "Malgun Gothic", "Noto Sans KR", sans-serif';
  const COLOR = {
    bg: "#fff4dc", panel: "#dff3ff", ocean: "#7fcdf5", land: "#b6e388", coast: "#3f7d3a",
    grid: "rgba(255,255,255,0.35)", ink: "#2b2d42", soft: "#6b6f86", primary: "#2b2d42",
    accent: "#ff5a5f", hit: "#21a35b", card: "#ffffff", line: "#2b2d42", yellow: "#ffd166",
  };
  const TITLE = '"Jua", ' + FONT;
  const tfont = (size) => `${size}px ${TITLE}`;

  const imgCache = {};
  function loadImg(src) {
    if (!imgCache[src]) {
      imgCache[src] = new Promise((res) => {
        const i = new Image();
        i.onload = () => res(i);
        i.onerror = () => res(null);
        i.src = src;
      });
    }
    return imgCache[src];
  }

  const fmtKm = (km) => Math.round(km).toLocaleString("ko-KR") + "km";
  const font = (weight, size) => `${weight} ${size}px ${FONT}`;

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function haloText(ctx, text, x, y, fill, halo, width) {
    ctx.lineJoin = "round";
    ctx.lineWidth = width;
    ctx.strokeStyle = halo;
    ctx.strokeText(text, x, y);
    ctx.fillStyle = fill;
    ctx.fillText(text, x, y);
  }

  // r: { answers, land, levelName, total, maxTotal, avgKm, worst, compare }
  async function render(r) {
    const cfg = window.CONFIG;
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    const flags = await Promise.all(r.answers.map((a) => loadImg(`flags/${a.country.id}.svg`)));

    ctx.fillStyle = COLOR.bg;
    ctx.fillRect(0, 0, W, H);

    // ---- 제목 ----
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "left";
    ctx.font = tfont(74);
    ctx.fillStyle = COLOR.yellow;
    ctx.fillText("내 머릿속 세계지도", 60, 122);
    ctx.fillStyle = COLOR.ink;
    ctx.fillText("내 머릿속 세계지도", 56, 118);
    const d = new Date();
    const date = `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
    ctx.fillStyle = COLOR.soft;
    ctx.font = font(600, 30);
    ctx.fillText(`${r.levelName} · ${date}`, 58, 166);

    // ---- 지도 ----
    const px = 40, py = 196, pw = 1000, ph = 620;
    const sphere = { type: "Sphere" };
    const proj = d3.geoNaturalEarth1().rotate(cfg.ROTATE).fitWidth(1000, sphere);
    const basePath = d3.geoPath(proj);
    const H0 = basePath.bounds(sphere)[1][1];

    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const add = (x, y) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
    for (const a of r.answers) { const p = proj(a.guess); add(p[0], p[1]); }
    if (r.compare) for (const a of r.answers) { const b = basePath.bounds(a.country.geometry); add(b[0][0], b[0][1]); add(b[1][0], b[1][1]); }
    const sContain = Math.min(pw / 1000, ph / H0);
    const pad = 70;
    const fitK = Math.min((pw - pad * 2) / (x1 - x0 || 1), (ph - pad * 2) / (y1 - y0 || 1));
    const K = Math.max(sContain, Math.min(sContain * 4, fitK));
    let tx = pw / 2 - ((x0 + x1) / 2) * K;
    let ty = ph / 2 - ((y0 + y1) / 2) * K + 22; // 국기가 위로 솟으므로 조금 아래로
    const cw = 1000 * K, ch = H0 * K;
    tx = cw <= pw ? (pw - cw) / 2 : Math.min(0, Math.max(pw - cw, tx));
    ty = ch <= ph ? (ph - ch) / 2 : Math.min(0, Math.max(ph - ch, ty));
    const toS = (ll) => { const p = proj(ll); return [px + tx + p[0] * K, py + ty + p[1] * K]; };

    // 통통한 카드 그림자
    roundRect(ctx, px, py + 6, pw, ph, 28);
    ctx.fillStyle = COLOR.line; ctx.fill();
    ctx.save();
    roundRect(ctx, px, py, pw, ph, 28);
    ctx.fillStyle = COLOR.panel;
    ctx.fill();
    ctx.clip();

    ctx.save();
    ctx.translate(px + tx, py + ty);
    ctx.scale(K, K);
    const path = d3.geoPath(proj, ctx);
    ctx.beginPath(); path(sphere); ctx.fillStyle = COLOR.ocean; ctx.fill();
    ctx.beginPath(); path(d3.geoGraticule10()); ctx.strokeStyle = COLOR.grid; ctx.lineWidth = 1 / K; ctx.stroke();
    ctx.beginPath(); path(r.land); ctx.fillStyle = COLOR.land; ctx.fill();
    ctx.strokeStyle = COLOR.coast; ctx.lineWidth = 1.2 / K; ctx.lineJoin = "round"; ctx.stroke();
    if (r.borders) {
      ctx.beginPath(); path(r.borders);
      ctx.strokeStyle = "rgba(63,125,58,0.7)"; ctx.lineWidth = 1 / K; ctx.stroke();
    }
    if (r.compare) {
      ctx.beginPath();
      for (const a of r.answers) path(a.country.geometry);
      ctx.fillStyle = "rgba(226,70,59,0.3)"; ctx.fill();
      ctx.strokeStyle = COLOR.accent; ctx.lineWidth = 1.5 / K; ctx.stroke();
      ctx.beginPath();
      for (const a of r.answers) if (a.km > 0) path({ type: "LineString", coordinates: [a.guess, a.nearest] });
      ctx.setLineDash([9 / K, 8 / K]);
      ctx.lineCap = "round";
      ctx.strokeStyle = COLOR.primary; ctx.lineWidth = 3 / K; ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();

    // 한국 기준점
    let homeBox = null;
    {
      const [x, y] = toS(cfg.HOME.lonlat);
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const rad = i % 2 ? 5 : 12, a = (Math.PI / 5) * i - Math.PI / 2;
        ctx[i ? "lineTo" : "moveTo"](x + rad * Math.cos(a), y + rad * Math.sin(a));
      }
      ctx.closePath();
      ctx.lineWidth = 3; ctx.strokeStyle = "#fff"; ctx.stroke();
      ctx.fillStyle = COLOR.accent; ctx.fill();
      ctx.font = font(700, 20);
      ctx.textAlign = "left";
      haloText(ctx, cfg.HOME.name, x + 15, y + 7, COLOR.accent, "#fff", 5);
      homeBox = { x0: x - 13, y0: y - 13, x1: x + 17 + ctx.measureText(cfg.HOME.name).width, y1: y + 12 };
    }

    // 내가 꽂은 국기
    const spots = r.answers.map((a) => toS(a.guess));
    r.answers.forEach((a, i) => {
      const [x, y] = spots[i];
      ctx.strokeStyle = "#3b4652"; ctx.lineWidth = 3; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 54); ctx.stroke();
      ctx.fillStyle = "#fff";
      ctx.fillRect(x - 1, y - 55, 46, 35);
      ctx.strokeStyle = "rgba(0,0,0,0.25)"; ctx.lineWidth = 1.5;
      ctx.strokeRect(x - 1, y - 55, 46, 35);
      if (flags[i]) ctx.drawImage(flags[i], x, y - 54, 44, 33);
      ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2);
      ctx.fillStyle = "#3b4652"; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = "#fff"; ctx.stroke();
    });

    // 나라 이름: 다른 국기·이름과 겹치지 않는 자리(아래 → 오른쪽 → 왼쪽)에, 자리가 없으면 생략
    // (모든 이름은 아래 목록에 있음)
    ctx.font = font(700, 20);
    const flagBoxes = spots.map(([x, y]) => ({ x0: x - 2, y0: y - 56, x1: x + 46, y1: y + 6 }));
    const placed = homeBox ? [homeBox] : [];
    const hit = (b, list) => list.some((o) => b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0);
    r.answers.forEach((a, i) => {
      const [x, y] = spots[i];
      const tw = ctx.measureText(a.country.ko).width;
      const tries = [
        { x: x - tw / 2, y: y + 26 },       // 아래
        { x: x + 50, y: y - 30 },           // 국기 오른쪽
        { x: x - tw - 10, y: y - 30 },      // 왼쪽
      ];
      const others = flagBoxes.filter((_, j) => j !== i);
      for (const t of tries) {
        const box = { x0: t.x - 3, y0: t.y - 19, x1: t.x + tw + 3, y1: t.y + 5 };
        if (box.x0 < px || box.x1 > px + pw || box.y0 < py || box.y1 > py + ph) continue;
        if (hit(box, others) || hit(box, placed)) continue;
        placed.push(box);
        ctx.textAlign = "left";
        haloText(ctx, a.country.ko, t.x, t.y, COLOR.ink, "#fff", 6);
        break;
      }
    });
    ctx.restore();
    roundRect(ctx, px, py, pw, ph, 28);
    ctx.strokeStyle = COLOR.line; ctx.lineWidth = 5; ctx.stroke();

    // ---- 기록 ----
    const sy = 850;
    roundRect(ctx, 40, sy + 5, 1000, 136, 24);
    ctx.fillStyle = COLOR.line; ctx.fill();
    roundRect(ctx, 40, sy, 1000, 136, 24);
    ctx.fillStyle = COLOR.card; ctx.fill();
    ctx.strokeStyle = COLOR.line; ctx.lineWidth = 4; ctx.stroke();
    const col = (cx, label) => {
      ctx.textAlign = "center"; ctx.fillStyle = COLOR.soft; ctx.font = font(600, 24);
      ctx.fillText(label, cx, sy + 44);
    };
    const value = (cx, big, small) => {
      ctx.font = font(800, 50);
      const bw = ctx.measureText(big).width;
      ctx.font = font(600, 24);
      const sw = ctx.measureText(small).width;
      const left = cx - (bw + sw + 4) / 2;
      ctx.textAlign = "left";
      ctx.fillStyle = COLOR.ink; ctx.font = tfont(54); ctx.fillText(big, left, sy + 108);
      ctx.fillStyle = COLOR.soft; ctx.font = font(600, 24); ctx.fillText(small, left + bw + 4, sy + 108);
    };
    col(190, "총점"); value(190, String(r.total), "/" + r.maxTotal);
    col(520, "평균 오차"); value(520, Math.round(r.avgKm).toLocaleString("ko-KR"), "km");
    col(860, "가장 빗나간 나라");
    if (r.worst) {
      const wi = r.answers.indexOf(r.worst);
      ctx.font = font(800, 34);
      const nw = ctx.measureText(r.worst.country.ko).width;
      const left = 860 - (48 + 12 + nw) / 2;
      if (flags[wi]) ctx.drawImage(flags[wi], left, sy + 66, 48, 36);
      ctx.textAlign = "left"; ctx.fillStyle = COLOR.ink;
      ctx.fillText(r.worst.country.ko, left + 60, sy + 96);
      ctx.font = font(600, 22); ctx.fillStyle = COLOR.soft; ctx.textAlign = "center";
      ctx.fillText(fmtKm(r.worst.km), 860, sy + 126);
    } else {
      ctx.textAlign = "center"; ctx.fillStyle = COLOR.hit; ctx.font = font(800, 36);
      ctx.fillText("모두 정답!", 860, sy + 104);
    }

    // ---- 나라별 오차 (2열 × 5줄) ----
    const ly = 1012, rowH = 52;
    r.answers.forEach((a, i) => {
      const cx = i < 5 ? 56 : 576, y = ly + (i % 5) * rowH;
      if (flags[i]) {
        ctx.drawImage(flags[i], cx, y + 6, 40, 30);
        ctx.strokeStyle = "rgba(0,0,0,0.15)"; ctx.lineWidth = 1; ctx.strokeRect(cx, y + 6, 40, 30);
      }
      ctx.textAlign = "left"; ctx.fillStyle = COLOR.ink; ctx.font = font(700, 28);
      ctx.fillText(a.country.ko, cx + 56, y + 32);
      ctx.textAlign = "right";
      if (a.km > 0) { ctx.fillStyle = COLOR.soft; ctx.font = font(600, 26); ctx.fillText(fmtKm(a.km), cx + 448, y + 32); }
      else { ctx.fillStyle = COLOR.hit; ctx.font = font(800, 26); ctx.fillText("정답", cx + 448, y + 32); }
    });
    ctx.strokeStyle = COLOR.line; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(540, ly + 4); ctx.lineTo(540, ly + rowH * 5 - 8); ctx.stroke();

    ctx.textAlign = "center"; ctx.fillStyle = COLOR.soft; ctx.font = font(600, 24);
    ctx.fillText("나라 위치를 찍어 보고, 친구의 머릿속 지도와 비교해 보세요", W / 2, H - 40);

    return canvas;
  }

  function toBlob(canvas) {
    return new Promise((res) => canvas.toBlob(res, "image/png"));
  }

  // 휴대폰: 공유 시트(사진에 저장 가능) / PC: 파일 다운로드
  async function save(blob, filename) {
    const file = new File([blob], filename, { type: "image/png" });
    const touch = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
    if (touch && navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: "내 머릿속 세계지도" });
        return "shared";
      } catch (e) {
        if (e && e.name === "AbortError") return "cancelled";
      }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    return "downloaded";
  }

  window.ResultImage = { render, toBlob, save };
})();
