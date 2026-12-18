/* 벨소리 만들기 — 구간 선택 + iPhone 30초 / Android 40초 프리셋 + 0.5초 페이드 + 노멀라이즈 + MP3/M4A/WAV */
(function () {
  'use strict';
  var AF = window.AF, t = AF.t;
  var $ = AF.$, st = AF.setStatus;
  var status = $('#status');
  var drop = $('#drop'), input = $('#file-input');
  var editor = $('#editor-panel'), fileNameEl = $('#file-name'), fileMetaEl = $('#file-meta');
  var startIn = $('#start-time'), endIn = $('#end-time'), fadeIn = $('#fade-in'), fadeOut = $('#fade-out');
  var fmtSel = $('#out-format'), brSel = $('#mp3-bitrate'), brField = $('#bitrate-field'), m4aNote = $('#m4a-note');
  var selSummary = $('#sel-summary'), origDur = $('#orig-dur');
  var normChk = $('#normalize');
  var presetBtns = AF.$$('.ring-preset');
  var previewBtn = $('#preview-btn'), applyBtn = $('#apply-btn');
  var resultPanel = $('#result-panel'), resultName = $('#result-name'), resultSub = $('#result-sub');
  var resultStats = $('#result-stats'), resultAudio = $('#result-audio'), resultDl = $('#result-dl');

  var state = { file: null, buffer: null, blob: null, outName: '', previewing: false, busy: false, preset: '' };
  var trim = new AF.Trim($('#wave-wrap'), {
    onChange: function (sel) {
      if (!state.buffer) return;
      if (document.activeElement !== startIn) startIn.value = sel.start.toFixed(2);
      if (document.activeElement !== endIn) endIn.value = sel.end.toFixed(2);
      selSummary.textContent = AF.fmtTime(sel.end - sel.start, true) + ' / ' + AF.fmtTime(state.buffer.duration, true);
    }
  });

  function fmtChanged() {
    brField.hidden = fmtSel.value !== 'mp3';
    if (m4aNote) m4aNote.hidden = fmtSel.value !== 'm4a' || !!AF.m4aMime();
  }
  fmtSel.addEventListener('change', fmtChanged);
  (function initFormats() {
    var opt = fmtSel.querySelector('option[value="m4a"]');
    if (!AF.m4aMime() && opt) {
      opt.disabled = true;
      if (fmtSel.value === 'm4a') fmtSel.value = 'mp3';
    }
    fmtChanged();
  })();

  function numInput(el, def) {
    var v = parseFloat(el.value);
    return isFinite(v) && v >= 0 ? v : def;
  }
  startIn.addEventListener('change', function () {
    if (state.buffer) trim.setSelection(numInput(startIn, 0), Math.max(numInput(endIn, trim.end), numInput(startIn, 0) + 0.5));
  });
  endIn.addEventListener('change', function () {
    if (state.buffer) trim.setSelection(trim.start, numInput(endIn, state.buffer.duration));
  });

  function markPreset(name) {
    state.preset = name || '';
    presetBtns.forEach(function (b) {
      b.setAttribute('aria-pressed', b.dataset.preset === state.preset ? 'true' : 'false');
    });
  }
  presetBtns.forEach(function (b) {
    b.addEventListener('click', function () {
      if (!state.buffer) return;
      var limit = b.dataset.preset === 'iphone30' ? 30 : 40;
      var dur = state.buffer.duration;
      var s = trim.start;
      if (s + limit > dur) s = 0;
      var e = Math.min(dur, s + limit);
      trim.setSelection(s, e);
      startIn.value = s.toFixed(2); endIn.value = e.toFixed(2);
      markPreset(b.dataset.preset);
      st(status, t('ring.presetApplied', AF.fmtTime(e - s, true)), 'ok');
    });
  });

  function stopPreview() {
    AF.stopBuffer();
    state.previewing = false;
    previewBtn.textContent = t('preview.play');
  }

  function handleFiles(fs) {
    var file = fs[0];
    if (!file) return;
    stopPreview();
    state.file = file; state.buffer = null; state.blob = null;
    applyBtn.disabled = true; previewBtn.disabled = true;
    markPreset('');
    st(status, t('msg.decoding'), 'busy');
    AF.decodeFile(file).then(function (buf) {
      state.buffer = buf;
      editor.hidden = false;
      resultPanel.hidden = true;
      fileNameEl.textContent = AF.baseName(file.name);
      fileMetaEl.textContent = AF.fmtTime(buf.duration, true) + ' · ' + AF.fmtSr(buf.sampleRate) + ' · ' + AF.channelLabel(buf.numberOfChannels);
      trim.setBuffer(buf);
      startIn.max = buf.duration.toFixed(2); endIn.max = buf.duration.toFixed(2);
      startIn.value = '0.00'; endIn.value = buf.duration.toFixed(2);
      origDur.textContent = AF.fmtTime(buf.duration, true);
      fadeIn.value = '0.5'; fadeOut.value = '0.5';
      selSummary.textContent = AF.fmtTime(buf.duration, true) + ' / ' + AF.fmtTime(buf.duration, true);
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

  function buildOutput() {
    var out = AF.slice(state.buffer, trim.start, trim.end, numInput(fadeIn, 0.5), numInput(fadeOut, 0.5));
    if (normChk.checked) out = AF.normalize(out);
    return out;
  }

  previewBtn.addEventListener('click', function () {
    if (!state.buffer) return;
    if (state.previewing) { stopPreview(); return; }
    if (trim.end - trim.start < 0.05) { st(status, t('cutter.errShort'), 'error'); return; }
    var out = buildOutput();
    state.previewing = true;
    previewBtn.textContent = t('stop');
    st(status, '', '');
    AF.playBuffer(out, {
      onEnd: function () { state.previewing = false; previewBtn.textContent = t('preview.play'); }
    });
  });

  applyBtn.addEventListener('click', function () {
    if (!state.buffer || state.busy) return;
    if (trim.end - trim.start < 0.05) { st(status, t('cutter.errShort'), 'error'); return; }
    stopPreview();
    state.busy = true; applyBtn.disabled = true;
    var format = fmtSel.value;
    if (format === 'm4a' && !AF.m4aMime()) { st(status, t('ring.m4aUnsupported'), 'error'); state.busy = false; applyBtn.disabled = false; return; }
    if (format !== 'mp3' && format !== 'm4a') format = 'wav';
    var kbps = parseInt(brSel.value, 10) || 192;
    var outName = AF.stripExt(state.file.name) + '-ringtone.' + format;
    var outBuf;
    try { outBuf = buildOutput(); }
    catch (e) { st(status, t('err.general'), 'error'); state.busy = false; applyBtn.disabled = false; return; }
    st(status, t('msg.processing'), 'busy');
    AF.encode(outBuf, format, kbps, function (p) { st(status, t('msg.encoding', Math.round(p * 100)), 'busy'); })
      .then(function (blob) {
        state.blob = blob; state.outName = outName; AF.handoffReady(blob, outName);
        AF.download(blob, outName);
        resultPanel.hidden = false;
        resultName.textContent = outName;
        resultSub.textContent = AF.fmtTime(outBuf.duration, true) + ' · ' + AF.fmtSr(outBuf.sampleRate) + ' · ' + AF.channelLabel(outBuf.numberOfChannels);
        resultStats.textContent = '';
        var fmtTxt = format.toUpperCase() + (format === 'mp3' ? ' · ' + kbps + ' kbps' : (format === 'm4a' ? ' · AAC' : ' · 16-bit PCM'));
        [t('file.size') + ' ' + AF.fmtBytes(blob.size), fmtTxt].forEach(function (txt) {
          var sp = document.createElement('span'); sp.textContent = txt; resultStats.appendChild(sp);
        });
        AF.setAudio(resultAudio, blob);
        st(status, t('msg.done'), 'ok');
        resultPanel.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      })
      .catch(function (e) {
        console.warn('[AudioFeather] ringtone failed', e);
        var msg = t('err.encode');
        if (e && e.message === 'mp3-unavailable') msg = t('err.mp3');
        else if (e && e.message === 'm4a-unavailable') msg = t('ring.m4aUnsupported');
        st(status, msg, 'error');
      })
      .then(function () { state.busy = false; applyBtn.disabled = false; });
  });

  resultDl.addEventListener('click', function () {
    if (state.blob) AF.download(state.blob, state.outName);
  });

  window.addEventListener('beforeunload', function () { AF.stopBuffer(); });
})();
