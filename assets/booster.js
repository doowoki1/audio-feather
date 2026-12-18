/* 음량 키우기·노멀라이즈 — Gain 증폭 + 노멀라이즈 + 클리핑 방지 리미터 */
(function () {
  'use strict';
  var AF = window.AF, t = AF.t;
  var $ = AF.$, st = AF.setStatus;
  var status = $('#status');
  var drop = $('#drop'), input = $('#file-input');
  var filePanel = $('#file-panel'), fileNameEl = $('#file-name'), fileSubEl = $('#file-sub');
  var infoDur = $('#info-dur'), infoSr = $('#info-sr'), infoCh = $('#info-ch'), infoPeak = $('#info-peak');
  var range = $('#gain-range'), gainVal = $('#gain-val');
  var chips = AF.$$('.chip[data-gain]');
  var normChk = $('#normalize'), limChk = $('#limiter');
  var fmtSel = $('#out-format'), brSel = $('#mp3-bitrate'), brField = $('#bitrate-field');
  var peakSummary = $('#peak-summary'), peakField = $('#peak-summary-field');
  var applyBtn = $('#apply-btn'), previewBtn = $('#preview-btn');
  var resultPanel = $('#result-panel'), resultName = $('#result-name'), resultSub = $('#result-sub');
  var resultStats = $('#result-stats'), resultAudio = $('#result-audio'), resultDl = $('#result-dl');

  var state = { file: null, buffer: null, peakLin: 0, blob: null, outName: '', busy: false, previewing: false };

  function fmtChanged() { brField.hidden = fmtSel.value !== 'mp3'; }
  fmtSel.addEventListener('change', fmtChanged);
  fmtChanged();

  function limiterPeak(lin, lim) {
    var knee = lim * 0.7;
    if (lin <= knee) return lin;
    return knee + (lim - knee) * Math.tanh((lin - knee) / (lim - knee));
  }
  function expectedPeakOutDb() {
    if (!state.buffer) return -Infinity;
    var lim = Math.pow(10, -1 / 20);
    var db = parseFloat(range.value) || 0;
    var p = state.peakLin;
    var out;
    if (normChk.checked) out = p > 1e-7 ? lim : 0;
    else {
      out = p * Math.pow(10, db / 20);
      if (limChk.checked) out = limiterPeak(out, lim);
      else if (out > 1) out = 1;
    }
    return AF.toDb(out);
  }
  function updateUI() {
    var db = parseFloat(range.value) || 0;
    var mul = Math.pow(10, db / 20);
    gainVal.textContent = t('boost.gainVal', mul.toFixed(2), db.toFixed(1));
    chips.forEach(function (c) { c.setAttribute('aria-pressed', Math.abs(parseFloat(c.dataset.gain) - db) < 0.01 ? 'true' : 'false'); });
    range.disabled = normChk.checked;
    chips.forEach(function (c) { c.disabled = normChk.checked; });
    if (state.buffer) {
      peakSummary.textContent = t('boost.peakOrig') + ' ' + AF.fmtDb(AF.toDb(state.peakLin)) + ' → ' + t('boost.peakOut') + ' ' + AF.fmtDb(expectedPeakOutDb());
    } else {
      peakSummary.textContent = '';
    }
    if (peakField) peakField.hidden = !state.buffer;
  }
  range.addEventListener('input', updateUI);
  chips.forEach(function (c) {
    c.addEventListener('click', function () { range.value = c.dataset.gain; updateUI(); });
  });
  normChk.addEventListener('change', updateUI);
  limChk.addEventListener('change', updateUI);

  function handleFiles(fs) {
    var file = fs[0];
    if (!file) return;
    stopPreview();
    state.file = file; state.buffer = null; state.blob = null;
    applyBtn.disabled = true; previewBtn.disabled = true;
    filePanel.hidden = false; resultPanel.hidden = true;
    fileNameEl.textContent = AF.baseName(file.name);
    fileSubEl.textContent = AF.fmtBytes(file.size);
    infoDur.textContent = '…'; infoSr.textContent = '…'; infoCh.textContent = '…'; infoPeak.textContent = '…';
    st(status, t('msg.decoding'), 'busy');
    AF.decodeFile(file).then(function (buf) {
      state.buffer = buf;
      state.peakLin = AF.peak(buf);
      infoDur.textContent = AF.fmtTime(buf.duration, true);
      infoSr.textContent = AF.fmtSr(buf.sampleRate);
      infoCh.textContent = AF.channelLabel(buf.numberOfChannels);
      infoPeak.textContent = AF.fmtDb(AF.toDb(state.peakLin));
      applyBtn.disabled = false; previewBtn.disabled = false;
      st(status, '', '');
      updateUI();
    }).catch(function (e) {
      console.warn('[AudioFeather] decode failed', e);
      infoDur.textContent = '-';
      st(status, t('err.decode'), 'error');
    });
  }
  AF.bindDrop(drop, input, handleFiles);
  AF.consumeHandoff(function (file) { handleFiles([file]); });

  function stopPreview() {
    AF.stopBuffer();
    state.previewing = false;
    previewBtn.textContent = t('preview.play');
  }
  previewBtn.addEventListener('click', function () {
    if (!state.buffer) return;
    if (state.previewing) { stopPreview(); return; }
    var res = AF.processGain(state.buffer, parseFloat(range.value) || 0, normChk.checked, limChk.checked);
    state.previewing = true;
    previewBtn.textContent = t('stop');
    AF.playBuffer(res.buffer, { onEnd: function () { state.previewing = false; previewBtn.textContent = t('preview.play'); } });
  });

  applyBtn.addEventListener('click', function () {
    if (!state.buffer || state.busy) return;
    stopPreview();
    state.busy = true; applyBtn.disabled = true; resultPanel.hidden = true;
    var format = fmtSel.value === 'mp3' ? 'mp3' : 'wav';
    var kbps = parseInt(brSel.value, 10) || 192;
    var db = parseFloat(range.value) || 0;
    var outName = AF.stripExt(state.file.name) + '-boosted.' + format;
    st(status, t('msg.processing'), 'busy');
    var res;
    try {
      res = AF.processGain(state.buffer, db, normChk.checked, limChk.checked);
    } catch (e) {
      st(status, t('err.general'), 'error'); state.busy = false; applyBtn.disabled = false; return;
    }
    AF.encode(res.buffer, format, kbps, function (p) {
      st(status, t('msg.encoding', Math.round(p * 100)), 'busy');
    }).then(function (blob) {
      state.blob = blob; state.outName = outName; AF.handoffReady(blob, outName);
      AF.download(blob, outName);
      resultPanel.hidden = false;
      resultName.textContent = outName;
      resultSub.textContent = AF.fmtTime(res.buffer.duration, true) + ' · ' + AF.fmtSr(res.buffer.sampleRate) + ' · ' + AF.channelLabel(res.buffer.numberOfChannels);
      resultStats.textContent = '';
      var pkTxt = (res.peakOutDb >= 0 ? '+' : '') + (isFinite(res.peakOutDb) ? res.peakOutDb.toFixed(1) : '-∞');
      [
        t('boost.summary', res.appliedDb.toFixed(1), res.scale.toFixed(2), pkTxt),
        t('file.size') + ' ' + AF.fmtBytes(blob.size)
      ].forEach(function (txt) {
        var sp = document.createElement('span'); sp.textContent = txt; resultStats.appendChild(sp);
      });
      AF.setAudio(resultAudio, blob);
      st(status, t('msg.done'), 'ok');
      resultPanel.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }).catch(function (e) {
      console.warn('[AudioFeather] boost failed', e);
      st(status, e && e.message === 'mp3-unavailable' ? t('err.mp3') : t('err.encode'), 'error');
    }).then(function () {
      state.busy = false; applyBtn.disabled = !state.buffer;
    });
  });

  resultDl.addEventListener('click', function () {
    if (state.blob) AF.download(state.blob, state.outName);
  });
  updateUI();
})();
