/* 웹 음성 녹음기 — MediaRecorder 마이크 녹음 + 웨이브폼 자르기 + WAV/MP3 저장 */
(function () {
  'use strict';
  var AF = window.AF, t = AF.t;
  var $ = AF.$, st = AF.setStatus;
  var status = $('#status');
  var recPanel = $('#rec-panel');
  var btnStart = $('#rec-start'), btnPause = $('#rec-pause'), btnStop = $('#rec-stop'), btnAgain = $('#rec-again');
  var timerEl = $('#rec-timer'), stateEl = $('#rec-state'), stateText = $('#rec-state-text');
  var meterFill = $('#meter-fill');
  var editor = $('#editor-panel'), fileNameEl = $('#file-name'), fileMetaEl = $('#file-meta');
  var startIn = $('#start-time'), endIn = $('#end-time'), fadeIn = $('#fade-in'), fadeOut = $('#fade-out');
  var fmtSel = $('#out-format'), brSel = $('#mp3-bitrate'), brField = $('#bitrate-field');
  var selSummary = $('#sel-summary'), origDur = $('#orig-dur');
  var previewBtn = $('#preview-btn'), applyBtn = $('#apply-btn');
  var resultPanel = $('#result-panel'), resultName = $('#result-name'), resultSub = $('#result-sub');
  var resultStats = $('#result-stats'), resultAudio = $('#result-audio'), resultDl = $('#result-dl');

  var state = { buffer: null, fileName: '', blob: null, outName: '', phase: 'idle', previewing: false, busy: false };
  var rec = null, stream = null, chunks = [], recMime = '';
  var meterCtx = null, analyser = null, meterSrc = null, meterData = null, rafId = 0;
  var timerId = 0, tStart = 0, tPausedTotal = 0, tPauseStart = 0;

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

  function elapsedSec() {
    if (!tStart) return 0;
    var now = (state.phase === 'paused') ? tPauseStart : performance.now();
    return Math.max(0, (tPausedTotal + (now - tStart)) / 1000);
  }

  function setPhase(phase) {
    state.phase = phase;
    var live = phase === 'recording';
    stateEl.classList.toggle('is-live', live || phase === 'paused');
    btnStart.hidden = !(phase === 'idle' || phase === 'done');
    btnStart.disabled = false;
    btnPause.hidden = !(phase === 'recording' || phase === 'paused');
    btnPause.textContent = phase === 'paused' ? t('rec.resume') : t('rec.pause');
    btnStop.hidden = !(phase === 'recording' || phase === 'paused');
    if (btnAgain) btnAgain.hidden = true;
    if (phase === 'idle') {
      timerEl.textContent = '00:00.0';
      stateText.textContent = t('rec.idle');
      meterFill.style.width = '0%';
    } else if (phase === 'recording') {
      stateText.textContent = t('rec.recording');
    } else if (phase === 'paused') {
      stateText.textContent = t('rec.paused');
      meterFill.style.width = '0%';
    } else if (phase === 'stopping') {
      stateText.textContent = t('rec.stopping');
      meterFill.style.width = '0%';
    } else if (phase === 'done') {
      stateText.textContent = t('rec.ready');
    }
  }

  function tickTimer() {
    if (state.phase === 'recording' || state.phase === 'paused') {
      timerEl.textContent = AF.fmtTime(elapsedSec(), true);
    }
  }

  function meterLoop() {
    if (!analyser || (state.phase !== 'recording' && state.phase !== 'paused')) return;
    if (state.phase === 'recording') {
      analyser.getByteTimeDomainData(meterData);
      var sum = 0;
      for (var i = 0; i < meterData.length; i++) {
        var v = (meterData[i] - 128) / 128;
        sum += v * v;
      }
      var rms = Math.sqrt(sum / meterData.length);
      var pct = Math.max(0, Math.min(100, Math.round(rms * 420)));
      meterFill.style.width = pct + '%';
    }
    rafId = requestAnimationFrame(meterLoop);
  }

  function pickMime() {
    var list = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/ogg;codecs=opus'];
    for (var i = 0; i < list.length; i++) {
      try { if (window.MediaRecorder && MediaRecorder.isTypeSupported(list[i])) return list[i]; } catch (e) {}
    }
    return '';
  }

  function releaseStream() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    if (timerId) { clearInterval(timerId); timerId = 0; }
    try { if (meterSrc) meterSrc.disconnect(); } catch (e) {}
    try { if (analyser) analyser.disconnect(); } catch (e) {}
    meterSrc = null; analyser = null; meterData = null;
    if (stream) {
      try { stream.getTracks().forEach(function (tr) { tr.stop(); }); } catch (e) {}
      stream = null;
    }
    rec = null;
  }

  function startRecording() {
    if (state.phase === 'recording' || state.phase === 'paused') return;
    stopPreview();
    if (!window.isSecureContext && !/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) {
      st(status, t('rec.insecure'), 'error'); return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) {
      st(status, t('rec.unsupported'), 'error'); return;
    }
    chunks = [];
    resultPanel.hidden = true;
    editor.hidden = true;
    trim.clear();
    state.buffer = null; state.blob = null;
    applyBtn.disabled = true; previewBtn.disabled = true;
    st(status, '', '');
    stateText.textContent = '…';
    navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }).then(function (s) {
      stream = s;
      recMime = pickMime();
      try {
        rec = recMime ? new MediaRecorder(stream, { mimeType: recMime }) : new MediaRecorder(stream);
      } catch (e) {
        rec = new MediaRecorder(stream);
        recMime = rec.mimeType || '';
      }
      rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
      rec.onerror = function (e) {
        console.warn('[AudioFeather] recorder error', e);
        releaseStream();
        setPhase('idle');
        st(status, t('rec.disconnected'), 'error');
      };
      rec.onstop = function () { finishRecording(); };
      try {
        meterCtx = AF.ctx();
        meterSrc = meterCtx.createMediaStreamSource(stream);
        analyser = meterCtx.createAnalyser();
        analyser.fftSize = 512;
        meterSrc.connect(analyser);
        meterData = new Uint8Array(analyser.fftSize);
      } catch (e) { analyser = null; }
      tStart = performance.now(); tPausedTotal = 0; tPauseStart = 0;
      try { rec.start(250); } catch (e) {
        releaseStream(); setPhase('idle'); st(status, t('rec.unsupported'), 'error'); return;
      }
      setPhase('recording');
      timerId = setInterval(tickTimer, 100);
      tickTimer();
      if (analyser) rafId = requestAnimationFrame(meterLoop);
    }).catch(function (e) {
      console.warn('[AudioFeather] getUserMedia failed', e);
      var name = e && e.name;
      if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') st(status, t('rec.nomedia'), 'error');
      else if (name === 'SecurityError') st(status, t('rec.insecure'), 'error');
      else st(status, t('rec.denied'), 'error');
      setPhase('idle');
    });
  }

  function pauseResume() {
    if (!rec) return;
    if (state.phase === 'recording') {
      try { rec.pause(); } catch (e) { return; }
      tPauseStart = performance.now();
      setPhase('paused');
      tickTimer();
    } else if (state.phase === 'paused') {
      try { rec.resume(); } catch (e) { return; }
      tPausedTotal += performance.now() - tPauseStart;
      setPhase('recording');
      tickTimer();
    }
  }

  function stopRecording() {
    if (!rec || (state.phase !== 'recording' && state.phase !== 'paused')) return;
    tPausedTotal = elapsedSec() * 1000;
    try { rec.stop(); } catch (e) {}
    setPhase('stopping');
  }

  function stamp() {
    var d = new Date();
    function p(n) { return (n < 10 ? '0' : '') + n; }
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
  }

  function finishRecording() {
    var mime = (rec && rec.mimeType) || recMime || 'audio/webm';
    var blob = new Blob(chunks, { type: mime.split(';')[0] });
    var duration = tPausedTotal / 1000;
    releaseStream();
    if (!blob.size) {
      setPhase('idle');
      st(status, t('err.general'), 'error');
      return;
    }
    st(status, t('msg.decoding'), 'busy');
    AF.readArrayBuffer(blob).then(AF.decode).then(function (buf) {
      state.buffer = buf;
      state.fileName = 'recording-' + stamp();
      editor.hidden = false;
      resultPanel.hidden = true;
      fileNameEl.textContent = state.fileName;
      fileMetaEl.textContent = AF.fmtTime(buf.duration, true) + ' · ' + AF.fmtSr(buf.sampleRate) + ' · ' + AF.channelLabel(buf.numberOfChannels);
      trim.setBuffer(buf);
      startIn.max = buf.duration.toFixed(2); endIn.max = buf.duration.toFixed(2);
      startIn.value = '0.00'; endIn.value = buf.duration.toFixed(2);
      origDur.textContent = AF.fmtTime(buf.duration, true);
      fadeIn.value = '0'; fadeOut.value = '0';
      applyBtn.disabled = false; previewBtn.disabled = false;
      setPhase('done');
      timerEl.textContent = AF.fmtTime(buf.duration, true);
      st(status, t('rec.recorded', buf.duration.toFixed(1)), 'ok');
      editor.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }).catch(function (e) {
      console.warn('[AudioFeather] decode recording failed', e);
      setPhase('idle');
      st(status, t('err.decode'), 'error');
    });
  }

  function resetAll() {
    stopPreview();
    trim.clear();
    state.buffer = null; state.blob = null; state.fileName = ''; state.outName = '';
    editor.hidden = true; resultPanel.hidden = true;
    applyBtn.disabled = true; previewBtn.disabled = true;
    timerEl.textContent = '00:00.0';
    setPhase('idle');
    st(status, '', '');
  }

  btnStart.addEventListener('click', startRecording);
  btnPause.addEventListener('click', pauseResume);
  btnStop.addEventListener('click', stopRecording);
  if (btnAgain) btnAgain.addEventListener('click', resetAll);

  previewBtn.addEventListener('click', function () {
    if (!state.buffer) return;
    if (state.previewing) { stopPreview(); return; }
    var out = AF.slice(state.buffer, trim.start, trim.end, numInput(fadeIn, 0), numInput(fadeOut, 0));
    state.previewing = true;
    previewBtn.textContent = t('stop');
    AF.playBuffer(out, { onEnd: function () { state.previewing = false; previewBtn.textContent = t('preview.play'); } });
  });

  applyBtn.addEventListener('click', function () {
    if (!state.buffer || state.busy) return;
    if (trim.end - trim.start < 0.01) { st(status, t('cutter.errShort'), 'error'); return; }
    stopPreview();
    state.busy = true; applyBtn.disabled = true;
    var format = fmtSel.value === 'mp3' ? 'mp3' : 'wav';
    var kbps = parseInt(brSel.value, 10) || 192;
    var outName = state.fileName + '-cut.' + format;
    var outBuf = AF.slice(state.buffer, trim.start, trim.end, numInput(fadeIn, 0), numInput(fadeOut, 0));
    st(status, t('msg.processing'), 'busy');
    AF.encode(outBuf, format, kbps, function (p) {
      st(status, t('msg.encoding', Math.round(p * 100)), 'busy');
    }).then(function (blob) {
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
    }).catch(function (e) {
      console.warn('[AudioFeather] save recording failed', e);
      st(status, e && e.message === 'mp3-unavailable' ? t('err.mp3') : t('err.encode'), 'error');
    }).then(function () {
      state.busy = false; applyBtn.disabled = !state.buffer;
    });
  });

  resultDl.addEventListener('click', function () {
    if (state.blob) AF.download(state.blob, state.outName);
  });

  AF.consumeHandoff(function (file) {
    stopPreview();
    st(status, t('msg.decoding'), 'busy');
    AF.decodeFile(file).then(function (buf) {
      state.buffer = buf;
      state.fileName = AF.stripExt(file.name);
      editor.hidden = false; resultPanel.hidden = true;
      fileNameEl.textContent = state.fileName;
      fileMetaEl.textContent = AF.fmtTime(buf.duration, true) + ' · ' + AF.fmtSr(buf.sampleRate) + ' · ' + AF.channelLabel(buf.numberOfChannels);
      trim.setBuffer(buf);
      startIn.max = buf.duration.toFixed(2); endIn.max = buf.duration.toFixed(2);
      startIn.value = '0.00'; endIn.value = buf.duration.toFixed(2);
      origDur.textContent = AF.fmtTime(buf.duration, true);
      fadeIn.value = '0'; fadeOut.value = '0';
      applyBtn.disabled = false; previewBtn.disabled = false;
      setPhase('done');
      timerEl.textContent = AF.fmtTime(buf.duration, true);
      st(status, t('handoff.received'), 'ok');
      editor.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }).catch(function (e) {
      console.warn('[AudioFeather] handoff decode failed', e);
      st(status, t('err.decode'), 'error');
    });
  });

  setPhase('idle');
  applyBtn.disabled = true; previewBtn.disabled = true;
  window.addEventListener('beforeunload', function () { releaseStream(); AF.stopBuffer(); });
})();
