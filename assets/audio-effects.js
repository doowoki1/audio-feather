/* 오디오 이펙트 — Slowed + Reverb · Nightcore · Bass Boost · 보컬 줄이기 · 8D 오디오 (100% Web Audio) */
(function () {
  'use strict';
  var AF = window.AF, t = AF.t;
  var $ = AF.$, st = AF.setStatus;
  var status = $('#status');
  var drop = $('#drop'), input = $('#file-input');
  var filePanel = $('#file-panel'), fileNameEl = $('#file-name'), fileSubEl = $('#file-sub');
  var infoType = $('#info-type'), infoSize = $('#info-size'), infoDur = $('#info-dur'), infoSr = $('#info-sr'), infoCh = $('#info-ch');
  var fxBtns = AF.$$('.fx-card');
  var fxSummary = $('#fx-summary');
  var fmtSel = $('#out-format'), brSel = $('#mp3-bitrate'), brField = $('#bitrate-field');
  var previewBtn = $('#preview-btn'), applyBtn = $('#apply-btn');
  var resultPanel = $('#result-panel'), resultName = $('#result-name'), resultSub = $('#result-sub');
  var resultStats = $('#result-stats'), resultAudio = $('#result-audio'), resultDl = $('#result-dl');

  var state = { file: null, buffer: null, preset: 'slowed', cache: null, blob: null, outName: '', previewing: false, busy: false };

  function fmtChanged() { brField.hidden = fmtSel.value !== 'mp3'; }
  fmtSel.addEventListener('change', fmtChanged);
  fmtChanged();

  function markPreset(name) {
    state.preset = name;
    state.cache = null;
    fxBtns.forEach(function (b) {
      b.setAttribute('aria-pressed', b.dataset.fx === name ? 'true' : 'false');
    });
    if (fxSummary) fxSummary.textContent = t('fx.desc.' + name);
  }
  fxBtns.forEach(function (b) {
    b.addEventListener('click', function () {
      markPreset(b.dataset.fx);
      if (state.buffer) st(status, '', '');
    });
  });
  markPreset('slowed');

  function typeLabel(file) {
    var ext = (file.name.split('.').pop() || '').toUpperCase();
    if (file.type) {
      var sub = file.type.split('/')[1] || '';
      if (sub) return sub.toUpperCase() + (ext ? ' · ' + ext : '');
    }
    return ext || file.type || '-';
  }

  function stopPreview() {
    AF.stopBuffer();
    state.previewing = false;
    previewBtn.textContent = t('preview.play');
  }

  function handleFiles(fs) {
    var file = fs[0];
    if (!file) return;
    stopPreview();
    state.file = file; state.buffer = null; state.cache = null; state.blob = null;
    applyBtn.disabled = true; previewBtn.disabled = true;
    resultPanel.hidden = true;
    filePanel.hidden = false;
    fileNameEl.textContent = AF.baseName(file.name);
    fileSubEl.textContent = AF.fmtBytes(file.size);
    infoType.textContent = typeLabel(file);
    infoSize.textContent = AF.fmtBytes(file.size);
    infoDur.textContent = '…'; infoSr.textContent = '…'; infoCh.textContent = '…';
    st(status, t('msg.decoding'), 'busy');
    AF.decodeFile(file).then(function (buf) {
      state.buffer = buf;
      infoDur.textContent = AF.fmtTime(buf.duration, true);
      infoSr.textContent = AF.fmtSr(buf.sampleRate);
      infoCh.textContent = AF.channelLabel(buf.numberOfChannels);
      applyBtn.disabled = false; previewBtn.disabled = false;
      st(status, '', '');
    }).catch(function (e) {
      console.warn('[AudioFeather] decode failed', e);
      infoDur.textContent = '-';
      st(status, t('err.decode'), 'error');
    });
  }
  AF.bindDrop(drop, input, handleFiles);
  AF.consumeHandoff(function (file) { handleFiles([file]); });

  function getProcessed() {
    if (!state.buffer) return Promise.reject(new Error('no-buffer'));
    var preset = state.preset;
    if (state.cache && state.cache.preset === preset) return Promise.resolve(state.cache.buffer);
    return AF.applyEffect(state.buffer, preset).then(function (out) {
      state.cache = { preset: preset, buffer: out };
      return out;
    });
  }

  previewBtn.addEventListener('click', function () {
    if (!state.buffer) return;
    if (state.previewing) { stopPreview(); return; }
    stopPreview();
    var preset = state.preset;
    previewBtn.disabled = true;
    st(status, t('fx.processing'), 'busy');
    getProcessed().then(function (out) {
      previewBtn.disabled = false;
      if (state.preset !== preset) { st(status, '', ''); return; }
      state.previewing = true;
      previewBtn.textContent = t('stop');
      st(status, '', '');
      AF.playBuffer(out, {
        onEnd: function () { state.previewing = false; previewBtn.textContent = t('preview.play'); }
      });
    }).catch(function (e) {
      previewBtn.disabled = false;
      st(status, e && e.message === 'stereo-only' ? t('fx.errMono') : t('err.general'), 'error');
    });
  });

  applyBtn.addEventListener('click', function () {
    if (!state.buffer || state.busy) return;
    stopPreview();
    state.busy = true; applyBtn.disabled = true; previewBtn.disabled = true;
    var preset = state.preset;
    var format = fmtSel.value === 'mp3' ? 'mp3' : 'wav';
    var kbps = parseInt(brSel.value, 10) || 192;
    var outName = AF.stripExt(state.file.name) + '-' + preset + '.' + format;
    st(status, t('fx.processing'), 'busy');
    getProcessed().then(function (outBuf) {
      return AF.encode(outBuf, format, kbps, function (p) {
        st(status, t('msg.encoding', Math.round(p * 100)), 'busy');
      }).then(function (blob) {
        state.blob = blob; state.outName = outName; AF.handoffReady(blob, outName);
        AF.download(blob, outName);
        resultPanel.hidden = false;
        resultName.textContent = outName;
        resultSub.textContent = AF.fmtTime(outBuf.duration, true) + ' · ' + AF.fmtSr(outBuf.sampleRate) + ' · ' + AF.channelLabel(outBuf.numberOfChannels);
        resultStats.textContent = '';
        [t('fx.presetStat') + ' ' + t('fx.name.' + preset), t('file.size') + ' ' + AF.fmtBytes(blob.size),
          format.toUpperCase() + (format === 'mp3' ? ' · ' + kbps + ' kbps' : '')].forEach(function (txt) {
          var sp = document.createElement('span'); sp.textContent = txt; resultStats.appendChild(sp);
        });
        AF.setAudio(resultAudio, blob);
        st(status, t('msg.done'), 'ok');
        resultPanel.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      });
    }).catch(function (e) {
      console.warn('[AudioFeather] effect failed', e);
      var msg = t('err.general');
      if (e && e.message === 'stereo-only') msg = t('fx.errMono');
      else if (e && e.message === 'mp3-unavailable') msg = t('err.mp3');
      else if (e && e.message !== 'no-buffer') msg = t('err.encode');
      st(status, msg, 'error');
    }).then(function () {
      state.busy = false;
      applyBtn.disabled = !state.buffer;
      previewBtn.disabled = !state.buffer;
    });
  });

  resultDl.addEventListener('click', function () {
    if (state.blob) AF.download(state.blob, state.outName);
  });

  window.addEventListener('beforeunload', function () { AF.stopBuffer(); });
})();
