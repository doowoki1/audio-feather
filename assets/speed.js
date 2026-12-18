/* 속도·피치 조절 — 0.5×~2.0× 배속, 피치 유지(WSOLA) 옵션 */
(function () {
  'use strict';
  var AF = window.AF, t = AF.t;
  var $ = AF.$, st = AF.setStatus;
  var status = $('#status');
  var drop = $('#drop'), input = $('#file-input');
  var filePanel = $('#file-panel'), fileNameEl = $('#file-name'), fileSubEl = $('#file-sub');
  var infoDur = $('#info-dur'), infoSr = $('#info-sr'), infoCh = $('#info-ch');
  var range = $('#speed-range'), speedVal = $('#speed-val');
  var chips = AF.$$('.chip[data-speed]');
  var preserveChk = $('#preserve-pitch');
  var fmtSel = $('#out-format'), brSel = $('#mp3-bitrate'), brField = $('#bitrate-field');
  var durSummary = $('#duration-summary');
  var applyBtn = $('#apply-btn'), previewBtn = $('#preview-btn');
  var resultPanel = $('#result-panel'), resultName = $('#result-name'), resultSub = $('#result-sub');
  var resultStats = $('#result-stats'), resultAudio = $('#result-audio'), resultDl = $('#result-dl');

  var state = { file: null, buffer: null, blob: null, outName: '', busy: false, previewing: false };

  function fmtChanged() { brField.hidden = fmtSel.value !== 'mp3'; }
  fmtSel.addEventListener('change', fmtChanged);
  fmtChanged();

  function updateUI() {
    var sp = parseFloat(range.value) || 1;
    speedVal.textContent = sp.toFixed(2) + '×';
    chips.forEach(function (c) { c.setAttribute('aria-pressed', Math.abs(parseFloat(c.dataset.speed) - sp) < 0.001 ? 'true' : 'false'); });
    if (state.buffer) {
      durSummary.textContent = AF.fmtTime(state.buffer.duration, true) + ' → ' + AF.fmtTime(state.buffer.duration / sp, true);
    } else {
      durSummary.textContent = '';
    }
  }
  range.addEventListener('input', updateUI);
  chips.forEach(function (c) {
    c.addEventListener('click', function () { range.value = c.dataset.speed; updateUI(); });
  });

  function handleFiles(fs) {
    var file = fs[0];
    if (!file) return;
    stopPreview();
    state.file = file; state.buffer = null; state.blob = null;
    applyBtn.disabled = true; previewBtn.disabled = true;
    filePanel.hidden = false; resultPanel.hidden = true;
    fileNameEl.textContent = AF.baseName(file.name);
    fileSubEl.textContent = AF.fmtBytes(file.size);
    infoDur.textContent = '…'; infoSr.textContent = '…'; infoCh.textContent = '…';
    st(status, t('msg.decoding'), 'busy');
    AF.decodeFile(file).then(function (buf) {
      state.buffer = buf;
      infoDur.textContent = AF.fmtTime(buf.duration, true);
      infoSr.textContent = AF.fmtSr(buf.sampleRate);
      infoCh.textContent = AF.channelLabel(buf.numberOfChannels);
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
    if (!state.buffer || state.busy) return;
    if (state.previewing) { stopPreview(); return; }
    var sp = parseFloat(range.value) || 1;
    state.previewing = true;
    previewBtn.textContent = t('stop');
    AF.changeSpeed(state.buffer, sp, preserveChk.checked, function (p) {
      st(status, t('speed.stretching', Math.round(p * 100)), 'busy');
    }).then(function (buf) {
      st(status, '', '');
      if (!state.previewing) return;
      AF.playBuffer(buf, { onEnd: function () { state.previewing = false; previewBtn.textContent = t('preview.play'); } });
    }).catch(function (e) {
      console.warn('[AudioFeather] preview failed', e);
      state.previewing = false; previewBtn.textContent = t('preview.play');
      st(status, t('err.general'), 'error');
    });
  });

  applyBtn.addEventListener('click', function () {
    if (!state.buffer || state.busy) return;
    stopPreview();
    state.busy = true; applyBtn.disabled = true; previewBtn.disabled = true; resultPanel.hidden = true;
    var format = fmtSel.value === 'mp3' ? 'mp3' : 'wav';
    var kbps = parseInt(brSel.value, 10) || 192;
    var sp = Math.min(2, Math.max(0.5, parseFloat(range.value) || 1));
    var preserve = preserveChk.checked;
    var outName = AF.stripExt(state.file.name) + '-' + sp.toFixed(2).replace(/\.?0+$/, '') + 'x.' + format;
    var srcDur = state.buffer.duration;
    st(status, preserve ? t('speed.stretching', 0) : t('msg.processing'), 'busy');
    AF.changeSpeed(state.buffer, sp, preserve, function (p) {
      st(status, t('speed.stretching', Math.round(p * 100)), 'busy');
    }).then(function (buf) {
      st(status, t('msg.processing'), 'busy');
      return AF.encode(buf, format, kbps, function (p) {
        st(status, t('msg.encoding', Math.round(p * 100)), 'busy');
      }).then(function (blob) {
        state.blob = blob; state.outName = outName; AF.handoffReady(blob, outName);
        AF.download(blob, outName);
        resultPanel.hidden = false;
        resultName.textContent = outName;
        resultSub.textContent = AF.fmtTime(buf.duration, true) + ' · ' + AF.fmtSr(buf.sampleRate) + ' · ' + AF.channelLabel(buf.numberOfChannels);
        resultStats.textContent = '';
        [
          sp.toFixed(2) + '× · ' + AF.fmtTime(srcDur, true) + ' → ' + AF.fmtTime(buf.duration, true),
          t('file.size') + ' ' + AF.fmtBytes(blob.size),
          format.toUpperCase() + (format === 'mp3' ? ' · ' + kbps + ' kbps' : '')
        ].forEach(function (txt) {
          var ss = document.createElement('span'); ss.textContent = txt; resultStats.appendChild(ss);
        });
        AF.setAudio(resultAudio, blob);
        st(status, t('msg.done'), 'ok');
        resultPanel.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      });
    }).catch(function (e) {
      console.warn('[AudioFeather] speed change failed', e);
      st(status, e && e.message === 'mp3-unavailable' ? t('err.mp3') : t('err.general'), 'error');
    }).then(function () {
      state.busy = false; applyBtn.disabled = !state.buffer; previewBtn.disabled = !state.buffer;
    });
  });

  resultDl.addEventListener('click', function () {
    if (state.blob) AF.download(state.blob, state.outName);
  });
  updateUI();
})();
