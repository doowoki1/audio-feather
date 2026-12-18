/* 동영상 → MP3 — 동영상에서 오디오 트랙 추출 후 WAV/MP3 저장 */
(function () {
  'use strict';
  var AF = window.AF, t = AF.t;
  var $ = AF.$, st = AF.setStatus;
  var status = $('#status');
  var drop = $('#drop'), input = $('#file-input');
  var filePanel = $('#file-panel'), fileNameEl = $('#file-name'), fileSubEl = $('#file-sub');
  var infoDur = $('#info-dur'), infoSize = $('#info-size'), infoType = $('#info-type');
  var fmtSel = $('#out-format'), brSel = $('#mp3-bitrate'), brField = $('#bitrate-field');
  var applyBtn = $('#apply-btn');
  var resultPanel = $('#result-panel'), resultName = $('#result-name'), resultSub = $('#result-sub');
  var resultStats = $('#result-stats'), resultAudio = $('#result-audio'), resultDl = $('#result-dl');

  var state = { file: null, blob: null, outName: '', busy: false };

  function fmtChanged() { brField.hidden = fmtSel.value !== 'mp3'; }
  fmtSel.addEventListener('change', fmtChanged);
  fmtChanged();

  function videoMeta(file) {
    return new Promise(function (resolve) {
      var url = URL.createObjectURL(file);
      var v = document.createElement('video');
      v.preload = 'metadata';
      v.muted = true;
      var done = false;
      function fin(info) {
        if (done) return;
        done = true;
        URL.revokeObjectURL(url);
        try { v.removeAttribute('src'); v.load(); } catch (e) {}
        resolve(info);
      }
      v.onloadedmetadata = function () {
        fin({ duration: v.duration, w: v.videoWidth, h: v.videoHeight });
      };
      v.onerror = function () { fin(null); };
      setTimeout(function () { fin(null); }, 5000);
      v.src = url;
    });
  }

  function extractWithVideo(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var v = document.createElement('video');
      v.preload = 'auto';
      v.playsInline = true;
      v.style.cssText = 'position:fixed;left:-9999px;top:0;width:2px;height:2px;opacity:0;';
      document.body.appendChild(v);
      var finished = false;
      function cleanup() {
        try { v.pause(); } catch (e) {}
        try { v.remove(); } catch (e) {}
        URL.revokeObjectURL(url);
      }
      function fail(err) { if (finished) return; finished = true; cleanup(); reject(err); }
      v.onerror = function () { fail(new Error('video-error')); };
      v.onloadedmetadata = function () {
        if (typeof v.captureStream !== 'function') { fail(new Error('no-capture')); return; }
        var ac = AF.ctx();
        var dest;
        try {
          var srcNode = ac.createMediaElementSource(v);
          dest = ac.createMediaStreamDestination();
          srcNode.connect(dest);
        } catch (e) { fail(e); return; }
        var mimes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];
        var mime = window.MediaRecorder ? mimes.filter(function (m) { return MediaRecorder.isTypeSupported(m); })[0] : '';
        if (!mime) { fail(new Error('no-recorder')); return; }
        var chunks = [];
        var rec;
        try { rec = new MediaRecorder(dest.stream, { mimeType: mime }); } catch (e) { fail(e); return; }
        rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
        rec.onerror = function (e) { fail((e && e.error) || new Error('recorder')); };
        rec.onstop = function () {
          if (finished) return;
          finished = true;
          cleanup();
          var blob = new Blob(chunks, { type: mime.split(';')[0] });
          AF.readArrayBuffer(blob).then(AF.decode).then(resolve, reject);
        };
        v.onended = function () { try { rec.stop(); } catch (e) {} };
        v.currentTime = 0;
        try { rec.start(250); } catch (e) { fail(e); return; }
        var p = v.play();
        if (p && p.catch) p.catch(function () { try { rec.stop(); } catch (e) {} fail(new Error('play')); });
      };
      v.src = url;
    });
  }

  function handleFiles(fs) {
    var file = fs[0];
    if (!file) return;
    state.file = file; state.blob = null;
    resultPanel.hidden = true;
    applyBtn.disabled = true;
    filePanel.hidden = false;
    fileNameEl.textContent = AF.baseName(file.name);
    fileSubEl.textContent = AF.fmtBytes(file.size);
    infoDur.textContent = '…';
    infoSize.textContent = AF.fmtBytes(file.size);
    infoType.textContent = (file.type || file.name.split('.').pop() || '-').replace('video/', '');
    st(status, '', '');
    videoMeta(file).then(function (meta) {
      if (!meta) { infoDur.textContent = '-'; return; }
      infoDur.textContent = AF.fmtTime(meta.duration, true) + (meta.w ? ' · ' + meta.w + '×' + meta.h : '');
    });
    applyBtn.disabled = false;
  }

  AF.bindDrop(drop, input, handleFiles);
  AF.consumeHandoff(function (file) { handleFiles([file]); });

  applyBtn.addEventListener('click', function () {
    if (!state.file || state.busy) return;
    state.busy = true; applyBtn.disabled = true; resultPanel.hidden = true;
    var file = state.file;
    var format = fmtSel.value === 'mp3' ? 'mp3' : 'wav';
    var kbps = parseInt(brSel.value, 10) || 192;
    var outName = AF.stripExt(file.name) + '.' + format;
    st(status, t('v2m.extracting'), 'busy');
    AF.decodeFile(file).catch(function () {
      st(status, t('v2m.extracting'), 'busy');
      return extractWithVideo(file);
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
        [t('file.size') + ' ' + AF.fmtBytes(blob.size), format.toUpperCase() + (format === 'mp3' ? ' · ' + kbps + ' kbps' : '')].forEach(function (txt) {
          var sp = document.createElement('span'); sp.textContent = txt; resultStats.appendChild(sp);
        });
        AF.setAudio(resultAudio, blob);
        st(status, t('msg.done'), 'ok');
        resultPanel.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      });
    }).catch(function (e) {
      console.warn('[AudioFeather] video extract failed', e);
      if (e && e.message === 'mp3-unavailable') st(status, t('err.mp3'), 'error');
      else st(status, t('err.decodeVideo'), 'error');
    }).then(function () {
      state.busy = false;
      applyBtn.disabled = !state.file;
    });
  });

  resultDl.addEventListener('click', function () {
    if (state.blob) AF.download(state.blob, state.outName);
  });
})();
