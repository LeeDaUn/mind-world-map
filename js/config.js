// 게임 설정값 — 직접 해보고 조정하는 숫자는 여기에 모아 둠
window.CONFIG = {
  QUESTIONS_PER_GAME: 10,
  SCORE_MAX_PER_QUESTION: 100,
  // 점수 = 100 × (1 − 거리 / SCORE_ZERO_KM), 최저 0점. 임시값.
  SCORE_ZERO_KM: 3000,
  // 단계별 0점 거리. 어려움은 덜 알려진 나라(인구 41~100위)라 조금 너그럽게
  SCORE_ZERO_KM_BY_LEVEL: { easy: 3000, normal: 3000, hard: 4000 },

  // 지도
  ROTATE: [-150, 0],          // 태평양 중심
  MIN_ZOOM: 1,
  MAX_ZOOM: 24,
  MAX_FIT_ZOOM: 18,           // 정답 화면에서 자동으로 확대하는 한도
  // 이만큼(px) 이상 움직이면 탭이 아니라 이동으로 봄
  TAP_SLOP_TOUCH: 10,
  TAP_SLOP_MOUSE: 5,
  TAP_MAX_MS: 600,

  // 기준점: 서울
  HOME: { name: "한국", lonlat: [126.98, 37.57] },

  LEVEL_NAMES: { easy: "쉬움", normal: "보통", hard: "어려움" },

  // 나라 경계선 표시 (false로 바꾸면 처음 기획처럼 국경 없는 지도)
  SHOW_BORDERS: true,

  // 지구본
  GLOBE_START: [127, 28],      // 문제마다 처음 보이는 곳 (한국 근처)
  GLOBE_MAX_ZOOM: 14,
  GLOBE_AUTO_SPEED: 8,         // 자동 회전 (도/초)

  // 내 머릿속 지구
  MIND_LAMBDA: 10,             // 과장 배율 (고정). 일부러 세게 비틀어 캐리커처처럼 보이게
  MIND_MIN_SIGMA_DEG: 25,      // 끌려가는 범위의 최소 반경 (클수록 주변 땅이 넓게 같이 끌림)
  MIND_MAX_SIGMA_DEG: 60,      // 끌려가는 범위의 최대 반경 (너무 크면 지구 전체가 그냥 돌기만 함)
  MIND_SIGMA_RATIO: 1.25,      // 범위 = 이동 거리 × 이 값 (클수록 넓고 완만하게 끌림. 한 나라만으로는 접히지 않음)
  MIND_MIN_DET: 0.1,           // 넓이가 이 비율 아래로 찌그러지면(뒤집힘 직전) 그 주변 나라의 과장을 줄임
  MIND_MAX_SHIFT_DEG: 70,      // 한 나라가 끌려갈 수 있는 최대 거리(도). 지구 반대편을 찍어도 찢어지지 않게 (70 < 60×1.65)
  MIND_HISTORY_PER_COUNTRY: 20,

  // 그림 색 (CSS 변수와 같은 값)
  THEME: {
    oceanLight: "#a9e4ff",
    ocean: "#5cbcf2",
    oceanDeep: "#3a98d6",
    land: "#b6e388",
    landEdge: "#3f7d3a",
    border: "rgba(63,125,58,0.7)",
    ink: "#2b2d42",
    accent: "#ff5a5f",
    hit: "#21a35b",
    pin: "#ff5a5f",
    line: "#2b2d42",
    grid: "rgba(255,255,255,0.28)",
  },
};
