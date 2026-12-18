/* 오디오 압축 — 비트레이트·모노·샘플레이트로 용량 축소
   · 파일 1개: 바로 압축·다운로드 (기존 동작 유지)
   · 파일 여러 개: 같은 설정으로 일괄 압축한 뒤 ZIP 하나로 묶어 다운로드 */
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
  var listPanel = $('#list-panel'), rowsEl = $('#batch-rows'), countEl = $('#file-count'), totalSizeEl = $('#total-size');
  var applyBtn = $('#apply-btn');
  var resultPanel = $('#result-panel'), resultName = $('#result-name'), resultSub = $('#result-sub');
  var resultCompare = $('#result-compare'), resultStats = $('#result-stats'), resultAudio = $('#result-audio'), resultDl = $('#result-dl');
  var handoffBox = $('#handoff');

  var state = { items: [], busy: false, blob: null, outName: '', seq: 0, zipName: 'audiofeather-compressed.zip' };

  function fmtChanged() { brField.hidden = fmtSel.value !== 'mp3'; }
  fmtSel.addEventListener('change', fmtChanged);
  fmtChanged();

  function typeLabel(file) {
    var ext = (file.name.split('.').pop() || '').toUpperCase();
    return ext || (file.type ? file.type.split('/')[1].toUpperCase() : '-');
  }

  function refresh() {
    if (!state.items.length) {
      filePanel.hidden = true; listPanel.hidden = true; applyBtn.disabled = true;
      if (countEl) countEl.textContent = '0';
      return;
    }
    var first = state.items[0];
    var many = state.items.length > 1;
    filePanel.hidden = false;
    fileNameEl.textContent = first.name;
    fileSubEl.textContent = AF.fmtBytes(first.size) + (many ? ' · ' + t('batch.count', state.items.length) : '');
    infoType.textContent = typeLabel(first.file);
    infoSize.textContent = AF.fmtBytes(first.size);
    infoDur.textContent = first.buffer ? AF.fmtTime(first.buffer.duration, true) : (first.error ? '-' : '…');
    infoSr.textContent = first.buffer ? AF.fmtSr(first.buffer.sampleRate) : (first.error ? '-' : '…');
    infoCh.textContent = first.buffer ? AF.channelLabel(first.buffer.numberOfChannels) : (first.error ? '-' : '…');
    listPanel.hidden = !many;
    if (countEl) countEl.textContent = String(state.items.length);
    var total = 0;
    state.items.forEach(function (it) { total += it.size; });
    if (totalSizeEl) totalSizeEl.textContent = AF.fmtBytes(total);
    var ready = state.items.filter(function (it) { return !!it.buffer; }).length;
    applyBtn.disabled = state.busy || ready === 0;
    renderRows();
  }

  function pctText(orig, now) {
    if (now <= orig) return t('comp.saved', Math.round((1 - now / orig) * 100));
    return t('comp.bigger', Math.round((now / orig - 1) * 100));
  }

  function renderRows() {
    if (!rowsEl) return;
    rowsEl.textContent = '';
    state.items.forEach(function (it, idx) {
      var row = document.createElement('div');
      row.className = 'row-item';
      row.dataset.id = String(it.id);
      var num = document.createElement('span');
      num.className = 'row-idx';
      num.textContent = String(idx + 1);
      row.appendChild(num);
      var main = document.createElement('div');
      main.className = 'row-main';
      var nm = document.createElement('div');
      nm.className = 'row-name';
      nm.textContent = it.name;
      nm.title = it.name;
      main.appendChild(nm);
      var sub = document.createElement('div');
      sub.className = 'row-sub';
      if (it.state === 'done' && it.outBlob) {
        sub.textContent = it.outName + ' · ' + AF.fmtBytes(it.size) + ' → ' + AF.fmtBytes(it.outBlob.size) + ' · ' + pctText(it.size, it.outBlob.size);
      } else if (it.state === 'encoding') {
        sub.textContent = t('msg.processing');
      } else if (it.error) {
        sub.textContent = it.error;
      } else if (!it.buffer) {
        sub.textContent = t('msg.decoding');
      } else {
        sub.textContent = AF.fmtTime(it.buffer.duration, true) + ' · ' + AF.fmtSr(it.buffer.sampleRate) + ' · ' + AF.fmtBytes(it.size);
      }
      main.appendChild(sub);
      row.appendChild(main);
      var acts = document.createElement('div');
      acts.className = 'row-actions';
      var dl = document.createElement('button');
      dl.type = 'button';
      dl.className = 'icon-btn row-dl';
      dl.textContent = '↓';
      dl.title = t('batch.dl');
      dl.setAttribute('aria-label', t('batch.dl'));
      dl.disabled = state.busy || !it.outBlob;
      dl.addEventListener('click', function () { if (it.outBlob) AF.download(it.outBlob, it.outName); });
      acts.appendChild(dl);
      var rm = document.createElement('button');
      rm.type = 'button';
      rm.className = 'icon-btn row-rm';
      rm.textContent = '✕';
      rm.title = t('batch.remove');
      rm.setAttribute('aria-label', t('batch.remove'));
      rm.disabled = state.busy;
      rm.addEventListener('click', function () {
        var pos = state.items.indexOf(it);
        if (pos >= 0) state.items.splice(pos, 1);
        if (!state.items.length) { resultPanel.hidden = true; state.blob = null; }
        refresh();
      });
      acts.appendChild(rm);
      row.appendChild(acts);
      rowsEl.appendChild(row);
    });
  }

  function clearOutputs() {
    state.items.forEach(function (it) { it.outBlob = null; it.outName = ''; if (it.state === 'done') it.state = it.buffer ? 'ready' : it.state; });
    state.blob = null; state.outName = '';
  }

  function handleFiles(fs) {
    var files = Array.prototype.slice.call(fs || []);
    if (!files.length) return;
    if (state.busy) return;
    var batchMode = files.length > 1 || state.items.length > 1;
    if (!batchMode) { state.items = []; clearOutputs(); }
    resultPanel.hidden = true;
    AF.handoffReady(null, '');
    state.blob = null;
    var added = files.map(function (f) {
      return { id: ++state.seq, file: f, name: AF.baseName(f.name), size: f.size, buffer: null, error: '', state: 'decoding', outBlob: null, outName: '' };
    });
    state.items = state.items.concat(added);
    refresh();
    st(status, state.items.length > 1 ? t('batch.decoding', 0, added.length) : t('msg.decoding'), 'busy');
    var idx = 0;
    function next() {
      if (idx >= added.length) {
        var anyErr = added.some(function (it) { return it.state === 'error'; });
        if (state.items.length === 1 && anyErr) st(status, added[0].error, 'error');
        else st(status, '');
        refresh();
        return;
      }
      var it = added[idx];
      AF.decodeFile(it.file).then(function (buf) {
        it.buffer = buf; it.state = 'ready';
      }).catch(function (e) {
        console.warn('[AudioFeather] decode failed', it.name, e);
        it.error = t('err.decode'); it.state = 'error';
      }).then(function () {
        idx++;
        if (state.items.length > 1) st(status, idx < added.length ? t('batch.decoding', idx, added.length) : '', idx < added.length ? 'busy' : '');
        refresh();
        if (idx < added.length) next();
      });
    }
    next();
  }

  AF.bindDrop(drop, input, handleFiles);
  AF.consumeHandoff(function (file) { handleFiles([file]); });

  function outOf(it, format) { return AF.stripExt(it.name) + '-compressed.' + format; }

  function settings() {
    return {
      format: fmtSel.value === 'mp3' ? 'mp3' : 'wav',
      kbps: parseInt(brSel.value, 10) || 128,
      mono: !!monoChk.checked,
      srValue: srSel.value
    };
  }

  function processItem(it, cfg) {
    var srVal = cfg.srValue === 'keep' ? it.buffer.sampleRate : parseInt(cfg.srValue, 10);
    var ch = cfg.mono ? 1 : Math.min(2, it.buffer.numberOfChannels);
    return AF.resample(it.buffer, srVal, ch).then(function (buf) {
      return AF.encode(buf, cfg.format, cfg.kbps).then(function (blob) { return { blob: blob, buffer: buf }; });
    });
  }

  function runSingle(it, cfg) {
    var outName = outOf(it, cfg.format);
    return processItem(it, cfg).then(function (res) {
      var blob = res.blob, buf = res.buffer;
      it.outBlob = blob; it.outName = outName; it.state = 'done';
      AF.handoffReady(blob, outName);
      if (handoffBox) handoffBox.hidden = false;
      AF.download(blob, outName);
      resultPanel.hidden = false;
      resultName.textContent = outName;
      resultSub.textContent = AF.fmtTime(buf.duration, true) + ' · ' + AF.fmtSr(buf.sampleRate) + ' · ' + AF.channelLabel(buf.numberOfChannels);
      var orig = it.size, now = blob.size;
      resultCompare.textContent = AF.fmtBytes(orig) + ' → ' + AF.fmtBytes(now);
      resultCompare.className = 'big-stat ' + (now <= orig ? 'ok-stat' : 'warn-stat');
      resultStats.textContent = '';
      [pctText(orig, now), cfg.format.toUpperCase() + (cfg.format === 'mp3' ? ' · ' + cfg.kbps + ' kbps' : (cfg.mono ? ' · mono' : '') + ' · ' + AF.fmtSr(buf.sampleRate))].forEach(function (txt) {
        var sp = document.createElement('span'); sp.textContent = txt; resultStats.appendChild(sp);
      });
      if (resultDl) resultDl.textContent = t('result.dl');
      AF.setAudio(resultAudio, blob);
      st(status, cfg.format === 'wav' && now > orig ? t('comp.warn') : t('msg.done'), cfg.format === 'wav' && now > orig ? 'error' : 'ok');
      resultPanel.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
  }

  function runBatch(ready, cfg) {
    var used = {};
    var entries = [];
    var failed = 0;
    var origTotal = 0, newTotal = 0;
    var idx = 0;
    function step() {
      if (idx >= ready.length) return Promise.resolve();
      var it = ready[idx];
      it.state = 'encoding'; it.error = '';
      st(status, t('batch.encoding', idx + 1, ready.length), 'busy');
      renderRows();
      return processItem(it, cfg).then(function (res) {
        var blob = res.blob;
        var nm = AF.uniqueName(outOf(it, cfg.format), used);
        it.outBlob = blob; it.outName = nm; it.state = 'done';
        entries.push({ name: nm, blob: blob });
        origTotal += it.size; newTotal += blob.size;
      }).catch(function (e) {
        console.warn('[AudioFeather] compress failed', it.name, e);
        it.error = (e && e.message === 'mp3-unavailable') ? t('err.mp3') : t('err.encode');
        it.state = 'error';
        failed++;
      }).then(function () {
        idx++;
        renderRows();
        return step();
      });
    }
    return step().then(function () {
      if (!entries.length) throw new Error('batch-empty');
      return AF.zipBlob(entries).then(function (zip) {
        AF.handoffReady(null, '');
        if (handoffBox) handoffBox.hidden = true;
        AF.download(zip, state.zipName);
        resultPanel.hidden = false;
        resultName.textContent = state.zipName;
        resultSub.textContent = t('batch.count', entries.length) + ' · ' + cfg.format.toUpperCase()
          + (cfg.format === 'mp3' ? ' · ' + cfg.kbps + ' kbps' : '') + (cfg.mono ? ' · mono' : '');
        resultCompare.textContent = AF.fmtBytes(origTotal) + ' → ' + AF.fmtBytes(newTotal);
        resultCompare.className = 'big-stat ' + (newTotal <= origTotal ? 'ok-stat' : 'warn-stat');
        resultStats.textContent = '';
        [pctText(origTotal, newTotal) + (failed ? ' · ' + t('batch.failed', failed) : ''),
         t('batch.done', entries.length) + ' · ' + t('file.size') + ' ' + AF.fmtBytes(zip.size)].forEach(function (txt) {
          var sp = document.createElement('span'); sp.textContent = txt; resultStats.appendChild(sp);
        });
        if (resultDl) resultDl.textContent = t('batch.zipDl');
        AF.clearAudio(resultAudio);
        st(status, failed ? t('batch.partial', entries.length, failed) : t('msg.done'), failed ? 'error' : 'ok');
        resultPanel.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      });
    });
  }

  applyBtn.addEventListener('click', function () {
    if (state.busy) return;
    var ready = state.items.filter(function (it) { return !!it.buffer; });
    if (!ready.length) { st(status, state.items.length ? t('batch.need') : t('err.nofile'), 'error'); return; }
    state.busy = true; applyBtn.disabled = true; resultPanel.hidden = true;
    clearOutputs();
    var cfg = settings();
    st(status, t('msg.processing'), 'busy');
    var job = ready.length === 1 ? runSingle(ready[0], cfg) : runBatch(ready, cfg);
    job.catch(function (e) {
      console.warn('[AudioFeather] compress failed', e);
      st(status, e && e.message === 'mp3-unavailable' ? t('err.mp3') : t('err.encode'), 'error');
    }).then(function () {
      state.busy = false;
      refresh();
    });
  });

  resultDl.addEventListener('click', function () {
    if (state.blob) AF.download(state.blob, state.outName);
  });
})();
