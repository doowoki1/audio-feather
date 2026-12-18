/* 오디오 압축 — 비트레이트·모노·샘플레이트로 용량 축소 */
(function () {
  'use strict';
  var AF = window.AF, t = AF.t;
  var $ = AF.$, st = AF.setStatus;
  var status = $('#status');
  var drop = $('#drop'), input = $('#file-input');
  var filePanel = $('#file-panel'), fileNameEl = $('#file-name'), fileSubEl = $('#file-sub');
  var infoType = $('#info-type'), infoSize = $('#info-size'), infoDur = $('#info-dur'), infoSr = $('#info-sr'), infoCh = $('#info-ch');
  var fmtSel = $('#out-format'), brSel = $('#mp3-bitrate'), brField = $('#bitrate-field');
  var monoChk = $('#mono'), srSel = $('#sr-select');
  var applyBtn = $('#apply-btn');
  var resultPanel = $('#result-panel'), resultName = $('#result-name'), resultSub = $('#result-sub');
  var resultCompare = $('#result-compare'), resultStats = $('#result-stats'), resultAudio = $('#result-audio'), resultDl = $('#result-dl');

  var state = { file: null, buffer: null, blob: null, outName: '', busy: false };

  function fmtChanged() { brField.hidden = fmtSel.value !== 'mp3'; }
  fmtSel.addEventListener('change', fmtChanged);
  fmtChanged();

  function handleFiles(fs) {
    var file = fs[0];
    if (!file) return;
    state.file = file; state.buffer = null; state.blob = null;
    applyBtn.disabled = true; resultPanel.hidden = true;
    filePanel.hidden = false;
    fileNameEl.textContent = AF.baseName(file.name);
    fileSubEl.textContent = AF.fmtBytes(file.size);
    infoType.textContent = (file.name.split('.').pop() || '').toUpperCase() || '-';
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
    var kbps = parseInt(brSel.value, 10) || 128;
    var mono = !!monoChk.checked;
    var srVal = srSel.value === 'keep' ? state.buffer.sampleRate : parseInt(srSel.value, 10);
    var ch = mono ? 1 : Math.min(2, state.buffer.numberOfChannels);
    var outName = AF.stripExt(state.file.name) + '-compressed.' + format;
    st(status, t('msg.processing'), 'busy');
    AF.resample(state.buffer, srVal, ch).then(function (buf) {
      return AF.encode(buf, format, kbps, function (p) {
        st(status, t('msg.encoding', Math.round(p * 100)), 'busy');
      }).then(function (blob) {
        state.blob = blob; state.outName = outName; AF.handoffReady(blob, outName);
        AF.download(blob, outName);
        resultPanel.hidden = false;
        resultName.textContent = outName;
        resultSub.textContent = AF.fmtTime(buf.duration, true) + ' · ' + AF.fmtSr(buf.sampleRate) + ' · ' + AF.channelLabel(buf.numberOfChannels);
        var orig = state.file.size, now = blob.size;
        resultCompare.textContent = AF.fmtBytes(orig) + ' → ' + AF.fmtBytes(now);
        resultCompare.className = 'big-stat ' + (now <= orig ? 'ok-stat' : 'warn-stat');
        resultStats.textContent = '';
        var diff = now <= orig
          ? t('comp.saved', Math.round((1 - now / orig) * 100))
          : t('comp.bigger', Math.round((now / orig - 1) * 100));
        [diff, format.toUpperCase() + (format === 'mp3' ? ' · ' + kbps + ' kbps' : (mono ? ' · mono' : '') + ' · ' + AF.fmtSr(buf.sampleRate))].forEach(function (txt) {
          var sp = document.createElement('span'); sp.textContent = txt; resultStats.appendChild(sp);
        });
        AF.setAudio(resultAudio, blob);
        st(status, format === 'wav' && now > orig ? t('comp.warn') : t('msg.done'), format === 'wav' && now > orig ? 'error' : 'ok');
        resultPanel.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      });
    }).catch(function (e) {
      console.warn('[AudioFeather] compress failed', e);
      st(status, e && e.message === 'mp3-unavailable' ? t('err.mp3') : t('err.encode'), 'error');
    }).then(function () {
      state.busy = false; applyBtn.disabled = !state.buffer;
    });
  });

  resultDl.addEventListener('click', function () {
    if (state.blob) AF.download(state.blob, state.outName);
  });
})();
