(function () {
  'use strict';
  var host = (window.location.hostname || '').toLowerCase();
  var allowed = host === '' || host === 'doowoki1.github.io' || host === 'mp3feather.com' ||
    host === 'www.mp3feather.com' || host === 'localhost' || host === '127.0.0.1' ||
    host.slice(-10) === '.github.io';
  if (!allowed) return;

  var lang = (document.documentElement.lang || 'ko').slice(0, 2);
  var T = {
    ko: { on: '마이크가 켜졌습니다. 말을 해 보세요.', off: '마이크를 껐습니다.',
      denied: '마이크 권한이 거부됐습니다. 브라우저 주소창에서 권한을 허용해 주세요.',
      nodevice: '사용할 수 있는 마이크를 찾지 못했습니다.', error: '마이크를 켜지 못했습니다.',
      rec: '녹음 중입니다. 다시 누르면 멈추고 재생할 수 있습니다.', recDone: '녹음이 끝났습니다. 아래에서 들어보세요.',
      recStop: '녹음 멈추기', recStart: null },
    en: { on: 'Microphone is on. Try speaking.', off: 'Microphone turned off.',
      denied: 'Microphone permission was denied. Allow it in the browser address bar.',
      nodevice: 'No microphone was found.', error: 'Could not start the microphone.',
      rec: 'Recording. Press again to stop and play it back.', recDone: 'Recording finished. Play it below.',
      recStop: 'Stop recording', recStart: null },
    ja: { on: 'マイクがオンになりました。話してみてください。', off: 'マイクをオフにしました。',
      denied: 'マイク許可が拒否されました。ブラウザのアドレスバーで許可してください。',
      nodevice: '使えるマイクが見つかりませんでした。', error: 'マイクを開始できませんでした。',
      rec: '録音中です。もう一度押すと止めて再生できます。', recDone: '録音が終わりました。下で再生してください。',
      recStop: '録音を止める', recStart: null }
  }[lang] || null;
  if (!T) T = { on:'', off:'', denied:'', nodevice:'', error:'', rec:'', recDone:'', recStop:'Stop', recStart:null };

  function $(id) { return document.getElementById(id); }
  var startBtn = $('mic-start'), stopBtn = $('mic-stop'), recBtn = $('mic-record');
  var fill = $('mic-level-fill'), dbEl = $('mic-db'), peakEl = $('mic-peak');
  var devEl = $('mic-device'), srEl = $('mic-sr'), chEl = $('mic-ch');
  var status = $('mic-status'), play = $('mic-play');
  if (!startBtn) return;
  T.recStart = recBtn.textContent;

  var stream = null, ctx = null, analyser = null, raf = 0, peak = 0;
  var recorder = null, chunks = [], playUrl = '';

  function fmtDb(v) {
    if (!v || v <= 0) return '-∞ dB';
    return (20 * Math.log10(v)).toFixed(1) + ' dB';
  }
  function loop() {
    if (!analyser) return;
    var buf = new Float32Array(analyser.fftSize);
    analyser.getFloatTimeDomainData(buf);
    var sum = 0, max = 0;
    for (var i = 0; i < buf.length; i++) {
      var a = Math.abs(buf[i]);
      sum += buf[i] * buf[i];
      if (a > max) max = a;
    }
    var rms = Math.sqrt(sum / buf.length);
    if (max > peak) peak = max;
    // Map -60..0 dB to 0..100%
    var db = rms > 0 ? 20 * Math.log10(rms) : -60;
    var pct = Math.max(0, Math.min(100, (db + 60) / 60 * 100));
    fill.style.width = pct.toFixed(1) + '%';
    dbEl.textContent = fmtDb(rms);
    peakEl.textContent = fmtDb(peak);
    raf = requestAnimationFrame(loop);
  }
  function stopAll(msg) {
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    if (raf) cancelAnimationFrame(raf);
    raf = 0; analyser = null;
    if (stream) stream.getTracks().forEach(function (t) { t.stop(); });
    stream = null;
    if (ctx) { ctx.close(); ctx = null; }
    fill.style.width = '0%';
    startBtn.disabled = false; stopBtn.disabled = true; recBtn.disabled = true;
    if (msg) status.textContent = msg;
  }
  startBtn.addEventListener('click', function () {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      status.textContent = T.nodevice; return;
    }
    startBtn.disabled = true;
    navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: $('opt-echo').checked, noiseSuppression: $('opt-noise').checked }
    }).then(function (s) {
      stream = s; peak = 0;
      var track = s.getAudioTracks()[0];
      var settings = track && track.getSettings ? track.getSettings() : {};
      devEl.textContent = (track && track.label) || '-';
      srEl.textContent = settings.sampleRate ? settings.sampleRate + ' Hz' : '-';
      chEl.textContent = settings.channelCount ? String(settings.channelCount) : '-';
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (!settings.sampleRate) srEl.textContent = ctx.sampleRate + ' Hz';
      analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      ctx.createMediaStreamSource(s).connect(analyser);
      stopBtn.disabled = false; recBtn.disabled = false;
      status.textContent = T.on;
      loop();
    }).catch(function (e) {
      startBtn.disabled = false;
      status.textContent = e && (e.name === 'NotAllowedError' || e.name === 'SecurityError') ? T.denied
        : e && (e.name === 'NotFoundError' || e.name === 'OverconstrainedError') ? T.nodevice : T.error;
    });
  });
  stopBtn.addEventListener('click', function () { stopAll(T.off); });
  recBtn.addEventListener('click', function () {
    if (recorder && recorder.state === 'recording') { recorder.stop(); return; }
    if (!stream || typeof MediaRecorder === 'undefined') return;
    chunks = [];
    recorder = new MediaRecorder(stream);
    recorder.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
    recorder.onstop = function () {
      recBtn.textContent = T.recStart;
      if (playUrl) URL.revokeObjectURL(playUrl);
      playUrl = URL.createObjectURL(new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }));
      play.src = playUrl; play.hidden = false;
      status.textContent = T.recDone;
    };
    recorder.start();
    recBtn.textContent = T.recStop;
    status.textContent = T.rec;
  });
  window.addEventListener('pagehide', function () { stopAll(''); });
})();
