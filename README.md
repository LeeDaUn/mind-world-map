# 내 머릿속 세계지도

국경선 없는 세계지도에 나라 위치를 찍고, 실제와의 차이를 보는 모바일 웹 게임. 서버·로그인 없는 정적 사이트.

## 실행 (PC)

```powershell
python -m http.server 8768 --directory C:\Users\User\Desktop\ProjectDaun\11_MindWorldMap
```

브라우저에서 http://localhost:8768 을 엽니다. (`index.html`을 더블클릭하면 지도 파일을 못 읽어서 안 됩니다.)

## 휴대폰에서 보기 (같은 와이파이)

1. 위 명령으로 서버를 켭니다.
2. PC의 IP 주소를 확인합니다: `ipconfig` → IPv4 주소 (예: 192.168.0.12)
3. 휴대폰 브라우저에서 `http://192.168.0.12:8768` 을 엽니다.
   - 안 열리면 Windows 방화벽에서 Python 허용을 눌러야 합니다.

## 결과 이미지 저장

결과 화면의 "이미지 저장"은 1080×1350 PNG(지도, 점수, 나라별 오차)를 만듭니다.
- 휴대폰: 공유 창이 뜹니다 → "이미지 저장"(아이폰) / "사진에 저장" 등을 고르세요.
- PC: 파일로 바로 내려받습니다.
- "실제 위치 보기"를 켠 상태로 저장하면 실제 나라와 선도 함께 들어갑니다.

## 폴더

| 위치 | 내용 |
| --- | --- |
| `index.html`, `css/`, `js/` | 게임 |
| `js/config.js` | 조정할 숫자 (3,000km 기준, 확대 한도 등) |
| `data/land.json` | 육지 (Natural Earth 50m, world-atlas) |
| `data/countries/` | `index.json`(나라 목록·인구 순위·국기 위치) + 나라별 본토 영역(`xx.json`, 게임에 나온 나라만 받음). 쉬움=인구 1~15위, 보통=16~40위, 어려움=41~100위에서 매번 10개 무작위 |
| `flags/` | 국기 SVG (flag-icons) |
| `vendor/` | d3-geo, d3-array, topojson-client |
| `tools/` | 데이터 만드는 스크립트 (배포에는 불필요) |

나라 목록이나 본토 범위를 바꾸려면 `tools/build-data.mjs`를 고친 뒤:

```powershell
cd C:\Users\User\Desktop\ProjectDaun\11_MindWorldMap\tools; npm install; node build-data.mjs
```

## 거리 계산 테스트

```powershell
cd C:\Users\User\Desktop\ProjectDaun\11_MindWorldMap\tools; npm install; node test-distance.mjs
```

알려진 두 지점 거리(서울–도쿄 등), 나라 안쪽 0km, 날짜변경선(러시아·미국), 해외 영토 제외, 점수 공식을 확인합니다.

## 배포 (Vercel)

GitHub 비공개 레포와 Vercel 프로젝트를 연결해 두었습니다. `main`에 push하면 자동으로 다시 배포됩니다.
- 빌드 없음 (Framework: Other, Build Command 없음, Output Directory: 루트)
- `tools/`와 이 README는 `.vercelignore`로 배포에서 빠집니다.

## 홈 화면 추가 · 오프라인
- `manifest.webmanifest` + `icons/`(원본: `tools/icon.html`)로 폰 홈 화면에 앱처럼 추가할 수 있다.
- `sw.js`가 화면 파일은 인터넷 먼저(배포하면 바로 새 버전), 지도·국기는 저장본 먼저로 처리한다.
- 한 판을 끝내면 나머지 나라 지도·국기를 조용히 받아 두어, 그다음부터는 인터넷 없이도 아무 나라나 나온다.
- **지도 데이터(`data/`, `flags/`)를 다시 만들면 `sw.js`의 `DATA_VERSION`을 올려야** 폰에 새 데이터가 들어간다.
