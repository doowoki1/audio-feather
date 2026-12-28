# MP3Feather 🎧

**브라우저 안에서만 끝내는 무료 오디오 도구 18종** — 서버비 0원, 100% 클라이언트 처리.
도구끼리 파일을 다시 올리지 않고 이어서 작업하는 **도구 간 바로 보내기(Zero Re-upload)** 파이프라인, 검색 수요가 높은 포맷 조합을 위한 **포맷별 전용 랜딩 페이지 12종**, 기능 키워드 랜딩 3종, **오디오 가이드 3편 + 가이드 허브**(한·영·일)를 제공합니다. (v1.4)
자매 사이트 [ImgFeather (imgfeather.com)](https://imgfeather.com/)와 같은 방식으로, 파일을 서버로 전송하지 않고 기기 안에서 디코딩·편집·인코딩합니다.

- 라이브: https://doowoki1.github.io/audio-feather/
- 문의 · 광고 · 제휴: k.doowon@gmail.com (사이트 내에서는 푸터의 작은 문의 링크와 `contact.html`에서만 안내)

## 도구 18종

| # | 도구 | 경로 | 핵심 기능 |
|---|------|------|-----------|
| ① | MP3 자르기 | `mp3-cutter.html` | 캔버스 웨이브폼 · 드래그/입력 구간 선택 · 남기기(Keep) / 도려내기(Cut Out) · 확대(1×~8×) · 선택 구간만 미리 듣기 · 페이드 인/아웃 · **되돌리기(Ctrl+Z/버튼)** · **Space/←/→ 단축키** · WAV/MP3 |
| ② | 동영상 → MP3 | `video-to-mp3.html` | MP4/WebM/MOV/MKV에서 오디오 트랙 추출 → WAV/MP3 |
| ③ | 오디오 합치기 | `audio-joiner.html` | 여러 파일 순서 변경(↑↓)·제거 · 트랙 사이 무음 · **크로스페이드(0~5초, 이퀄파워)** · MP3 선택 시 강조된 비트레이트 설정 · WAV/MP3 |
| ④ | 오디오 포맷 변환 | `audio-converter.html` | MP3·WAV·OGG·M4A(AAC·FLAC 지원 시) → WAV 또는 MP3 · **여러 파일 일괄 변환 + ZIP 다운로드** · 파일별 다운로드 |
| ⑤ | 오디오 압축 | `compress-audio.html` | 비트레이트 · 모노 · 샘플레이트로 용량 축소, 원본 대비 비교 · **일괄 압축 + ZIP 다운로드** |
| ⑥ | 음량 키우기·노멀라이즈 | `volume-booster.html` | 0~24 dB Gain · 노멀라이즈(-1 dBFS) · 부드러운 클리핑 방지 리미터 |
| ⑦ | 속도·피치 조절 | `speed-changer.html` | 0.5×~2.0× 배속 · 피치 유지(WSOLA) 또는 함께 변경 |
| ⑧ | 웹 음성 녹음기 | `voice-recorder.html` | MediaRecorder 마이크 녹음 · 레벨 미터 · 녹음 후 자르기·저장 |
| ⑨ | 벨소리 만들기 | `ringtone-maker.html` | iPhone 30초 / Android 40초 프리셋 · 자동 0.5초 페이드 · 노멀라이즈 · **되돌리기·Space/←/→ 단축키** · MP3/M4A(브라우저 지원 시)/WAV |
| ⑩ | 무음 구간 제거 | `remove-silence.html` | RMS 임계값(-45~-20 dB) · 최소 무음 길이(0.3~2.0s) · 앞뒤 여백(50ms) · 10ms 크로스페이드 · 제거 시간/비율 표시 |
| ⑪ | 오디오 이펙트 | `audio-effects.html` | Slowed + Reverb · Nightcore · Bass Boost · 보컬 줄이기(스테레오 L-R) · 8D 오디오 패닝 |
| ⑫ | 오디오 거꾸로 재생 | `reverse-audio.html` | 버퍼 샘플 역순 뒤집기 · 미리 듣기 · WAV/MP3 저장 |
| ⑬ | MP3 태그 편집 | `tag-editor.html` | 순수 JS ID3v2.2/2.3/2.4 읽기 · ID3v2.3 쓰기(UTF-16) · 제목·아티스트·앨범·연도·트랙·장르·앨범 커버(APIC) · **재인코딩 없이 오디오 바이트 그대로 복사** |
| ⑭ | 10밴드 이퀄라이저 | `equalizer.html` | 31Hz~16kHz BiquadFilter 10밴드(-12~+12 dB) · 프리셋 6종(기본·보컬/팟캐스트 선명·저음 강화·팝·록·어쿠스틱) · 실시간 미리 듣기 · WAV/MP3 저장 |
| ⑮ | 배경 노이즈 제거 | `noise-remover.html` | 스펙트럴 게이트(1024-point STFT, 무음 구간 자동 잡음 프로파일) · 노이즈 감쇠 6~30 dB · 민감도 · 하이패스/로우패스 · 음성 선명도 부스트(2.6 kHz) · 원본/처리 후/전후 비교 재생 · WAV/MP3 |
| ⑯ | 음성 변조 · 보이스 체인저 | `voice-changer.html` | 8 프리셋(딥 보이스·하이 보이스·헬륨·로봇·동굴·라디오·에코·확성기) · 피치 -12~+12 반음(리샘플+WSOLA로 길이 유지) · 속도 0.5×~2× · 포먼트(낮게/보통/높게) · 앞 8초 미리 듣기 · WAV/MP3 |
| ⑰ | 오디오 분할 | `audio-splitter.html` | N등분(2~99) 또는 N초마다 분할 · 구간별 미리 듣기/개별 다운로드 · 순수 JS ZIP 일괄 다운로드 · WAV/MP3 |
| ⑱ | 마이크 테스트 | `mic-test.html` | 입력 레벨·피크(dB) 실시간 미터 · 장치·샘플레이트·채널 표시 · 에코 제거/노이즈 억제 토글 · 짧은 녹음 후 재생 |

### 포맷별 전용 랜딩 페이지 12종 (한·영·일 = 30페이지)
`mp4-to-mp3.html` · `m4a-to-mp3.html` · `wav-to-mp3.html` · `mp3-to-wav.html` · `mov-to-mp3.html` · `flac-to-mp3.html` · `ogg-to-mp3.html` · `aac-to-mp3.html` · `opus-to-mp3.html` · `mp3-to-m4a.html` · `webm-to-mp3.html` · `mkv-to-mp3.html`
- 각 페이지는 고유한 제목·설명·사용법·품질 팁·FAQ 5문항(`FAQPage` JSON-LD)을 담고, 내장 변환 엔진이 해당 입력/출력 포맷을 기본값으로 잡아 페이지에서 바로 변환까지 끝납니다(여러 파일은 ZIP). 오디오 포맷 변환은 이제 M4A(AAC, 브라우저 MediaRecorder 지원 시) 출력도 선택할 수 있습니다.
- 홈의 `포맷별 변환 바로가기`와 `인기 작업 모음`에서 연결되며, 각 랜딩 페이지는 다른 랜딩 페이지로 서로 연결됩니다.

### 기능 키워드 랜딩 3종 (한·영·일 = 9페이지)
`audio-trimmer.html`(MP3 자르기 엔진) · `fade-out-audio.html`(페이드 아웃 기본 2초) · `background-noise-remover.html`(배경 노이즈 제거 엔진)

### 오디오 가이드 (한·영·일 = 12페이지, v1.4)
`guides.html` 허브 + `guide-audio-formats.html`(포맷 비교표) · `guide-reduce-background-noise.html`(녹음 팁·스펙트럴 게이트 설정) · `guide-split-large-audio.html`(대용량 MP3 자르기·분할). 일본어 페이지는 추가 해설 섹션과 FAQ·팁으로 본문을 보강했습니다.

### 대용량 파일 안내 (v1.4)
- 1시간 이상 파일을 디코딩하면 `#af-file-notice` 안내와 함께 `audio-splitter.html` 링크가 표시됩니다. 큰 파일(20 MB 이상)의 디코딩 실패·처리 중 메모리 오류에서도 같은 안내를 띄웁니다.

### 도구 간 바로 보내기 (v1.1.0~)
- 모든 도구의 결과 패널 아래 **"다음 작업으로 바로 보내기"** 칩이 표시됩니다(현재 도구 제외 16개).
- 결과 오디오를 브라우저 로컬 **IndexedDB(`af_handoff`)** 에 임시 보관(최대 1시간, 사용 즉시 삭제)하고 다음 도구 페이지로 `?h=<id>`로 넘겨 자동으로 엽니다. IndexedDB를 쓸 수 없는 환경에서는 `sessionStorage`로 대체합니다. 파일은 어떤 서버로도 전송되지 않습니다.

### 되돌리기 · 단축키 (v1.2.0, `mp3-cutter` · `ringtone-maker`)
- `Ctrl+Z`(macOS `⌘Z`) 또는 **되돌리기** 버튼으로 구간 선택 변경·드래그·프리셋 적용을 되돌립니다.
- `Space` 재생/정지 · `←`/`→` 선택 구간 0.1초 미세 이동(`Shift` 1초) · 선택이 전체 구간이면 가장자리를 좁힙니다. 편집기 아래 단축키 안내를 표시합니다.

### 일괄 변환 + ZIP (v1.2.0, `audio-converter` · `compress-audio`)
- 파일 선택·드래그 모두 여러 파일을 한 번에 받습니다(1개면 기존처럼 바로 다운로드).
- 여러 개면 같은 설정으로 순서대로 변환하고, 순수 JS **ZIP 작성기**(`AF.zipBlob`, STORE + CRC32, UTF-8 파일 이름, 외부 라이브러리·CDN 없음)로 묶어 `mp3feather-audio.zip` / `mp3feather-compressed.zip`을 저장합니다. 목록의 각 행에서 개별 파일만 받거나 목록에서 뺄 수도 있습니다.

## 처리 방식 (프라이버시)

- 디코딩: `AudioContext.decodeAudioData` (브라우저 내장 디코더)
- 편집: Web Audio API · `OfflineAudioContext` 리샘플 · `BiquadFilter` 10단 EQ · `Float32Array` 구간 처리
- WAV: 자체 16비트 PCM 인코더 (`assets/engine.js`)
- MP3: 오픈소스 **lamejs**를 `assets/vendor/lame.min.js`로 로컬 동봉 (LGPL-3.0, `assets/vendor/lamejs-LICENSE.txt`) → 외부 CDN·네트워크 불필요
- ZIP: 자체 STORE 방식 ZIP 작성기(CRC32) — 외부 라이브러리 없음
- ID3 태그: 자체 ID3v2 파서/라이터 — 음악 데이터(MPEG 프레임)는 1바이트도 바꾸지 않고 태그 영역만 교체
- 네트워크 요청 0건: 페이지 로드 후 파일·데이터가 사이트 밖으로 나가는 코드가 없습니다. 외부 분석·광고 스크립트도 넣지 않았습니다.

## 구조

```
/                     한국어 페이지 (index, 도구 17종, 랜딩 13종, 가이드 허브+가이드 3편, privacy, terms, contact, 404)
/en/                  영어 페이지 (동일 구성)
/ja/                  일본어 페이지 (동일 구성)
assets/
  style.css           공통 스타일 (딥 인디고·바이올렛 + 코랄)
  site.js             헤더 드롭다운 · 이메일 복사
  engine.js           오디오 엔진 (디코딩·리샘플·WAV/MP3 인코딩·게인·WSOLA·이펙트·ZIP 작성기·드롭 UI·핸드오프)
  trim.js             웨이브폼 구간 선택 UI + Undo 기록 (자르기·녹음기·벨소리 공용)
  cutter.js video-to-mp3.js joiner.js converter.js
  compress.js booster.js speed.js recorder.js
  ringtone.js remove-silence.js audio-effects.js reverse-audio.js
  tag-editor.js       MP3 ID3v2 태그 편집 (순수 JS 파서/라이터)
  equalizer.js        10밴드 이퀄라이저 (BiquadFilter · 프리셋 · 실시간 미리 듣기)
  noise-remover.js    스펙트럴 게이트 노이즈 제거 (전후 비교)
  voice-changer.js    보이스 체인저 (프리셋 8·피치·포먼트·속도)
  audio-splitter.js   N등분/N초 분할 + ZIP
  mic-test.js         마이크 테스트 (레벨 미터·피크·녹음 재생, 평문·도메인 잠금)
  i18n.js             도구 UI 다국어 사전 (ko/en/ja, 빌드 생성물)
  vendor/lame.min.js  lamejs MP3 인코더 (로컬 번들)
  og.png
favicon.svg · favicon-32.png · apple-touch-icon.png · icon-192.png · icon-512.png
manifest.webmanifest · robots.txt · sitemap.xml · .nojekyll
```

- `sitemap.xml`: 41개 페이지(홈+도구 18+랜딩 15+가이드 4+정책 3) × 3개 언어 = **123 URL** (`xhtml:link` hreflang 포함)
- `robots.txt`: Googlebot · Yeti(네이버) 포함 전체 허용 + sitemap
- 모든 도구·랜딩 페이지: `FAQPage` + `SoftwareApplication` + `BreadcrumbList`(+ 랜딩은 `WebPage`) JSON-LD, OpenGraph/Twitter, `canonical` · `hreflang`(ko/en/ja/x-default)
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

## 라이선스

- 사이트 코드·디자인: © 2026 MP3Feather
- MP3 인코더: [lamejs](https://github.com/zhuker/lamejs) (LGPL-3.0) — `assets/vendor/lamejs-LICENSE.txt`


## Search Console / 네이버 소유확인

홈 `index.html`(ko/en/ja) `<head>`에 소유확인 메타태그 자리(주석)를 준비해 두었습니다. Google Search Console과 네이버 서치어드바이저에서 발급받은 `google-site-verification` / `naver-site-verification` content 값을 넣고 주석을 푼 뒤 배포하고, 각 콘솔에 `sitemap.xml`을 제출하세요. 인증 코드가 없어 실제 태그는 아직 넣지 않았습니다.
