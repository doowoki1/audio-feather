/* 오디오 합치기 — 여러 파일을 순서대로 이어 붙여 WAV/MP3 저장 */
(function () {
  'use strict';
  var AF = window.AF, t = AF.t;
  var $ = AF.$, st = AF.setStatus;
  var status = $('#status');
  var drop = $('#drop'), input = $('#file-input');
  var listPanel = $('#list-panel'), rowsEl = $('#list-rows');
  var totalEl = $('#total-dur'), countEl = $('#file-count');
  var fmtSel = $('#out-format'), brSel = $('#mp3-bitrate'), brField = $('#bitrate-field');
  var gapIn = $('#gap');
  var applyBtn = $('#apply-btn');
  var resultPanel = $('#result-panel'), resultName = $('#result-name'), resultSub = $('#result-sub');
  var resultStats = $('#result-stats'), resultAudio = $('#result-audio'), resultDl = $('#result-dl');

  var items = [];
  var seq = 0;
  var state = { blob: null, outName: '', busy: false };

  function fmtChanged() { brField.hidden = fmtSel.value !== 'mp3'; }
  fmtSel.addEventListener('change', fmtChanged);
  fmtChanged();

  function totalDuration() {
    var gap = Math.max(0, parseFloat(gapIn.value) || 0);
    var sum = 0, n = 0;
    items.forEach(function (it) { if (it.buffer) { sum += it.buffer.duration; n++; } });
    return sum + (n > 1 ? gap * (n - 1) : 0);
  }
  function refreshTotals() {
    totalEl.textContent = AF.fmtTime(totalDuration(), true);
    countEl.textContent = String(items.length);
    var ready = items.filter(function (it) { return it.buffer; }).length;
    applyBtn.disabled = state.busy || ready === 0;
    listPanel.hidden = items.length === 0;
  }

  function render() {
    rowsEl.textContent = '';
    items.forEach(function (it, idx) {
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
      if (it.error) sub.textContent = it.error;
      else if (!it.buffer) sub.textContent = t('msg.decoding');
      else sub.textContent = AF.fmtTime(it.buffer.duration, true) + ' · ' + AF.fmtSr(it.buffer.sampleRate) + ' · ' + AF.fmtBytes(it.size);
      main.appendChild(sub);
      row.appendChild(main);

      var acts = document.createElement('div');
      acts.className = 'row-actions';
      function mk(label, title, disabled, fn) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'icon-btn';
        b.textContent = label;
        b.setAttribute('aria-label', title);
        b.title = title;
        b.disabled = disabled;
        b.addEventListener('click', fn);
        return b;
      }
      acts.appendChild(mk('↑', t('joiner.up'), idx === 0 || state.busy, function () { move(idx, -1); }));
      acts.appendChild(mk('↓', t('joiner.down'), idx === items.length - 1 || state.busy, function () { move(idx, 1); }));
      acts.appendChild(mk('✕', t('joiner.remove'), state.busy, function () { remove(idx); }));
      row.appendChild(acts);
      rowsEl.appendChild(row);
    });
    refreshTotals();
  }

  function move(idx, dir) {
    var j = idx + dir;
    if (j < 0 || j >= items.length) return;
    var tmp = items[idx]; items[idx] = items[j]; items[j] = tmp;
    render();
  }
  function remove(idx) {
    items.splice(idx, 1);
    render();
  }
  gapIn.addEventListener('change', refreshTotals);

  function handleFiles(fs) {
    var added = fs.map(function (f) {
      return { id: ++seq, file: f, name: AF.baseName(f.name), size: f.size, buffer: null, error: '' };
    });
    items = items.concat(added);
    render();
    var idx = 0;
    function next() {
      if (idx >= added.length) { st(status, '', ''); refreshTotals(); return; }
      var it = added[idx];
      st(status, t('joiner.reading', idx + 1, added.length), 'busy');
      AF.decodeFile(it.file).then(function (buf) {
        it.buffer = buf;
        it.file = null;
      }).catch(function (e) {
        console.warn('[AudioFeather] decode failed', it.name, e);
        it.error = t('err.decode');
        var pos = items.indexOf(it);
        if (pos >= 0) items.splice(pos, 1);
        st(status, t('joiner.errOne', it.name), 'error');
      }).then(function () {
        idx++;
        render();
        // 마지막 오류 메시지는 유지
        if (idx < added.length) next();
        else setTimeout(function () { if (status.classList.contains('is-busy')) st(status, '', ''); }, 0);
      });
    }
    next();
  }

  AF.bindDrop(drop, input, handleFiles);
  AF.consumeHandoff(function (file) { handleFiles([file]); });

  applyBtn.addEventListener('click', function () {
    if (state.busy) return;
    var ready = items.filter(function (it) { return it.buffer; });
    if (!ready.length) { st(status, t('joiner.need'), 'error'); return; }
    state.busy = true; applyBtn.disabled = true; resultPanel.hidden = true;
    var format = fmtSel.value === 'mp3' ? 'mp3' : 'wav';
    var kbps = parseInt(brSel.value, 10) || 192;
    var gap = Math.min(60, Math.max(0, parseFloat(gapIn.value) || 0));
    var outName = AF.stripExt(ready[0].name) + '-joined.' + format;
    st(status, t('msg.processing'), 'busy');
    AF.concat(ready.map(function (it) { return it.buffer; }), gap).then(function (buf) {
      return AF.encode(buf, format, kbps, function (p) {
        st(status, t('msg.encoding', Math.round(p * 100)), 'busy');
      }).then(function (blob) {
        state.blob = blob; state.outName = outName; AF.handoffReady(blob, outName);
        AF.download(blob, outName);
        resultPanel.hidden = false;
        resultName.textContent = outName;
        resultSub.textContent = t('joiner.count') + ' ' + ready.length + ' · ' + AF.fmtTime(buf.duration, true) + ' · ' + AF.fmtSr(buf.sampleRate) + ' · ' + AF.channelLabel(buf.numberOfChannels);
        resultStats.textContent = '';
        [t('file.size') + ' ' + AF.fmtBytes(blob.size), format.toUpperCase() + (format === 'mp3' ? ' · ' + kbps + ' kbps' : '')].forEach(function (txt) {
          var sp = document.createElement('span'); sp.textContent = txt; resultStats.appendChild(sp);
        });
        AF.setAudio(resultAudio, blob);
        st(status, t('msg.done'), 'ok');
        resultPanel.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      });
    }).catch(function (e) {
      console.warn('[AudioFeather] join failed', e);
      st(status, e && e.message === 'mp3-unavailable' ? t('err.mp3') : t('err.general'), 'error');
    }).then(function () {
      state.busy = false; refreshTotals();
    });
  });

  resultDl.addEventListener('click', function () {
    if (state.blob) AF.download(state.blob, state.outName);
  });
})();
