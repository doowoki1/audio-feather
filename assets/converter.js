/* 오디오 포맷 변환 — MP3·WAV·OGG·M4A → WAV 또는 MP3 */
(function () {
  'use strict';
  var AF = window.AF, t = AF.t;
  var $ = AF.$, st = AF.setStatus;
  var status = $('#status');
  var drop = $('#drop'), input = $('#file-input');
  var filePanel = $('#file-panel'), fileNameEl = $('#file-name'), fileSubEl = $('#file-sub');
  var infoType = $('#info-type'), infoSize = $('#info-size'), infoDur = $('#info-dur'), infoSr = $('#info-sr'), infoCh = $('#info-ch');
  var fmtSel = $('#out-format'), brSel = $('#mp3-bitrate'), brField = $('#bitrate-field');
  var applyBtn = $('#apply-btn');
  var resultPanel = $('#result-panel'), resultName = $('#result-name'), resultSub = $('#result-sub');
  var resultStats = $('#result-stats'), resultAudio = $('#result-audio'), resultDl = $('#result-dl');

  var state = { file: null, buffer: null, blob: null, outName: '', busy: false };

  function fmtChanged() { brField.hidden = fmtSel.value !== 'mp3'; }
  fmtSel.addEventListener('change', fmtChanged);
  fmtChanged();

  function typeLabel(file) {
    var ext = (file.name.split('.').pop() || '').toUpperCase();
    if (file.type) {
      var sub = file.type.split('/')[1] || '';
      if (sub) return sub.toUpperCase() + (ext ? ' · ' + ext : '');
    }
    return ext || file.type || '-';
  }

  function handleFiles(fs) {
    var file = fs[0];
    if (!file) return;
    state.file = file; state.buffer = null; state.blob = null;
    applyBtn.disabled = true; resultPanel.hidden = true;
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
      applyBtn.disabled = false;
      st(status, '', '');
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
    state.busy = true; applyBtn.disabled = true; resultPanel.hidden = true;
    var format = fmtSel.value === 'mp3' ? 'mp3' : 'wav';
    var kbps = parseInt(brSel.value, 10) || 192;
    var outName = AF.setExt(state.file.name, format);
    st(status, t('msg.processing'), 'busy');
    AF.encode(state.buffer, format, kbps, function (p) {
      st(status, t('msg.encoding', Math.round(p * 100)), 'busy');
    }).then(function (blob) {
      state.blob = blob; state.outName = outName; AF.handoffReady(blob, outName);
      AF.download(blob, outName);
      resultPanel.hidden = false;
      resultName.textContent = outName;
      resultSub.textContent = AF.fmtTime(state.buffer.duration, true) + ' · ' + AF.fmtSr(state.buffer.sampleRate) + ' · ' + AF.channelLabel(state.buffer.numberOfChannels);
      resultStats.textContent = '';
      [
        t('file.size') + ' ' + AF.fmtBytes(state.file.size) + ' → ' + AF.fmtBytes(blob.size),
        format.toUpperCase() + (format === 'mp3' ? ' · ' + kbps + ' kbps' : ' · 16-bit PCM')
      ].forEach(function (txt) {
        var sp = document.createElement('span'); sp.textContent = txt; resultStats.appendChild(sp);
      });
      AF.setAudio(resultAudio, blob);
      st(status, t('msg.done'), 'ok');
      resultPanel.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }).catch(function (e) {
      console.warn('[AudioFeather] convert failed', e);
      st(status, e && e.message === 'mp3-unavailable' ? t('err.mp3') : t('err.encode'), 'error');
    }).then(function () {
      state.busy = false; applyBtn.disabled = !state.buffer;
    });
  });

  resultDl.addEventListener('click', function () {
    if (state.blob) AF.download(state.blob, state.outName);
  });
})();
