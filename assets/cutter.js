/* MP3 자르기 — 웨이브폼 구간 선택 + 페이드 + WAV/MP3 저장 */
(function () {
  'use strict';
  var AF = window.AF, t = AF.t;
  var $ = AF.$, st = AF.setStatus;
  var status = $('#status');
  var drop = $('#drop'), input = $('#file-input');
  var editor = $('#editor-panel'), fileNameEl = $('#file-name'), fileMetaEl = $('#file-meta');
  var startIn = $('#start-time'), endIn = $('#end-time'), fadeIn = $('#fade-in'), fadeOut = $('#fade-out');
  var fmtSel = $('#out-format'), brSel = $('#mp3-bitrate'), brField = $('#bitrate-field');
  var selSummary = $('#sel-summary'), origDur = $('#orig-dur');
  var previewBtn = $('#preview-btn'), applyBtn = $('#apply-btn');
  var resultPanel = $('#result-panel'), resultName = $('#result-name'), resultSub = $('#result-sub');
  var resultStats = $('#result-stats'), resultAudio = $('#result-audio'), resultDl = $('#result-dl');

  var state = { file: null, buffer: null, blob: null, outName: '', previewing: false, busy: false };
  var trim = new AF.Trim($('#wave-wrap'), {
    onChange: function (sel) {
      if (!state.buffer) return;
      if (document.activeElement !== startIn) startIn.value = sel.start.toFixed(2);
      if (document.activeElement !== endIn) endIn.value = sel.end.toFixed(2);
      selSummary.textContent = AF.fmtTime(sel.end - sel.start, true) + ' / ' + AF.fmtTime(state.buffer.duration, true);
    }
  });

  function fmtChanged() { brField.hidden = fmtSel.value !== 'mp3'; }
  fmtSel.addEventListener('change', fmtChanged);
  fmtChanged();

  function numInput(el, def) {
    var v = parseFloat(el.value);
    return isFinite(v) && v >= 0 ? v : def;
  }
  startIn.addEventListener('change', function () {
    if (state.buffer) trim.setSelection(numInput(startIn, 0), Math.max(numInput(endIn, trim.end), numInput(startIn, 0) + trim.minSec));
  });
  endIn.addEventListener('change', function () {
    if (state.buffer) trim.setSelection(trim.start, numInput(endIn, state.buffer.duration));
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
      fadeIn.value = '0'; fadeOut.value = '0';
      applyBtn.disabled = false; previewBtn.disabled = false;
      st(status, '', '');
      editor.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }).catch(function (e) {
      console.warn('[AudioFeather] decode failed', e);
      st(status, t('err.decode'), 'error');
    });
  }

  AF.bindDrop(drop, input, handleFiles);

  previewBtn.addEventListener('click', function () {
    if (!state.buffer) return;
    if (state.previewing) { stopPreview(); return; }
    var s = trim.start, e = trim.end;
    var out = AF.slice(state.buffer, s, e, numInput(fadeIn, 0), numInput(fadeOut, 0));
    state.previewing = true;
    previewBtn.textContent = t('stop');
    AF.playBuffer(out, {
      onEnd: function () { state.previewing = false; previewBtn.textContent = t('preview.play'); }
    });
  });

  applyBtn.addEventListener('click', function () {
    if (!state.buffer || state.busy) return;
    if (trim.end - trim.start < 0.01) { st(status, t('cutter.errShort'), 'error'); return; }
    stopPreview();
    state.busy = true; applyBtn.disabled = true;
    var format = fmtSel.value === 'mp3' ? 'mp3' : 'wav';
    var kbps = parseInt(brSel.value, 10) || 192;
    var outName = AF.stripExt(state.file.name) + '-cut.' + format;
    st(status, t('msg.processing'), 'busy');
    var outBuf;
    try {
      outBuf = AF.slice(state.buffer, trim.start, trim.end, numInput(fadeIn, 0), numInput(fadeOut, 0));
    } catch (err) {
      st(status, t('err.general'), 'error'); state.busy = false; applyBtn.disabled = false; return;
    }
    AF.encode(outBuf, format, kbps, function (p) { st(status, t('msg.encoding', Math.round(p * 100)), 'busy'); })
      .then(function (blob) {
        state.blob = blob; state.outName = outName;
        AF.download(blob, outName);
        resultPanel.hidden = false;
        resultName.textContent = outName;
        resultSub.textContent = AF.fmtTime(outBuf.duration, true) + ' · ' + AF.fmtSr(outBuf.sampleRate) + ' · ' + AF.channelLabel(outBuf.numberOfChannels);
        resultStats.textContent = '';
        [t('file.size') + ' ' + AF.fmtBytes(blob.size), format.toUpperCase() + (format === 'mp3' ? ' · ' + kbps + ' kbps' : '')].forEach(function (txt) {
          var sp = document.createElement('span'); sp.textContent = txt; resultStats.appendChild(sp);
        });
        AF.setAudio(resultAudio, blob);
        st(status, t('msg.done'), 'ok');
        resultPanel.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      })
      .catch(function (e) {
        console.warn('[AudioFeather] encode failed', e);
        st(status, e && e.message === 'mp3-unavailable' ? t('err.mp3') : t('err.encode'), 'error');
      })
      .then(function () { state.busy = false; applyBtn.disabled = false; });
  });

  resultDl.addEventListener('click', function () {
    if (state.blob) AF.download(state.blob, state.outName);
  });

  window.addEventListener('beforeunload', function () { AF.stopBuffer(); });
})();
