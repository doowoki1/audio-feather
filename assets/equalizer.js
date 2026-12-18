/* 10밴드 오디오 이퀄라이저 — 31Hz~16kHz BiquadFilter 10단 + 프리셋 + 실시간 미리듣기 + WAV/MP3 저장 */
(function () {
  'use strict';
  var AF = window.AF, t = AF.t;
  var $ = AF.$, st = AF.setStatus;
  var status = $('#status');
  var drop = $('#drop'), input = $('#file-input');
  var filePanel = $('#file-panel'), infoType = $('#info-type'), infoSize = $('#info-size'), infoDur = $('#info-dur'), infoSr = $('#info-sr'), infoCh = $('#info-ch');
  var eqPanel = $('#eq-panel'), eqFileName = $('#eq-file-name'), eqFileMeta = $('#eq-file-meta'), eqState = $('#eq-state');
  var eqProgress = $('#eq-progress'), eqTime = $('#eq-time'), eqBar = $('#eq-bar');
  var presetBtns = AF.$$('.eq-preset');
  var fmtSel = $('#out-format'), brSel = $('#mp3-bitrate'), brField = $('#bitrate-field');
  var previewBtn = $('#preview-btn'), applyBtn = $('#apply-btn');
  var resultPanel = $('#result-panel'), resultName = $('#result-name'), resultSub = $('#result-sub');
  var resultStats = $('#result-stats'), resultAudio = $('#result-audio'), resultDl = $('#result-dl');

  var BANDS = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
  var PRESETS = {
    flat:     [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    vocal:    [-3, -2, -1, 1, 3, 4, 3, 2, 0, -1],
    bass:     [9, 8, 6, 4, 2, 0, -1, -2, -2, -3],
    pop:      [-2, -1, 0, 2, 4, 4, 2, 1, 0, -1],
    rock:     [5, 4, 2, 0, -1, 1, 3, 4, 4, 3],
    acoustic: [2, 3, 2, -1, -1, 1, 2, 3, 2, 1]
  };
  var sliders = BANDS.map(function (f) { return $('#eq-' + f); });
  var outs = BANDS.map(function (f) { return $('#eq-val-' + f); });

  var state = { file: null, buffer: null, blob: null, outName: '', busy: false, preset: 'flat' };
  var play = { ctx: null, src: null, filters: null, playing: false, paused: false, offset: 0, startAt: 0, raf: 0 };

  function fmtChanged() { brField.hidden = fmtSel.value !== 'mp3'; }
  fmtSel.addEventListener('change', fmtChanged);
  fmtChanged();

  function gains() { return sliders.map(function (s) { return parseFloat(s.value) || 0; }); }

  function setValLabel(i, v) {
    if (!outs[i]) return;
    outs[i].textContent = (v > 0 ? '+' : '') + v;
    outs[i].classList.toggle('is-up', v > 0);
    outs[i].classList.toggle('is-down', v < 0);
  }

  function markPreset() {
    var g = gains();
    var match = '';
    Object.keys(PRESETS).forEach(function (name) {
      if (PRESETS[name].every(function (v, i) { return v === g[i]; })) match = name;
    });
    state.preset = match;
    presetBtns.forEach(function (b) {
      b.setAttribute('aria-pressed', b.dataset.preset === match ? 'true' : 'false');
    });
  }

  function applyPreset(name) {
    var p = PRESETS[name];
    if (!p) return;
    sliders.forEach(function (s, i) { s.value = String(p[i]); setValLabel(i, p[i]); });
    markPreset();
    if (play.playing && play.filters) {
      play.filters.forEach(function (f, i) { f.gain.value = p[i]; });
    }
  }

  sliders.forEach(function (s, i) {
    s.addEventListener('input', function () {
      var v = parseFloat(s.value) || 0;
      setValLabel(i, v);
      markPreset();
      if (play.playing && play.filters && play.filters[i]) play.filters[i].gain.value = v;
    });
  });
  presetBtns.forEach(function (b) {
    b.addEventListener('click', function () { applyPreset(b.dataset.preset); });
  });

  function makeFilters(ctx, g, sr) {
    var list = [];
    var nyq = sr * 0.45;
    for (var i = 0; i < BANDS.length; i++) {
      var f = ctx.createBiquadFilter();
      f.type = 'peaking';
      f.frequency.value = Math.min(BANDS[i], nyq);
      f.Q.value = 1.4;
      f.gain.value = g[i] || 0;
      list.push(f);
    }
    return list;
  }

  function chainConnect(src, filters, dest) {
    var prev = src;
    for (var i = 0; i < filters.length; i++) { prev.connect(filters[i]); prev = filters[i]; }
    prev.connect(dest);
  }

  function renderEq(buffer, g) {
    var OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    var oc = new OAC(buffer.numberOfChannels, buffer.length, buffer.sampleRate);
    var src = oc.createBufferSource();
    src.buffer = buffer;
    var filters = makeFilters(oc, g, buffer.sampleRate);
    chainConnect(src, filters, oc.destination);
    src.start(0);
    return Promise.resolve(oc.startRendering());
  }

  /* ── 미리 듣기 (재생/일시정지/재개) ─────────────────── */
  function updatePlayUI() {
    if (previewBtn) {
      previewBtn.textContent = play.playing ? t('eq.pause') : (play.paused ? t('eq.resume') : t('eq.preview'));
    }
    if (eqState) {
      eqState.textContent = play.playing ? t('eq.state.playing') : (play.paused ? t('eq.state.paused') : t('eq.state.idle'));
      eqState.classList.toggle('is-playing', play.playing);
    }
    if (eqProgress) eqProgress.hidden = !(play.playing || play.paused);
  }

  function fmtCur(sec) { return AF.fmtTime(Math.max(0, sec), false); }
  function tick() {
    if (!play.playing || !state.buffer) return;
    var cur = play.ctx.currentTime - play.startAt;
    var dur = state.buffer.duration;
    if (cur >= dur) { finishPlay(); return; }
    if (eqTime) eqTime.textContent = fmtCur(cur) + ' / ' + fmtCur(dur);
    if (eqBar) eqBar.style.width = Math.max(0, Math.min(100, (cur / dur) * 100)).toFixed(1) + '%';
    play.raf = requestAnimationFrame(tick);
  }

  function detach() {
    if (play.src) {
      var s = play.src;
      play.src = null;
      try { s.onended = null; s.stop(); } catch (e) {}
      try { s.disconnect(); } catch (e2) {}
    }
    if (play.filters) {
      play.filters.forEach(function (f) { try { f.disconnect(); } catch (e) {} });
    }
    play.filters = null;
    if (play.raf) { cancelAnimationFrame(play.raf); play.raf = 0; }
  }

  function finishPlay() {
    detach();
    play.playing = false; play.paused = false; play.offset = 0;
    if (eqBar) eqBar.style.width = '0%';
    updatePlayUI();
  }

  function stopPreview() {
    detach();
    play.playing = false; play.paused = false; play.offset = 0;
    if (eqBar) eqBar.style.width = '0%';
    updatePlayUI();
  }

  function startAt(offset) {
    if (!state.buffer) return;
    detach();
    var ctx = AF.ctx();
    var dur = state.buffer.duration;
    if (offset >= dur - 0.02) offset = 0;
    var src = ctx.createBufferSource();
    src.buffer = state.buffer;
    var filters = makeFilters(ctx, gains(), state.buffer.sampleRate);
    chainConnect(src, filters, ctx.destination);
    play.ctx = ctx; play.src = src; play.filters = filters;
    play.playing = true; play.paused = false;
    play.startAt = ctx.currentTime - offset;
    play.offset = offset;
    src.onended = function () { if (play.src === src) finishPlay(); };
    try { src.start(0, offset); } catch (e) { try { src.start(0); } catch (e2) {} }
    updatePlayUI();
    tick();
  }

  function pausePreview() {
    if (!play.playing) return;
    var cur = Math.min(state.buffer.duration, Math.max(0, play.ctx.currentTime - play.startAt));
    detach();
    play.playing = false; play.paused = true; play.offset = cur;
    updatePlayUI();
  }

  if (previewBtn) previewBtn.addEventListener('click', function () {
    if (!state.buffer) return;
    if (play.playing) { pausePreview(); return; }
    if (play.paused) { startAt(play.offset); return; }
    startAt(0);
  });

  function handleFiles(fs) {
    var file = fs[0];
    if (!file) return;
    stopPreview();
    state.file = file; state.buffer = null; state.blob = null;
    applyBtn.disabled = true; previewBtn.disabled = true;
    resultPanel.hidden = true; eqPanel.hidden = true;
    AF.handoffReady(null, '');
    filePanel.hidden = false;
    infoType.textContent = (file.name.split('.').pop() || '').toUpperCase() || '-';
    infoSize.textContent = AF.fmtBytes(file.size);
    infoDur.textContent = '…'; infoSr.textContent = '…'; infoCh.textContent = '…';
    st(status, t('msg.decoding'), 'busy');
    AF.decodeFile(file).then(function (buf) {
      state.buffer = buf;
      infoDur.textContent = AF.fmtTime(buf.duration, true);
      infoSr.textContent = AF.fmtSr(buf.sampleRate);
      infoCh.textContent = AF.channelLabel(buf.numberOfChannels);
      eqFileName.textContent = AF.baseName(file.name);
      eqFileMeta.textContent = AF.fmtTime(buf.duration, true) + ' · ' + AF.fmtSr(buf.sampleRate) + ' · ' + AF.channelLabel(buf.numberOfChannels);
      eqPanel.hidden = false;
      applyBtn.disabled = false; previewBtn.disabled = false;
      updatePlayUI();
      st(status, '', '');
      eqPanel.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }).catch(function (e) {
      console.warn('[AudioFeather] decode failed', e);
      infoDur.textContent = '-';
      st(status, t('err.decode'), 'error');
    });
  }

  AF.bindDrop(drop, input, handleFiles);
  AF.consumeHandoff(function (file) { handleFiles([file]); });

  applyBtn.addEventListener('click', function () {
    if (!state.buffer || state.busy) return;
    stopPreview();
    state.busy = true; applyBtn.disabled = true; resultPanel.hidden = true;
    var format = fmtSel.value === 'mp3' ? 'mp3' : 'wav';
    var kbps = parseInt(brSel.value, 10) || 192;
    var g = gains();
    var outName = AF.stripExt(state.file.name) + '-eq.' + format;
    st(status, t('msg.processing'), 'busy');
    renderEq(state.buffer, g).then(function (buf) {
      return AF.encode(buf, format, kbps, function (p) {
        st(status, t('msg.encoding', Math.round(p * 100)), 'busy');
      }).then(function (blob) {
        state.blob = blob; state.outName = outName;
        AF.handoffReady(blob, outName);
        AF.download(blob, outName);
        resultPanel.hidden = false;
        resultName.textContent = outName;
        resultSub.textContent = AF.fmtTime(buf.duration, true) + ' · ' + AF.fmtSr(buf.sampleRate) + ' · ' + AF.channelLabel(buf.numberOfChannels);
        resultStats.textContent = '';
        var changed = g.filter(function (v) { return v !== 0; }).length;
        var bandTxt = changed ? t('eq.stat.bands', changed) + (state.preset ? ' · ' + t('eq.preset.' + state.preset) : ' · ' + t('eq.preset.custom')) : t('eq.stat.flat');
        [t('file.size') + ' ' + AF.fmtBytes(state.file.size) + ' → ' + AF.fmtBytes(blob.size),
         bandTxt,
         format.toUpperCase() + (format === 'mp3' ? ' · ' + kbps + ' kbps' : ' · 16-bit PCM')].forEach(function (txt) {
          var sp = document.createElement('span'); sp.textContent = txt; resultStats.appendChild(sp);
        });
        AF.setAudio(resultAudio, blob);
        st(status, t('msg.done'), 'ok');
        resultPanel.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      });
    }).catch(function (e) {
      console.warn('[AudioFeather] eq failed', e);
      st(status, e && e.message === 'mp3-unavailable' ? t('err.mp3') : t('err.encode'), 'error');
    }).then(function () {
      state.busy = false; applyBtn.disabled = !state.buffer;
    });
  });

  resultDl.addEventListener('click', function () {
    if (state.blob) AF.download(state.blob, state.outName);
  });

  window.addEventListener('beforeunload', stopPreview);

  // 초기 상태: 기본(flat) 프리셋
  applyPreset('flat');
})();
