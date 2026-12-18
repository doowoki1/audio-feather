/* MP3 자르기 — 웨이브폼 구간 선택 + 남기기/도려내기 + 확대 + 페이드 + WAV/MP3 저장 */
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
  var previewBtn = $('#preview-btn'), previewSelBtn = $('#preview-sel-btn'), applyBtn = $('#apply-btn');
  var undoBtn = $('#undo-btn');
  var modeKeep = $('#mode-keep'), modeCut = $('#mode-cutout');
  var zoomBtns = AF.$$('.zoom-btn');
  var scrollWrap = $('#wave-zoom-bar'), scrollRange = $('#wave-scroll');
  var resultPanel = $('#result-panel'), resultName = $('#result-name'), resultSub = $('#result-sub');
  var resultStats = $('#result-stats'), resultAudio = $('#result-audio'), resultDl = $('#result-dl');

  var state = { file: null, buffer: null, blob: null, outName: '', previewing: '', busy: false, mode: 'keep' };
  var trim = new AF.Trim($('#wave-wrap'), {
    onChange: function (sel) {
      if (!state.buffer) return;
      startIn.value = sel.start.toFixed(2); startIn._afVal = startIn.value;
      endIn.value = sel.end.toFixed(2); endIn._afVal = endIn.value;
      updateSummary();
    },
    onViewChange: updateZoomUI,
    onHistory: function (canUndo) { if (undoBtn) undoBtn.disabled = !canUndo; }
  });

  function updateSummary() {
    if (!state.buffer) return;
    var selLen = trim.end - trim.start;
    if (state.mode === 'cutout') {
      var remain = Math.max(0, state.buffer.duration - selLen);
      selSummary.textContent = AF.fmtTime(remain, true) + ' / ' + AF.fmtTime(state.buffer.duration, true);
    } else {
      selSummary.textContent = AF.fmtTime(selLen, true) + ' / ' + AF.fmtTime(state.buffer.duration, true);
    }
  }

  function updateZoomUI(view) {
    if (!state.buffer) view = { zoom: trim.zoom || 1, viewStart: 0, viewDur: 0 };
    var zoom = view.zoom || 1;
    zoomBtns.forEach(function (b) {
      b.setAttribute('aria-pressed', Math.abs(parseFloat(b.dataset.zoom) - zoom) < 0.001 ? 'true' : 'false');
    });
    if (scrollWrap && scrollRange) {
      scrollWrap.hidden = zoom <= 1 || !state.buffer;
      var vd = view.viewDur || 0;
      var maxStart = Math.max(0, (state.buffer ? state.buffer.duration : 0) - vd);
      scrollRange.max = '1000';
      scrollRange.value = maxStart > 0 ? String(Math.round(((view.viewStart || 0) / maxStart) * 1000)) : '0';
    }
  }

  function setMode(mode) {
    state.mode = mode === 'cutout' ? 'cutout' : 'keep';
    if (modeKeep) modeKeep.setAttribute('aria-pressed', state.mode === 'keep' ? 'true' : 'false');
    if (modeCut) modeCut.setAttribute('aria-pressed', state.mode === 'cutout' ? 'true' : 'false');
    if (editor) editor.dataset.mode = state.mode;
    updateSummary();
  }
  if (modeKeep) modeKeep.addEventListener('click', function () { setMode('keep'); });
  if (modeCut) modeCut.addEventListener('click', function () { setMode('cutout'); });
  setMode('keep');

  zoomBtns.forEach(function (b) {
    b.addEventListener('click', function () {
      if (!state.buffer) return;
      trim.setZoom(parseFloat(b.dataset.zoom) || 1);
    });
  });
  if (scrollRange) {
    scrollRange.addEventListener('input', function () {
      if (!state.buffer) return;
      var vd = trim.viewDur();
      var maxStart = Math.max(0, state.buffer.duration - vd);
      trim.setViewStart((parseFloat(scrollRange.value) || 0) / 1000 * maxStart);
    });
  }

  function fmtChanged() { brField.hidden = fmtSel.value !== 'mp3'; }
  fmtSel.addEventListener('change', fmtChanged);
  fmtChanged();

  function numInput(el, def) {
    var v = parseFloat(el.value);
    return isFinite(v) && v >= 0 ? v : def;
  }
  startIn.addEventListener('change', function () {
    if (!state.buffer || startIn.value === startIn._afVal) return;
    trim.setSelection(numInput(startIn, 0), Math.max(numInput(endIn, trim.end), numInput(startIn, 0) + trim.minSec));
  });
  endIn.addEventListener('change', function () {
    if (!state.buffer || endIn.value === endIn._afVal) return;
    trim.setSelection(trim.start, numInput(endIn, state.buffer.duration));
  });

  if (undoBtn) undoBtn.addEventListener('click', function () { trim.undo(); });

  /* ── 키보드 단축키: Space 재생/정지 · ←/→ 미세 이동 · Ctrl+Z 되돌리기 ── */
  function isTyping(el) {
    if (!el) return false;
    var tag = (el.tagName || '').toUpperCase();
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !!el.isContentEditable;
  }
  document.addEventListener('keydown', function (e) {
    if (!state.buffer) return;
    var ae = document.activeElement;
    var mod = e.ctrlKey || e.metaKey;
    if (mod && !e.altKey && (e.key === 'z' || e.key === 'Z')) {
      if (isTyping(ae)) return;
      e.preventDefault();
      trim.undo();
      return;
    }
    if (mod || e.altKey) return;
    var tag = ae ? (ae.tagName || '').toUpperCase() : '';
    if (e.key === ' ' || e.code === 'Space') {
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON' || tag === 'A') return;
      e.preventDefault();
      if (!previewBtn.disabled) previewBtn.click();
      return;
    }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      if (isTyping(ae)) return;
      if (ae && ae.closest && ae.closest('#wave-wrap')) return;
      e.preventDefault();
      var step = e.shiftKey ? 1 : 0.1;
      var dir = e.key === 'ArrowLeft' ? -1 : 1;
      var s = trim.start, en = trim.end, dur = state.buffer.duration;
      var width = en - s;
      if (width >= dur - 0.001) {
        if (dir < 0) en = Math.max(s + trim.minSec, en - step);
        else s = Math.min(en - trim.minSec, s + step);
      } else {
        var ns = Math.max(0, Math.min(dur - width, s + dir * step));
        s = ns; en = ns + width;
      }
      trim.setSelection(s, en);
    }
  });

  function stopPreview() {
    AF.stopBuffer();
    state.previewing = '';
    previewBtn.textContent = t('preview.play');
    if (previewSelBtn) previewSelBtn.textContent = t('cutter.previewSel');
  }

  function handleFiles(fs) {
    var file = fs[0];
    if (!file) return;
    stopPreview();
    state.file = file; state.buffer = null; state.blob = null;
    applyBtn.disabled = true; previewBtn.disabled = true;
    if (previewSelBtn) previewSelBtn.disabled = true;
    AF.handoffReady(null, '');
    st(status, t('msg.decoding'), 'busy');
    AF.decodeFile(file).then(function (buf) {
      state.buffer = buf;
      editor.hidden = false;
      resultPanel.hidden = true;
      fileNameEl.textContent = AF.baseName(file.name);
      fileMetaEl.textContent = AF.fmtTime(buf.duration, true) + ' · ' + AF.fmtSr(buf.sampleRate) + ' · ' + AF.channelLabel(buf.numberOfChannels);
      trim.setBuffer(buf);
      startIn.max = buf.duration.toFixed(2); endIn.max = buf.duration.toFixed(2);
      startIn.value = '0.00'; startIn._afVal = startIn.value; endIn.value = buf.duration.toFixed(2); endIn._afVal = endIn.value;
      origDur.textContent = AF.fmtTime(buf.duration, true);
      fadeIn.value = '0'; fadeOut.value = '0';
      applyBtn.disabled = false; previewBtn.disabled = false;
      if (previewSelBtn) previewSelBtn.disabled = false;
      updateZoomUI(trim.getView());
      updateSummary();
      st(status, '', '');
      editor.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }).catch(function (e) {
      console.warn('[AudioFeather] decode failed', e);
      st(status, t('err.decode'), 'error');
    });
  }

  AF.bindDrop(drop, input, handleFiles);
  AF.consumeHandoff(function (file) { handleFiles([file]); });

  function playPreview(buf, which) {
    if (!buf) return;
    state.previewing = which;
    if (which === 'main') previewBtn.textContent = t('stop');
    else if (previewSelBtn) previewSelBtn.textContent = t('stop');
    AF.playBuffer(buf, {
      onEnd: function () {
        if (state.previewing === which) {
          state.previewing = '';
          if (which === 'main') previewBtn.textContent = t('preview.play');
          else if (previewSelBtn) previewSelBtn.textContent = t('cutter.previewSel');
        }
      }
    });
  }

  previewBtn.addEventListener('click', function () {
    if (!state.buffer) return;
    if (state.previewing) { stopPreview(); return; }
    var out;
    try {
      if (state.mode === 'cutout') {
        if (trim.end - trim.start >= state.buffer.duration - 0.01) { st(status, t('cutter.errAll'), 'error'); return; }
        out = AF.cutOut(state.buffer, trim.start, trim.end, numInput(fadeIn, 0), numInput(fadeOut, 0));
      } else {
        out = AF.slice(state.buffer, trim.start, trim.end, numInput(fadeIn, 0), numInput(fadeOut, 0));
      }
    } catch (e) { st(status, t('err.general'), 'error'); return; }
    st(status, '', '');
    playPreview(out, 'main');
  });

  if (previewSelBtn) previewSelBtn.addEventListener('click', function () {
    if (!state.buffer) return;
    if (state.previewing) { stopPreview(); return; }
    var out = AF.slice(state.buffer, trim.start, trim.end, 0, 0);
    st(status, '', '');
    playPreview(out, 'sel');
  });

  applyBtn.addEventListener('click', function () {
    if (!state.buffer || state.busy) return;
    if (trim.end - trim.start < 0.01) { st(status, t('cutter.errShort'), 'error'); return; }
    var isCut = state.mode === 'cutout';
    if (isCut && trim.end - trim.start >= state.buffer.duration - 0.01) { st(status, t('cutter.errAll'), 'error'); return; }
    stopPreview();
    state.busy = true; applyBtn.disabled = true;
    var format = fmtSel.value === 'mp3' ? 'mp3' : 'wav';
    var kbps = parseInt(brSel.value, 10) || 192;
    var outName = AF.stripExt(state.file.name) + (isCut ? '-cutout.' : '-cut.') + format;
    st(status, t('msg.processing'), 'busy');
    var outBuf;
    try {
      outBuf = isCut
        ? AF.cutOut(state.buffer, trim.start, trim.end, numInput(fadeIn, 0), numInput(fadeOut, 0))
        : AF.slice(state.buffer, trim.start, trim.end, numInput(fadeIn, 0), numInput(fadeOut, 0));
    } catch (err) {
      st(status, t('err.general'), 'error'); state.busy = false; applyBtn.disabled = false; return;
    }
    AF.encode(outBuf, format, kbps, function (p) { st(status, t('msg.encoding', Math.round(p * 100)), 'busy'); })
      .then(function (blob) {
        state.blob = blob; state.outName = outName; AF.handoffReady(blob, outName);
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
