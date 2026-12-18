# AudioFeather 🎧

**브라우저 안에서만 끝내는 무료 오디오 도구 8종** — 서버비 0원, 100% 클라이언트 처리.
자매 사이트 [ImgFeather (imgfeather.com)](https://imgfeather.com/)와 같은 방식으로, 파일을 서버로 전송하지 않고 기기 안에서 디코딩·편집·인코딩합니다.

- 라이브(예정): https://doowoki1.github.io/audio-feather/
- 문의 · 광고 · 제휴: k.doowon@gmail.com

## 도구 8종

| # | 도구 | 경로 | 핵심 기능 |
|---|------|------|-----------|
| ① | MP3 자르기 | `mp3-cutter.html` | 캔버스 웨이브폼 · 드래그/입력 구간 선택 · 페이드 인/아웃 · WAV/MP3 저장 |
| ② | 동영상 → MP3 | `video-to-mp3.html` | MP4/WebM/MOV/MKV에서 오디오 트랙 추출 → WAV/MP3 |
| ③ | 오디오 합치기 | `audio-joiner.html` | 여러 파일 순서 변경(↑↓)·제거 · 트랙 사이 무음 · WAV/MP3 |
| ④ | 오디오 포맷 변환 | `audio-converter.html` | MP3·WAV·OGG·M4A(AAC·FLAC 지원 시) → WAV 또는 MP3 |
| ⑤ | 오디오 압축 | `compress-audio.html` | 비트레이트 · 모노 · 샘플레이트로 용량 축소, 원본 대비 비교 |
| ⑥ | 음량 키우기·노멀라이즈 | `volume-booster.html` | 0~24 dB Gain · 노멀라이즈(-1 dBFS) · 부드러운 클리핑 방지 리미터 |
| ⑦ | 속도·피치 조절 | `speed-changer.html` | 0.5×~2.0× 배속 · 피치 유지(WSOLA) 또는 함께 변경 |
| ⑧ | 웹 음성 녹음기 | `voice-recorder.html` | MediaRecorder 마이크 녹음 · 레벨 미터 · 녹음 후 자르기·저장 |

## 처리 방식 (프라이버시)

- 디코딩: `AudioContext.decodeAudioData` (브라우저 내장 디코더, 컨텍스트 샘플레이트로 리샘플)
- 편집: Web Audio API · `OfflineAudioContext` 리샘플 · `Float32Array` 구간 처리
- WAV: 자체 16비트 PCM 인코더 (`assets/engine.js`)
- MP3: 오픈소스 **lamejs**를 `assets/vendor/lame.min.js`로 로컬 동봉 (LGPL-3.0, `assets/vendor/lamejs-LICENSE.txt`) → 외부 CDN·네트워크 불필요
- 네트워크 요청 0건: 페이지 로드 후 파일·데이터가 사이트 밖으로 나가는 코드가 없습니다. 외부 분석·광고 스크립트도 넣지 않았습니다.

## 구조

```
/                     한국어 페이지 (index, 도구 8종, privacy, terms, contact, 404)
/en/                  영어 페이지 (동일 구성)
/ja/                  일본어 페이지 (동일 구성)
assets/
  style.css           공통 스타일 (딥 인디고·바이올렛 + 코랄)
  site.js             헤더 드롭다운 · 이메일 복사
  engine.js           오디오 엔진 (디코딩·리샘플·WAV/MP3 인코딩·게인·WSOLA·드롭 UI)
  trim.js             웨이브폼 구간 선택 UI (자르기·녹음기 공용)
  cutter.js video-to-mp3.js joiner.js converter.js
  compress.js booster.js speed.js recorder.js
  i18n.js             도구 UI 다국어 사전 (ko/en/ja, 빌드 생성물)
  vendor/lame.min.js  lamejs MP3 인코더 (로컬 번들)
  og.png
favicon.svg · favicon-32.png · apple-touch-icon.png · icon-192.png · icon-512.png
manifest.webmanifest · robots.txt · sitemap.xml · .nojekyll
```

- `sitemap.xml`: 12개 페이지 × 3개 언어 = 36 URL (`xhtml:link` hreflang 포함)
- `robots.txt`: Googlebot · Yeti(네이버) 포함 전체 허용 + sitemap
- 모든 도구 페이지: `FAQPage` + `SoftwareApplication` + `BreadcrumbList` JSON-LD, OpenGraph/Twitter, `canonical` · `hreflang`(ko/en/ja/x-default)
- 다국어 페이지와 `assets/i18n.js`는 빌드 스크립트로 생성하며, 스크립트 자체는 배포 저장소 밖에서 관리합니다.

## 보안

- 모든 HTML에 CSP 메타 적용:
  `default-src 'none'; script-src 'self' 'sha256-…'(JSON-LD 해시); style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob: data:; connect-src 'self' blob: data:; font-src 'self'; worker-src 'self' blob:; manifest-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'`
- `'unsafe-eval'` 미사용, 인라인 이벤트 핸들러 없음, 사용자 파일 이름·목록은 `textContent`/DOM API로만 표시 (`innerHTML` 미사용)

## 로컬 미리보기

```bash
python3 -m http.server 8000
# http://localhost:8000/
```

## 배포 (GitHub Pages)

1. 저장소 **Settings → Pages → Build and deployment**
2. Source: **Deploy from a branch**, Branch: **main** / **/(root)** 선택 → Save
3. `.nojekyll`이 포함되어 있으므로 정적 파일이 그대로 게시됩니다.
4. `canonical`·`hreflang`·`sitemap.xml`의 기본 주소는 `https://doowoki1.github.io/audio-feather/` 기준입니다.
   나중에 `audiofeather.com` 같은 사용자 도메인을 연결하면 `CNAME` 추가와 함께 `canonical`·`hreflang`·`sitemap.xml`·`robots.txt`의 주소를 그 도메인으로 바꿔 다시 배포하세요.

## 라이선스

- 사이트 코드·디자인: © 2026 AudioFeather
- MP3 인코더: [lamejs](https://github.com/zhuker/lamejs) (LGPL-3.0) — `assets/vendor/lamejs-LICENSE.txt`
