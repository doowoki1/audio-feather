/* 오디오 거꾸로 재생 — 버퍼 샘플을 역순으로 뒤집어 미리 듣기 · WAV/MP3 저장 */
(function () {
  'use strict';
  var AF = window.AF, t = AF.t;
  var $ = AF.$, st = AF.setStatus;
  var status = $('#status');
  var drop = $('#drop'), input = $('#file-input');
  var filePanel = $('#file-panel'), fileNameEl = $('#file-name'), fileSubEl = $('#file-sub');
  var infoDur = $('#info-dur'), infoSr = $('#info-sr'), infoCh = $('#info-ch');
  var fmtSel = $('#out-format'), brSel = $('#mp3-bitrate'), brField = $('#bitrate-field');
  var previewBtn = $('#preview-btn'), applyBtn = $('#apply-btn');
  var resultPanel = $('#result-panel'), resultName = $('#result-name'), resultSub = $('#result-sub');
  var resultStats = $('#result-stats'), resultAudio = $('#result-audio'), resultDl = $('#result-dl');

  var state = { file: null, buffer: null, reversed: null, blob: null, outName: '', previewing: false, busy: false };

  function fmtChanged() { brField.hidden = fmtSel.value !== 'mp3'; }
  fmtSel.addEventListener('change', fmtChanged);
  fmtChanged();

  function stopPreview() {
    AF.stopBuffer();
    state.previewing = false;
    previewBtn.textContent = t('preview.play');
  }

  function handleFiles(fs) {
    var file = fs[0];
    if (!file) return;
    stopPreview();
    state.file = file; state.buffer = null; state.reversed = null; state.blob = null;
    applyBtn.disabled = true; previewBtn.disabled = true;
    resultPanel.hidden = true;
    filePanel.hidden = false;
    fileNameEl.textContent = AF.baseName(file.name);
    fileSubEl.textContent = AF.fmtBytes(file.size);
    infoDur.textContent = '…'; infoSr.textContent = '…'; infoCh.textContent = '…';
    st(status, t('msg.decoding'), 'busy');
    AF.decodeFile(file).then(function (buf) {
      state.buffer = buf;
      state.reversed = AF.reverse(buf);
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

  previewBtn.addEventListener('click', function () {
    if (!state.reversed) return;
    if (state.previewing) { stopPreview(); return; }
    state.previewing = true;
    previewBtn.textContent = t('stop');
    AF.playBuffer(state.reversed, {
      onEnd: function () { state.previewing = false; previewBtn.textContent = t('preview.play'); }
    });
  });

  applyBtn.addEventListener('click', function () {
    if (!state.buffer || !state.reversed || state.busy) return;
    stopPreview();
    state.busy = true; applyBtn.disabled = true;
    var format = fmtSel.value === 'mp3' ? 'mp3' : 'wav';
    var kbps = parseInt(brSel.value, 10) || 192;
    var outName = AF.stripExt(state.file.name) + '-reversed.' + format;
    var outBuf = state.reversed;
    st(status, t('msg.processing'), 'busy');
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
        console.warn('[AudioFeather] reverse failed', e);
        st(status, e && e.message === 'mp3-unavailable' ? t('err.mp3') : t('err.encode'), 'error');
      })
      .then(function () { state.busy = false; applyBtn.disabled = false; });
  });

  resultDl.addEventListener('click', function () {
    if (state.blob) AF.download(state.blob, state.outName);
  });

  window.addEventListener('beforeunload', function () { AF.stopBuffer(); });
})();
