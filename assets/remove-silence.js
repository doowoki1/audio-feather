/* 무음 구간 자동 제거 — RMS 임계값 · 최소 무음 길이 · 앞뒤 여백 · 크로스페이드 */
(function () {
  'use strict';
  var AF = window.AF, t = AF.t;
  var $ = AF.$, st = AF.setStatus;
  var status = $('#status');
  var drop = $('#drop'), input = $('#file-input');
  var editor = $('#editor-panel'), fileNameEl = $('#file-name'), fileMetaEl = $('#file-meta');
  var waveWrap = $('#silence-wave-wrap');
  var thrRange = $('#thr-range'), thrVal = $('#thr-val');
  var minRange = $('#min-sil-range'), minVal = $('#min-sil-val');
  var padMs = $('#pad-ms');
  var fmtSel = $('#out-format'), brSel = $('#mp3-bitrate'), brField = $('#bitrate-field');
  var summaryEl = $('#silence-summary');
  var previewBtn = $('#preview-btn'), applyBtn = $('#apply-btn');
  var resultPanel = $('#result-panel'), resultName = $('#result-name'), resultSub = $('#result-sub');
  var resultStats = $('#result-stats'), resultAudio = $('#result-audio'), resultDl = $('#result-dl');

  var state = { file: null, buffer: null, peaks: null, result: null, blob: null, outName: '', previewing: false, busy: false, timer: 0 };

  function fmtChanged() { brField.hidden = fmtSel.value !== 'mp3'; }
  fmtSel.addEventListener('change', fmtChanged);
  fmtChanged();

  function opts() {
    var thr = parseFloat(thrRange.value); if (!isFinite(thr)) thr = -40;
    var minSil = parseFloat(minRange.value); if (!isFinite(minSil)) minSil = 0.5;
    var pad = parseFloat(padMs.value); if (!isFinite(pad) || pad < 0) pad = 0;
    return { thresholdDb: thr, minSilenceSec: minSil, padSec: pad / 1000, xfadeSec: 0.01 };
  }

  function drawWave() {
    if (!waveWrap || !state.peaks) return;
    var cv = waveWrap.querySelector('canvas');
    if (!cv) return;
    var rect = waveWrap.getBoundingClientRect();
    var w = Math.max(1, Math.floor(rect.width)), h = Math.max(1, Math.floor(rect.height));
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var cw = Math.round(w * dpr), ch = Math.round(h * dpr);
    if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
    var ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, cw, ch);
    var data = state.peaks.data, b = state.peaks.buckets, max = state.peaks.max, dur = state.buffer.duration;
    var removals = state.result ? state.result.analysis.removals : [];
    var step = Math.max(1, Math.round(2 * dpr));
    var bw = Math.max(1, step - Math.max(1, Math.round(dpr)));
    var mid = ch / 2;
    for (var x = 0; x < cw; x += step) {
      var time = (x / cw) * dur;
      var idx = Math.min(b - 1, Math.floor((x / cw) * b));
      var v = data[idx] / max;
      var amp = Math.max(1.5 * dpr, Math.pow(v, 0.72) * (ch * 0.43));
      var removed = false;
      for (var i = 0; i < removals.length; i++) {
        if (time >= removals[i].start && time <= removals[i].end) { removed = true; break; }
      }
      if (removed) {
        ctx.fillStyle = 'rgba(251, 111, 92, .28)';
        ctx.fillRect(x, 0, bw, ch);
        ctx.fillStyle = '#c9867b';
      } else {
        ctx.fillStyle = '#4338ca';
      }
      ctx.fillRect(x, mid - amp, bw, amp * 2);
    }
  }

  function recompute() {
    if (!state.buffer) return;
    var o = opts();
    var res = AF.removeSilence(state.buffer, o.thresholdDb, o.minSilenceSec, o.padSec, o.xfadeSec);
    state.result = res;
    var pct = Math.round(res.ratio * 1000) / 10;
    if (summaryEl) {
      summaryEl.textContent = t('silence.summary', AF.fmtTime(res.originalDur, true), AF.fmtTime(res.buffer.duration, true),
        AF.fmtTime(res.removedSec, true), pct.toFixed(1), res.analysis.removals.length);
    }
    drawWave();
  }

  function updateLabels() {
    var o = opts();
    thrVal.textContent = Math.round(o.thresholdDb) + ' dB';
    minVal.textContent = o.minSilenceSec.toFixed(1) + ' s';
  }

  function scheduleRecompute() {
    updateLabels();
    if (state.timer) clearTimeout(state.timer);
    state.timer = setTimeout(function () { state.timer = 0; recompute(); }, 60);
  }

  [thrRange, minRange].forEach(function (el) { if (el) el.addEventListener('input', scheduleRecompute); });
  if (padMs) padMs.addEventListener('input', scheduleRecompute);
  if (padMs) padMs.addEventListener('change', scheduleRecompute);

  function stopPreview() {
    AF.stopBuffer();
    state.previewing = false;
    previewBtn.textContent = t('preview.play');
  }

  function handleFiles(fs) {
    var file = fs[0];
    if (!file) return;
    stopPreview();
    state.file = file; state.buffer = null; state.result = null; state.blob = null;
    applyBtn.disabled = true; previewBtn.disabled = true;
    resultPanel.hidden = true;
    st(status, t('msg.decoding'), 'busy');
    AF.decodeFile(file).then(function (buf) {
      state.buffer = buf;
      state.peaks = AF.computePeaks(buf, 900);
      editor.hidden = false;
      fileNameEl.textContent = AF.baseName(file.name);
      fileMetaEl.textContent = AF.fmtTime(buf.duration, true) + ' · ' + AF.fmtSr(buf.sampleRate) + ' · ' + AF.channelLabel(buf.numberOfChannels);
      updateLabels();
      recompute();
      applyBtn.disabled = false; previewBtn.disabled = false;
      st(status, '', '');
      editor.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }).catch(function (e) {
      console.warn('[AudioFeather] decode failed', e);
      st(status, t('err.decode'), 'error');
    });
  }
  AF.bindDrop(drop, input, handleFiles);
  AF.consumeHandoff(function (file) { handleFiles([file]); });

  if (waveWrap && window.ResizeObserver) {
    new ResizeObserver(function () { drawWave(); }).observe(waveWrap);
  }

  previewBtn.addEventListener('click', function () {
    if (!state.buffer) return;
    if (state.previewing) { stopPreview(); return; }
    if (state.timer) { clearTimeout(state.timer); state.timer = 0; }
    recompute();
    if (!state.result) return;
    state.previewing = true;
    previewBtn.textContent = t('stop');
    AF.playBuffer(state.result.buffer, {
      onEnd: function () { state.previewing = false; previewBtn.textContent = t('preview.play'); }
    });
  });

  applyBtn.addEventListener('click', function () {
    if (!state.buffer || state.busy) return;
    if (state.timer) { clearTimeout(state.timer); state.timer = 0; }
    recompute();
    if (!state.result) return;
    stopPreview();
    state.busy = true; applyBtn.disabled = true;
    var format = fmtSel.value === 'mp3' ? 'mp3' : 'wav';
    var kbps = parseInt(brSel.value, 10) || 192;
    var outName = AF.stripExt(state.file.name) + '-nosilence.' + format;
    var outBuf = state.result.buffer;
    var removedSec = state.result.removedSec, ratio = state.result.ratio;
    st(status, t('msg.processing'), 'busy');
    AF.encode(outBuf, format, kbps, function (p) { st(status, t('msg.encoding', Math.round(p * 100)), 'busy'); })
      .then(function (blob) {
        state.blob = blob; state.outName = outName; AF.handoffReady(blob, outName);
        AF.download(blob, outName);
        resultPanel.hidden = false;
        resultName.textContent = outName;
        resultSub.textContent = AF.fmtTime(outBuf.duration, true) + ' · ' + AF.fmtSr(outBuf.sampleRate) + ' · ' + AF.channelLabel(outBuf.numberOfChannels);
        resultStats.textContent = '';
        [
          t('silence.removedStat', AF.fmtTime(removedSec, true), (ratio * 100).toFixed(1)),
          t('file.size') + ' ' + AF.fmtBytes(blob.size),
          format.toUpperCase() + (format === 'mp3' ? ' · ' + kbps + ' kbps' : '')
        ].forEach(function (txt) {
          var sp = document.createElement('span'); sp.textContent = txt; resultStats.appendChild(sp);
        });
        AF.setAudio(resultAudio, blob);
        st(status, t('msg.done'), 'ok');
        resultPanel.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      })
      .catch(function (e) {
        console.warn('[AudioFeather] silence remove failed', e);
        st(status, e && e.message === 'mp3-unavailable' ? t('err.mp3') : t('err.encode'), 'error');
      })
      .then(function () { state.busy = false; applyBtn.disabled = false; });
  });

  resultDl.addEventListener('click', function () {
    if (state.blob) AF.download(state.blob, state.outName);
  });

  window.addEventListener('beforeunload', function () { AF.stopBuffer(); });
})();
