/* AudioFeather — 브라우저 로컬 오디오 엔진
   100% 클라이언트 처리: Web Audio API 디코딩/리샘플 + WAV 인코더 + lamejs MP3 인코더.
   모든 함수는 파일을 네트워크로 보내지 않습니다. */
(function () {
  'use strict';
  var AF = window.AF = window.AF || {};
  AF.lang = (document.documentElement.lang || 'ko').slice(0, 2);

  /* ── i18n ───────────────────────────────────────────── */
  AF.t = function (key) {
    var dict = window.AF_I18N || {};
    var cur = dict[AF.lang] || {};
    var s = cur[key];
    if (s == null) s = (dict.ko || {})[key];
    if (s == null) return key;
    if (arguments.length > 1) {
      var args = Array.prototype.slice.call(arguments, 1);
      s = s.replace(/\{(\d+)\}/g, function (m, i) { return args[i] != null ? args[i] : m; });
    }
    return s;
  };

  /* ── DOM 도우미 ─────────────────────────────────────── */
  AF.$ = function (sel, root) { return (root || document).querySelector(sel); };
  AF.$$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  AF.setStatus = function (el, msg, kind) {
    if (!el) return;
    el.textContent = msg || '';
    el.className = 'status' + (kind ? ' is-' + kind : '');
  };
  AF.setAudio = function (el, blob) {
    if (!el) return;
    if (el._afUrl) { try { URL.revokeObjectURL(el._afUrl); } catch (e) {} }
    el._afUrl = URL.createObjectURL(blob);
    el.src = el._afUrl;
    el.hidden = false;
    try { el.load(); } catch (e) {}
  };
  AF.clearAudio = function (el) {
    if (!el) return;
    if (el._afUrl) { try { URL.revokeObjectURL(el._afUrl); } catch (e) {} el._afUrl = null; }
    el.removeAttribute('src');
    el.hidden = true;
  };

  /* ── 형식 도우미 ────────────────────────────────────── */
  AF.fmtTime = function (sec, withMs) {
    if (!isFinite(sec) || sec < 0) sec = 0;
    if (withMs) {
      var tenths = Math.round(sec * 10);
      var hh = Math.floor(tenths / 36000);
      var mm = Math.floor((tenths % 36000) / 600);
      var ss = Math.floor((tenths % 600) / 10);
      var d = tenths % 10;
      var ssTxt = (ss < 10 ? '0' : '') + ss + '.' + d;
      if (hh > 0) return hh + ':' + (mm < 10 ? '0' : '') + mm + ':' + ssTxt;
      return (mm < 10 ? '0' : '') + mm + ':' + ssTxt;
    }
    var t = Math.floor(sec);
    var h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
    var st = (s < 10 ? '0' : '') + s;
    if (h > 0) return h + ':' + (m < 10 ? '0' : '') + m + ':' + st;
    return (m < 10 ? '0' : '') + m + ':' + st;
  };
  AF.fmtBytes = function (n) {
    if (!isFinite(n) || n < 0) return '-';
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(n >= 102400 ? 0 : 1) + ' KB';
    return (n / 1024 / 1024).toFixed(2) + ' MB';
  };
  AF.fmtSr = function (sr) { return (sr / 1000).toFixed(sr % 1000 === 0 ? 0 : 1) + ' kHz'; };
  AF.fmtDb = function (db) {
    if (!isFinite(db)) return '-∞ dBFS';
    return (db >= 0 ? '+' : '') + db.toFixed(1) + ' dBFS';
  };
  AF.channelLabel = function (n) {
    if (n === 1) return AF.t('ch1');
    if (n === 2) return AF.t('ch2');
    return AF.t('chn', n);
  };
  AF.baseName = function (name) { return String(name || '').replace(/^.*[\\\/]/, ''); };
  AF.stripExt = function (name) { return AF.baseName(name).replace(/\.[^.]+$/, '') || 'audio'; };
  AF.setExt = function (name, ext) { return AF.stripExt(name) + '.' + ext; };

  AF.download = function (blob, name) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = name; a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
  };

  /* ── AudioContext · 디코딩 ──────────────────────────── */
  var _ctx = null;
  AF.ctx = function () {
    if (!_ctx) {
      var C = window.AudioContext || window.webkitAudioContext;
      _ctx = new C();
    }
    if (_ctx.state === 'suspended') { try { _ctx.resume(); } catch (e) {} }
    return _ctx;
  };
  AF.readArrayBuffer = function (file) {
    return new Promise(function (res, rej) {
      var fr = new FileReader();
      fr.onload = function () { res(fr.result); };
      fr.onerror = function () { rej(fr.error || new Error('read')); };
      fr.readAsArrayBuffer(file);
    });
  };
  AF.decode = function (arrayBuffer) {
    var ctx = AF.ctx();
    var copy = arrayBuffer.slice(0);
    return new Promise(function (res, rej) {
      var p = ctx.decodeAudioData(copy, res, function (e) { rej(e || new Error('decode')); });
      if (p && typeof p.then === 'function') p.then(res, function (e) { rej(e || new Error('decode')); });
    });
  };
  AF.decodeFile = function (file) {
    return AF.readArrayBuffer(file).then(AF.decode);
  };

  /* ── AudioBuffer 조작 ───────────────────────────────── */
  AF.makeBuffer = function (channels, sampleRate) {
    var len = channels[0].length;
    var buf;
    try {
      buf = new AudioBuffer({ length: len, numberOfChannels: channels.length, sampleRate: sampleRate });
    } catch (e) {
      buf = AF.ctx().createBuffer(channels.length, len, sampleRate);
    }
    for (var c = 0; c < channels.length; c++) buf.copyToChannel(channels[c], c);
    return buf;
  };

  AF.resample = function (buffer, targetRate, targetChannels) {
    var ch = Math.max(1, Math.min(2, targetChannels || buffer.numberOfChannels));
    if (buffer.sampleRate === targetRate && buffer.numberOfChannels === ch) {
      return Promise.resolve(buffer);
    }
    var len = Math.max(1, Math.ceil(buffer.duration * targetRate));
    var OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    var oc = new OAC(ch, len, targetRate);
    var src = oc.createBufferSource();
    src.buffer = buffer;
    src.connect(oc.destination);
    src.start(0);
    return oc.startRendering();
  };

  AF.computePeaks = function (buffer, buckets) {
    buckets = Math.max(32, buckets | 0 || 600);
    var n = buffer.length;
    var peaks = new Float32Array(buckets);
    var max = 0;
    for (var c = 0; c < buffer.numberOfChannels; c++) {
      var d = buffer.getChannelData(c);
      for (var b = 0; b < buckets; b++) {
        var s = Math.floor(b * n / buckets);
        var e = Math.max(s + 1, Math.floor((b + 1) * n / buckets));
        if (e > n) e = n;
        var step = Math.max(1, Math.floor((e - s) / 80));
        var m = 0;
        for (var i = s; i < e; i += step) {
          var v = d[i] < 0 ? -d[i] : d[i];
          if (v > m) m = v;
        }
        if (m > peaks[b]) peaks[b] = m;
      }
    }
    for (var j = 0; j < buckets; j++) if (peaks[j] > max) max = peaks[j];
    return { data: peaks, max: max || 1, buckets: buckets };
  };

  /* 선택 구간 자르기 + 선형 페이드 인/아웃 */
  AF.slice = function (buffer, startSec, endSec, fadeInSec, fadeOutSec) {
    var sr = buffer.sampleRate;
    var s = Math.max(0, Math.min(buffer.length - 1, Math.floor(startSec * sr)));
    var e = Math.max(s + 1, Math.min(buffer.length, Math.round(endSec * sr)));
    var len = e - s;
    var nCh = buffer.numberOfChannels;
    var fi = Math.max(0, Math.min(len, Math.round((fadeInSec || 0) * sr)));
    var fo = Math.max(0, Math.min(len, Math.round((fadeOutSec || 0) * sr)));
    var out = [];
    for (var c = 0; c < nCh; c++) {
      var src = buffer.getChannelData(c);
      var dst = new Float32Array(len);
      for (var i = 0; i < len; i++) {
        var g = 1;
        if (fi > 0 && i < fi) g *= i / fi;
        if (fo > 0 && i >= len - fo) g *= (len - 1 - i) / fo;
        dst[i] = src[s + i] * g;
      }
      out.push(dst);
    }
    return AF.makeBuffer(out, sr);
  };

  /* 여러 버퍼 이어 붙이기 (샘플레이트·채널 통일, 사이 무음) */
  AF.concat = function (buffers, gapSec) {
    if (!buffers.length) return Promise.reject(new Error('empty'));
    var sr = 0, nCh = 1;
    buffers.forEach(function (b) {
      if (b.sampleRate > sr) sr = b.sampleRate;
      var c = Math.min(2, b.numberOfChannels);
      if (c > nCh) nCh = c;
    });
    var chain = Promise.resolve();
    var out = [];
    buffers.forEach(function (b) {
      chain = chain.then(function () {
        return AF.resample(b, sr, nCh).then(function (r) { out.push(r); });
      });
    });
    return chain.then(function () {
      var gap = Math.max(0, Math.floor((gapSec || 0) * sr));
      var total = gap * (out.length - 1);
      out.forEach(function (b) { total += b.length; });
      var chs = [];
      for (var c = 0; c < nCh; c++) chs.push(new Float32Array(total));
      var off = 0;
      out.forEach(function (b) {
        for (var c2 = 0; c2 < nCh; c2++) {
          chs[c2].set(b.getChannelData(Math.min(c2, b.numberOfChannels - 1)), off);
        }
        off += b.length + gap;
      });
      return AF.makeBuffer(chs, sr);
    });
  };

  /* ── WAV 인코더 (16비트 PCM) ────────────────────────── */
  AF.wavBlob = function (buffer) {
    var nCh = buffer.numberOfChannels, sr = buffer.sampleRate, n = buffer.length;
    var bps = 2, dataSize = n * nCh * bps;
    var ab = new ArrayBuffer(44 + dataSize);
    var dv = new DataView(ab);
    function str(o, s) { for (var i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); }
    str(0, 'RIFF'); dv.setUint32(4, 36 + dataSize, true); str(8, 'WAVE');
    str(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, nCh, true);
    dv.setUint32(24, sr, true); dv.setUint32(28, sr * nCh * bps, true); dv.setUint16(32, nCh * bps, true); dv.setUint16(34, 16, true);
    str(36, 'data'); dv.setUint32(40, dataSize, true);
    var chs = [];
    for (var c = 0; c < nCh; c++) chs.push(buffer.getChannelData(c));
    var off = 44;
    for (var i = 0; i < n; i++) {
      for (var c2 = 0; c2 < nCh; c2++) {
        var s = chs[c2][i];
        if (s > 1) s = 1; else if (s < -1) s = -1;
        dv.setInt16(off, Math.round(s < 0 ? s * 32768 : s * 32767), true);
        off += 2;
      }
    }
    return new Blob([ab], { type: 'audio/wav' });
  };

  /* ── MP3 인코더 (lamejs, 사이트 로컬 번들) ──────────── */
  function toInt16(f32) {
    var len = f32.length, out = new Int16Array(len);
    for (var i = 0; i < len; i++) {
      var s = f32[i];
      if (s > 1) s = 1; else if (s < -1) s = -1;
      out[i] = Math.round(s < 0 ? s * 32768 : s * 32767);
    }
    return out;
  }
  var MP3_RATES = [8000, 11025, 12000, 16000, 22050, 24000, 32000, 44100, 48000];
  AF.mp3Blob = function (buffer, kbps, onProgress) {
    if (typeof window.lamejs !== 'function' || !window.lamejs.Mp3Encoder) {
      return Promise.reject(new Error('mp3-unavailable'));
    }
    kbps = parseInt(kbps, 10) || 128;
    var work = (MP3_RATES.indexOf(buffer.sampleRate) >= 0)
      ? Promise.resolve(buffer)
      : AF.resample(buffer, 44100, buffer.numberOfChannels > 1 ? 2 : 1);
    return work.then(function (buf) {
      if (buf.sampleRate > 48000) return AF.resample(buf, 48000, buf.numberOfChannels);
      if (buf.sampleRate < 8000) return AF.resample(buf, 8000, buf.numberOfChannels);
      if (MP3_RATES.indexOf(buf.sampleRate) < 0) return AF.resample(buf, 44100, buf.numberOfChannels);
      return buf;
    }).then(function (buf) {
      var ch = Math.min(2, buf.numberOfChannels);
      var sr = buf.sampleRate;
      var enc = new window.lamejs.Mp3Encoder(ch, sr, kbps);
      var left = toInt16(buf.getChannelData(0));
      var right = ch === 2 ? toInt16(buf.getChannelData(1)) : null;
      var block = 1152 * 16;
      var parts = [];
      var total = left.length;
      var i = 0;
      function step() {
        var end = Math.min(total, i + block * 8);
        while (i < end) {
          var e = Math.min(total, i + block);
          var out = ch === 2
            ? enc.encodeBuffer(left.subarray(i, e), right.subarray(i, e))
            : enc.encodeBuffer(left.subarray(i, e));
          if (out.length) parts.push(new Uint8Array(out));
          i = e;
        }
        if (onProgress) onProgress(Math.min(1, i / Math.max(1, total)));
        if (i < total) { return new Promise(function (r) { setTimeout(r, 0); }).then(step); }
        var tail = enc.flush();
        if (tail.length) parts.push(new Uint8Array(tail));
        return new Blob(parts, { type: 'audio/mpeg' });
      }
      return step();
    });
  };

  AF.encode = function (buffer, format, kbps, onProgress) {
    if (format === 'mp3') return AF.mp3Blob(buffer, kbps, onProgress);
    return Promise.resolve(AF.wavBlob(buffer));
  };

  /* ── 음량: 피크 · 게인 · 노멀라이즈 · 리미터 ────────── */
  AF.peak = function (buffer) {
    var p = 0;
    for (var c = 0; c < buffer.numberOfChannels; c++) {
      var d = buffer.getChannelData(c);
      for (var i = 0; i < d.length; i++) {
        var v = d[i] < 0 ? -d[i] : d[i];
        if (v > p) p = v;
      }
    }
    return p;
  };
  AF.toDb = function (v) { return v > 1e-9 ? 20 * Math.log10(v) : -Infinity; };

  AF.processGain = function (buffer, gainDb, normalize, limiter) {
    var target = Math.pow(10, -1 / 20); // -1 dBFS
    var nCh = buffer.numberOfChannels, n = buffer.length;
    var src = [];
    for (var c = 0; c < nCh; c++) src.push(buffer.getChannelData(c));
    var peakIn = AF.peak(buffer);
    var scale;
    var normalized = normalize && peakIn > 1e-7;
    if (normalized) scale = target / peakIn;
    else scale = Math.pow(10, (gainDb || 0) / 20);
    // 노멀라이즈를 켜면 피크가 이미 -1 dBFS로 맞춰지므로 리미터를 다시 걸지 않습니다.
    var useLimiter = limiter && !normalized;
    var lim = target, knee = lim * 0.7;
    var out = [], peakOut = 0;
    for (var c2 = 0; c2 < nCh; c2++) {
      var d = src[c2], o = new Float32Array(n);
      for (var i = 0; i < n; i++) {
        var v = d[i] * scale;
        if (useLimiter) {
          var a = v < 0 ? -v : v;
          if (a > knee) {
            var s = knee + (lim - knee) * Math.tanh((a - knee) / (lim - knee));
            v = v < 0 ? -s : s;
          }
        } else {
          if (v > 1) v = 1; else if (v < -1) v = -1;
        }
        o[i] = v;
        var ao = v < 0 ? -v : v;
        if (ao > peakOut) peakOut = ao;
      }
      out.push(o);
    }
    return {
      buffer: AF.makeBuffer(out, buffer.sampleRate),
      peakInDb: AF.toDb(peakIn),
      peakOutDb: AF.toDb(peakOut),
      appliedDb: 20 * Math.log10(scale),
      scale: scale
    };
  };

  /* ── 속도 변경: 피치 유지(WSOLA) / 함께 변경 ────────── */
  function stretchChannel(input, speed, sr, onProgress) {
    var outLen = Math.max(1, Math.floor(input.length / speed));
    var frame = sr >= 32000 ? 2048 : 1024;
    var hs = frame >> 1;
    var win = new Float32Array(frame);
    for (var w = 0; w < frame; w++) win[w] = 0.5 - 0.5 * Math.cos((2 * Math.PI * w) / frame);
    var out = new Float32Array(outLen + frame);
    var ha = hs * speed;
    var maxSearch = Math.min(Math.floor(0.010 * sr), frame >> 1);
    var corrLen = Math.min(hs, Math.floor(0.012 * sr), 512);
    var limit = Math.max(0, input.length - frame);
    var nominal = 0, prev = -1, k = 0;
    function score(c, refStart, refLen) {
      var dot = 0, en = 0;
      for (var i = 0; i < refLen; i++) {
        var v = input[c + i];
        dot += v * input[refStart + i];
        en += v * v;
      }
      return dot / Math.sqrt(en + 1e-9);
    }
    function run() {
      var budget = 24;
      while (budget-- > 0 && k * hs < outLen) {
        var center = Math.round(nominal);
        var best = Math.max(0, Math.min(limit, center));
        if (prev >= 0 && limit > 0) {
          var refStart = prev + frame;
          var refLen = Math.min(corrLen, input.length - refStart);
          if (refLen > 24) {
            var lo = Math.max(0, center - maxSearch);
            var hi = Math.min(limit, center + maxSearch);
            var coarse = Math.max(1, Math.round(maxSearch / 64));
            var bestScore = -Infinity, cand;
            for (cand = lo; cand <= hi; cand += coarse) {
              var sc = score(cand, refStart, refLen);
              if (sc > bestScore) { bestScore = sc; best = cand; }
            }
            var rlo = Math.max(lo, best - coarse), rhi = Math.min(hi, best + coarse);
            for (cand = rlo; cand <= rhi; cand++) {
              var sc2 = score(cand, refStart, refLen);
              if (sc2 > bestScore) { bestScore = sc2; best = cand; }
            }
          }
        }
        var outPos = k * hs;
        var m = Math.min(frame, out.length - outPos);
        for (var i = 0; i < m; i++) out[outPos + i] += input[best + i] * win[i];
        prev = best;
        nominal = best + ha;
        k++;
      }
      if (onProgress) onProgress(Math.min(1, (k * hs) / outLen));
      if (k * hs < outLen) {
        return new Promise(function (r) { setTimeout(r, 0); }).then(run);
      }
      return out.subarray(0, outLen);
    }
    return run();
  }

  AF.stretch = function (buffer, speed, onProgress) {
    if (Math.abs(speed - 1) < 1e-3) return Promise.resolve(buffer);
    var nCh = Math.min(2, buffer.numberOfChannels);
    var outs = new Array(nCh);
    var chain = Promise.resolve();
    for (var c = 0; c < nCh; c++) {
      (function (idx) {
        var src = buffer.getChannelData(idx);
        chain = chain.then(function () {
          return stretchChannel(src, speed, buffer.sampleRate, function (p) {
            if (onProgress) onProgress((idx + p) / nCh);
          });
        }).then(function (res) { outs[idx] = res; });
      })(c);
    }
    return chain.then(function () { return AF.makeBuffer(outs, buffer.sampleRate); });
  };

  AF.changeSpeed = function (buffer, speed, preservePitch, onProgress) {
    if (Math.abs(speed - 1) < 1e-3) return Promise.resolve(buffer);
    if (preservePitch) return AF.stretch(buffer, speed, onProgress);
    var len = Math.max(1, Math.ceil(buffer.length / speed));
    var OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    var oc = new OAC(buffer.numberOfChannels, len, buffer.sampleRate);
    var src = oc.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = speed;
    src.connect(oc.destination);
    src.start(0);
    return oc.startRendering();
  };

  /* ── 파일 선택 · 드래그 · 붙여넣기 ──────────────────── */
  AF.bindDrop = function (drop, input, onFiles, opts) {
    opts = opts || {};
    if (!drop || !input) return;
    drop.addEventListener('click', function (e) {
      if (e.target && e.target.closest && e.target.closest('a,button')) return;
      input.click();
    });
    drop.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); }
    });
    input.addEventListener('change', function () {
      var fs = Array.prototype.slice.call(input.files || []);
      if (fs.length) onFiles(fs);
      input.value = '';
    });
    ['dragenter', 'dragover'].forEach(function (ev) {
      drop.addEventListener(ev, function (e) { e.preventDefault(); e.stopPropagation(); drop.classList.add('is-drag'); });
    });
    ['dragleave', 'dragend'].forEach(function (ev) {
      drop.addEventListener(ev, function (e) { e.preventDefault(); e.stopPropagation(); drop.classList.remove('is-drag'); });
    });
    drop.addEventListener('drop', function (e) {
      e.preventDefault(); e.stopPropagation(); drop.classList.remove('is-drag');
      var fs = Array.prototype.slice.call((e.dataTransfer && e.dataTransfer.files) || []);
      if (fs.length) onFiles(fs);
    });
    if (opts.paste !== false) {
      document.addEventListener('paste', function (e) {
        var t = e.target;
        if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA') && t.type !== 'file') return;
        var fs = Array.prototype.slice.call((e.clipboardData && e.clipboardData.files) || []);
        if (fs.length) { e.preventDefault(); onFiles(fs); }
      });
    }
  };

  /* ── 미리 듣기 (한 번에 하나만) ─────────────────────── */
  var _preview = { src: null };
  AF.playBuffer = function (buffer, opts) {
    opts = opts || {};
    AF.stopBuffer();
    var ctx = AF.ctx();
    var src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(ctx.destination);
    var start = Math.max(0, opts.offset || 0);
    var dur = opts.duration != null ? opts.duration : (buffer.duration - start);
    _preview.src = src;
    if (opts.onTime) {
      var t0 = ctx.currentTime, raf = 0;
      var tick = function () {
        if (_preview.src !== src) return;
        opts.onTime(start + Math.min(dur, ctx.currentTime - t0));
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    }
    src.onended = function () {
      if (_preview.src === src) {
        _preview.src = null;
        if (opts.onEnd) opts.onEnd();
      }
    };
    try { src.start(0, start, dur); } catch (e) { try { src.start(0); } catch (e2) {} }
    return src;
  };
  AF.stopBuffer = function () {
    if (_preview.src) {
      var s = _preview.src;
      _preview.src = null;
      try { s.stop(); } catch (e) {}
      try { s.disconnect(); } catch (e) {}
    }
  };

  /* ── 결과 패널 공통 갱신 ────────────────────────────── */
  AF.fillResult = function (opts) {
    // opts: {panel, name, sub, stats:[{label,value,cls}], blob, audio, dlBtn}
    if (!opts || !opts.panel) return;
    opts.panel.hidden = false;
    if (opts.nameEl) opts.nameEl.textContent = opts.name || '';
    if (opts.subEl) opts.subEl.textContent = opts.sub || '';
    if (opts.statsEl && opts.stats) {
      opts.statsEl.textContent = '';
      opts.stats.forEach(function (s) {
        var span = document.createElement('span');
        span.textContent = s.label + ' ';
        var b = document.createElement('b');
        b.textContent = s.value;
        if (s.cls) b.className = s.cls;
        span.appendChild(b);
        opts.statsEl.appendChild(span);
      });
    }
    if (opts.audio && opts.blob) AF.setAudio(opts.audio, opts.blob);
  };

  /* ── 거꾸로 재생: 샘플 역순 뒤집기 ──────────────────── */
  AF.reverse = function (buffer) {
    var nCh = buffer.numberOfChannels, n = buffer.length;
    var out = [];
    for (var c = 0; c < nCh; c++) {
      var src = buffer.getChannelData(c), dst = new Float32Array(n);
      for (var i = 0; i < n; i++) dst[i] = src[n - 1 - i];
      out.push(dst);
    }
    return AF.makeBuffer(out, buffer.sampleRate);
  };

  /* ── 중간 구간 도려내기(Cut Out): 앞 + 뒤를 짧은 크로스페이드로 연결 ── */
  AF.cutOut = function (buffer, startSec, endSec, fadeInSec, fadeOutSec) {
    var sr = buffer.sampleRate, n = buffer.length, nCh = buffer.numberOfChannels;
    var s = Math.max(0, Math.min(n, Math.floor(startSec * sr)));
    var e = Math.max(s, Math.min(n, Math.round(endSec * sr)));
    var pre = s, suf = n - e;
    if (pre + suf < 1) throw new Error('empty-result');
    var xf = Math.min(Math.round(0.01 * sr), pre, suf);
    var len = pre + suf - xf;
    var fi = Math.max(0, Math.min(len, Math.round((fadeInSec || 0) * sr)));
    var fo = Math.max(0, Math.min(len, Math.round((fadeOutSec || 0) * sr)));
    var out = [];
    for (var c = 0; c < nCh; c++) {
      var src = buffer.getChannelData(c), dst = new Float32Array(len);
      for (var i = 0; i < pre; i++) dst[i] = src[i];
      if (xf > 0) {
        for (var k = 0; k < xf; k++) {
          var a = k / xf;
          var pv = src[pre - xf + k], sv = src[e + k];
          dst[pre - xf + k] = pv * Math.cos(a * Math.PI / 2) + sv * Math.sin(a * Math.PI / 2);
        }
        for (var j = xf; j < suf; j++) dst[pre - xf + j] = src[e + j];
      } else {
        for (var j2 = 0; j2 < suf; j2++) dst[pre + j2] = src[e + j2];
      }
      for (var f = 0; f < fi; f++) dst[f] *= f / fi;
      for (var g = 0; g < fo; g++) dst[len - 1 - g] *= g / fo;
      out.push(dst);
    }
    return AF.makeBuffer(out, sr);
  };

  AF.normalize = function (buffer) {
    return AF.processGain(buffer, 0, true, false).buffer;
  };

  /* ── 무음 구간 분석 · 자동 제거 ─────────────────────── */
  AF.analyzeSilence = function (buffer, thresholdDb, minSilenceSec, padSec) {
    var sr = buffer.sampleRate, n = buffer.length, nCh = buffer.numberOfChannels;
    var frame = Math.max(1, Math.round(sr * 0.01));
    var frames = Math.ceil(n / frame);
    var silent = new Uint8Array(frames);
    for (var f = 0; f < frames; f++) {
      var s = f * frame, e = Math.min(n, s + frame);
      var sum = 0, cnt = 0;
      for (var c = 0; c < nCh; c++) {
        var d = buffer.getChannelData(c);
        for (var i = s; i < e; i += 2) { sum += d[i] * d[i]; cnt++; }
      }
      var rms = cnt ? Math.sqrt(sum / cnt) : 0;
      var db = rms > 1e-9 ? 20 * Math.log10(rms) : -Infinity;
      silent[f] = db < thresholdDb ? 1 : 0;
    }
    var runs = [];
    var startF = -1;
    for (var f2 = 0; f2 <= frames; f2++) {
      var isSil = f2 < frames ? silent[f2] : 0;
      if (isSil && startF < 0) startF = f2;
      else if (!isSil && startF >= 0) {
        var ss = startF * frame / sr;
        var ee = Math.min(n, f2 * frame) / sr;
        if (ee - ss >= minSilenceSec) runs.push({ start: ss, end: ee });
        startF = -1;
      }
    }
    var pad = Math.max(0, padSec || 0);
    var removals = [];
    runs.forEach(function (r) {
      var rs = r.start + pad, re = r.end - pad;
      if (re - rs > 0.001) removals.push({ start: rs, end: re, fullStart: r.start, fullEnd: r.end });
    });
    return { runs: runs, removals: removals, thresholdDb: thresholdDb, minSilenceSec: minSilenceSec, padSec: pad };
  };

  AF.removeSilence = function (buffer, thresholdDb, minSilenceSec, padSec, xfadeSec) {
    var an = AF.analyzeSilence(buffer, thresholdDb, minSilenceSec, padSec);
    var dur = buffer.duration;
    var kept = [], cursor = 0;
    an.removals.forEach(function (r) {
      var rs = Math.max(0, Math.min(dur, r.start));
      if (rs > cursor + 0.002) kept.push({ start: cursor, end: rs });
      cursor = Math.max(cursor, Math.min(dur, r.end));
    });
    if (cursor < dur - 0.002) kept.push({ start: cursor, end: dur });
    if (!kept.length) kept.push({ start: 0, end: Math.max(Math.min(dur, padSec || 0.05), Math.min(dur, 0.05)) || dur });
    var sr = buffer.sampleRate, nCh = buffer.numberOfChannels;
    var xf = Math.max(0, Math.round((xfadeSec || 0) * sr));
    var segs = kept.map(function (k) {
      return { s: Math.max(0, Math.floor(k.start * sr)), e: Math.min(buffer.length, Math.round(k.end * sr)) };
    }).filter(function (k) { return k.e > k.s; });
    if (!segs.length) segs = [{ s: 0, e: Math.min(buffer.length, Math.max(1, Math.round(sr * 0.05))) }];
    var pos = 0;
    segs.forEach(function (seg, i) {
      var segLen = seg.e - seg.s;
      if (i === 0) pos = segLen;
      else pos = pos + segLen - Math.min(xf, pos, segLen);
    });
    var totalLen = Math.max(1, pos);
    var out = [];
    for (var c = 0; c < nCh; c++) {
      var src = buffer.getChannelData(c);
      var dst = new Float32Array(totalLen);
      var p = 0;
      segs.forEach(function (seg, i) {
        var segLen = seg.e - seg.s;
        if (i === 0) {
          for (var j = 0; j < segLen && j < totalLen; j++) dst[j] = src[seg.s + j];
          p = Math.min(segLen, totalLen);
        } else {
          var x = Math.min(xf, p, segLen);
          for (var k = 0; k < x; k++) {
            var a = k / x;
            dst[p - x + k] = dst[p - x + k] * Math.cos(a * Math.PI / 2) + src[seg.s + k] * Math.sin(a * Math.PI / 2);
          }
          for (var j2 = x; j2 < segLen && (p - x + j2) < totalLen; j2++) dst[p - x + j2] = src[seg.s + j2];
          p = p - x + segLen;
        }
      });
      out.push(dst);
    }
    var result = AF.makeBuffer(out, sr);
    var removed = Math.max(0, dur - result.duration);
    return {
      buffer: result, analysis: an, kept: kept,
      removedSec: removed, ratio: dur > 0 ? removed / dur : 0, originalDur: dur
    };
  };

  /* ── 바이럴 오디오 이펙트 (Slowed+Reverb · Nightcore · Bass · 보컬 줄이기 · 8D) ── */
  function resampleByRate(buffer, rate) {
    var sr = buffer.sampleRate, nCh = buffer.numberOfChannels, n = buffer.length;
    var outLen = Math.max(1, Math.floor(n / rate));
    var out = [];
    for (var c = 0; c < nCh; c++) {
      var src = buffer.getChannelData(c), dst = new Float32Array(outLen);
      for (var i = 0; i < outLen; i++) {
        var pos = i * rate;
        var i0 = Math.floor(pos), frac = pos - i0;
        var a = src[Math.min(i0, n - 1)];
        var b = src[Math.min(i0 + 1, n - 1)];
        dst[i] = a + (b - a) * frac;
      }
      out.push(dst);
    }
    return AF.makeBuffer(out, sr);
  }

  function makeImpulse(sr, seconds, decay) {
    var len = Math.max(1, Math.round(sr * seconds));
    var chs = [];
    for (var c = 0; c < 2; c++) {
      var d = new Float32Array(len);
      var last = 0;
      for (var i = 0; i < len; i++) {
        var env = Math.exp(-i / len * decay);
        var noise = Math.random() * 2 - 1;
        last = last * 0.62 + noise * 0.38;
        d[i] = last * env;
      }
      chs.push(d);
    }
    return AF.makeBuffer(chs, sr);
  }

  function offlineRender(buffer, buildGraph) {
    var OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    var oc = new OAC(buffer.numberOfChannels, buffer.length, buffer.sampleRate);
    var src = oc.createBufferSource();
    src.buffer = buffer;
    buildGraph(oc, src);
    return Promise.resolve(oc.startRendering());
  }

  AF.effectPresets = ['slowed', 'nightcore', 'bass', 'vocal', '8d'];
  AF.applyEffect = function (buffer, preset) {
    if (AF.effectPresets.indexOf(preset) < 0) return Promise.reject(new Error('unknown-preset'));
    if (preset === 'vocal') {
      if (buffer.numberOfChannels < 2) return Promise.reject(new Error('stereo-only'));
      var n = buffer.length, L = buffer.getChannelData(0), R = buffer.getChannelData(1);
      var ol = new Float32Array(n), or = new Float32Array(n);
      var pk = 0;
      for (var i = 0; i < n; i++) {
        var d = (L[i] - R[i]) * 0.7071;
        ol[i] = d; or[i] = -d;
        var ad = d < 0 ? -d : d;
        if (ad > pk) pk = ad;
      }
      var vb = AF.makeBuffer([ol, or], buffer.sampleRate);
      return Promise.resolve(pk > 1e-4 ? AF.normalize(vb) : vb);
    }
    if (preset === '8d') {
      var n2 = buffer.length, ch = buffer.numberOfChannels, sr = buffer.sampleRate;
      var l2 = buffer.getChannelData(0), r2 = ch > 1 ? buffer.getChannelData(1) : l2;
      var aL = new Float32Array(n2), aR = new Float32Array(n2);
      var period = 8.0;
      for (var j = 0; j < n2; j++) {
        var mono = (l2[j] + r2[j]) * 0.5;
        var th = (j / sr) / period * Math.PI * 2;
        aL[j] = mono * Math.cos(th);
        aR[j] = mono * Math.sin(th);
      }
      var panned = AF.makeBuffer([aL, aR], sr);
      return offlineRender(panned, function (oc, src) {
        var conv = oc.createConvolver(); conv.buffer = makeImpulse(sr, 1.6, 7);
        var wet = oc.createGain(); wet.gain.value = 0.18;
        var dry = oc.createGain(); dry.gain.value = 0.92;
        src.connect(dry); dry.connect(oc.destination);
        src.connect(conv); conv.connect(wet); wet.connect(oc.destination);
        src.start(0);
      }).then(function (out) { return AF.normalize(out); });
    }
    var work;
    if (preset === 'slowed') work = Promise.resolve(resampleByRate(buffer, 0.85));
    else if (preset === 'nightcore') work = Promise.resolve(resampleByRate(buffer, 1.3));
    else work = Promise.resolve(buffer);
    return work.then(function (buf) {
      if (preset === 'slowed') {
        return offlineRender(buf, function (oc, src) {
          var lp = oc.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 7500;
          var ls = oc.createBiquadFilter(); ls.type = 'lowshelf'; ls.frequency.value = 140; ls.gain.value = 4;
          var conv = oc.createConvolver(); conv.buffer = makeImpulse(buf.sampleRate, 2.4, 6);
          var wet = oc.createGain(); wet.gain.value = 0.42;
          var dry = oc.createGain(); dry.gain.value = 0.8;
          src.connect(lp); lp.connect(ls); ls.connect(dry); dry.connect(oc.destination);
          ls.connect(conv); conv.connect(wet); wet.connect(oc.destination);
          src.start(0);
        });
      }
      if (preset === 'nightcore') {
        return offlineRender(buf, function (oc, src) {
          var hp = oc.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 30;
          var hs = oc.createBiquadFilter(); hs.type = 'highshelf'; hs.frequency.value = 3500; hs.gain.value = 4;
          src.connect(hp); hp.connect(hs); hs.connect(oc.destination);
          src.start(0);
        });
      }
      return offlineRender(buf, function (oc, src) {
        var ls = oc.createBiquadFilter(); ls.type = 'lowshelf'; ls.frequency.value = 110; ls.gain.value = 12;
        var hs = oc.createBiquadFilter(); hs.type = 'highshelf'; hs.frequency.value = 6000; hs.gain.value = 2;
        var comp = oc.createDynamicsCompressor();
        comp.threshold.value = -14; comp.ratio.value = 6; comp.attack.value = 0.004; comp.release.value = 0.12;
        src.connect(ls); ls.connect(hs); hs.connect(comp); comp.connect(oc.destination);
        src.start(0);
      });
    }).then(function (out) { return AF.normalize(out); });
  };

  /* ── M4A(AAC) — MediaRecorder가 audio/mp4를 지원할 때만 ── */
  AF.m4aMime = function () {
    if (!window.MediaRecorder || typeof MediaRecorder.isTypeSupported !== 'function') return '';
    var list = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/x-m4a'];
    for (var i = 0; i < list.length; i++) {
      try { if (MediaRecorder.isTypeSupported(list[i])) return list[i]; } catch (e) {}
    }
    return '';
  };
  AF.m4aBlob = function (buffer, onProgress) {
    var mime = AF.m4aMime();
    if (!mime) return Promise.reject(new Error('m4a-unavailable'));
    return new Promise(function (resolve, reject) {
      var ac = AF.ctx();
      var src = ac.createBufferSource();
      src.buffer = buffer;
      var dest = ac.createMediaStreamDestination();
      src.connect(dest);
      var rec;
      try { rec = new MediaRecorder(dest.stream, { mimeType: mime }); }
      catch (e) { try { rec = new MediaRecorder(dest.stream); } catch (e2) { reject(new Error('m4a-unavailable')); return; } }
      var chunks = [];
      var timer = 0;
      var done = false;
      function cleanup() {
        if (timer) clearInterval(timer);
        try { src.disconnect(); } catch (e) {}
        try { dest.disconnect(); } catch (e) {}
      }
      rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
      rec.onerror = function (e) { if (done) return; done = true; cleanup(); reject((e && e.error) || new Error('m4a')); };
      rec.onstop = function () {
        if (done) return; done = true; cleanup();
        var blob = new Blob(chunks, { type: mime.split(';')[0] });
        if (blob.size) resolve(blob); else reject(new Error('m4a'));
      };
      var t0 = ac.currentTime;
      timer = setInterval(function () {
        if (onProgress) onProgress(Math.max(0, Math.min(1, (ac.currentTime - t0) / Math.max(0.05, buffer.duration))));
      }, 150);
      src.onended = function () { try { rec.stop(); } catch (e) {} };
      try { rec.start(100); } catch (e) { done = true; cleanup(); reject(new Error('m4a-unavailable')); return; }
      try { src.start(0); } catch (e) { done = true; cleanup(); reject(new Error('m4a')); }
    });
  };

  var _afEncode = AF.encode;
  AF.encode = function (buffer, format, kbps, onProgress) {
    if (format === 'm4a') return AF.m4aBlob(buffer, onProgress);
    return _afEncode(buffer, format, kbps, onProgress);
  };

  /* ── 토스트 ─────────────────────────────────────────── */
  AF.toast = function (msg, isErr) {
    if (!msg) return;
    var el = document.getElementById('af-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'af-toast';
      el.className = 'af-toast';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.toggle('is-error', !!isErr);
    el.classList.add('is-show');
    clearTimeout(AF._toastTimer);
    AF._toastTimer = setTimeout(function () { el.classList.remove('is-show'); }, 3200);
  };

  /* ── 도구 간 바로 보내기(핸드오프) — IndexedDB(af_handoff) + sessionStorage 폴백 ── */
  var HD_DB = 'af_handoff', HD_STORE = 'files', HD_TTL = 60 * 60 * 1000, HD_MAX_FALLBACK = 4500000;
  var hdSrc = null, hdBusy = false;

  function hdOpen() {
    return new Promise(function (resolve, reject) {
      if (!window.indexedDB) { reject(new Error('no-idb')); return; }
      var req;
      try { req = window.indexedDB.open(HD_DB, 1); } catch (e) { reject(e); return; }
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(HD_STORE)) db.createObjectStore(HD_STORE, { keyPath: 'id' });
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error('idb-open')); };
      req.onblocked = function () { reject(new Error('idb-blocked')); };
    });
  }

  function hdReq(mode, run) {
    return hdOpen().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx;
        try { tx = db.transaction(HD_STORE, mode); } catch (e) { db.close(); reject(e); return; }
        var store = tx.objectStore(HD_STORE);
        var out;
        try { out = run(store); } catch (e2) { db.close(); reject(e2); return; }
        tx.oncomplete = function () { db.close(); resolve(out && out.result); };
        tx.onerror = function () { db.close(); reject(tx.error || new Error('idb-tx')); };
        tx.onabort = function () { db.close(); reject(tx.error || new Error('idb-abort')); };
      });
    });
  }

  function hdPurge() {
    var limit = Date.now() - HD_TTL;
    return hdReq('readwrite', function (store) {
      var req = store.openCursor();
      req.onsuccess = function () {
        var cur = req.result;
        if (!cur) return;
        if (!cur.value || (cur.value.at || 0) < limit) cur.delete();
        cur.continue();
      };
      return req;
    }).catch(function () {});
    try {
      for (var i = sessionStorage.length - 1; i >= 0; i--) {
        var k = sessionStorage.key(i);
        if (k && k.indexOf('af_handoff:') === 0) {
          try {
            var rec = JSON.parse(sessionStorage.getItem(k) || 'null');
            if (!rec || (rec.at || 0) < limit) sessionStorage.removeItem(k);
          } catch (e) { sessionStorage.removeItem(k); }
        }
      }
    } catch (e2) {}
  }
  hdPurge();

  function blobToDataUrl(blob) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () { resolve(String(fr.result || '')); };
      fr.onerror = function () { reject(fr.error || new Error('read')); };
      fr.readAsDataURL(blob);
    });
  }
  function dataUrlToBlob(dataUrl) {
    var parts = String(dataUrl).split(',');
    var meta = parts[0] || '';
    var mime = (meta.match(/^data:([^;]+)/) || [])[1] || 'application/octet-stream';
    var bin = atob(parts[1] || '');
    var len = bin.length, arr = new Uint8Array(len);
    for (var i = 0; i < len; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: mime });
  }

  AF.handoffPut = function (blob, name) {
    var id = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
    var rec = {
      id: id, at: Date.now(), name: name || 'audio',
      type: blob.type || 'application/octet-stream', size: blob.size, blob: blob
    };
    var idb;
    try { idb = hdReq('readwrite', function (store) { return store.put(rec); }); }
    catch (e) { idb = Promise.reject(e); }
    return idb.then(function () {
      hdPurge();
      return id;
    }).catch(function () {
      return blobToDataUrl(blob).then(function (dataUrl) {
        if (dataUrl.length > HD_MAX_FALLBACK) throw new Error('handoff-too-large');
        try {
          sessionStorage.setItem('af_handoff:' + id, JSON.stringify({
            id: id, at: Date.now(), name: rec.name, type: rec.type, dataUrl: dataUrl
          }));
        } catch (e2) { throw new Error('handoff-storage'); }
        return id;
      });
    });
  };

  AF.handoffGet = function (id) {
    if (!id) return Promise.resolve(null);
    var raw = null;
    try { raw = sessionStorage.getItem('af_handoff:' + id); } catch (e) {}
    if (raw) {
      try {
        var rec = JSON.parse(raw);
        sessionStorage.removeItem('af_handoff:' + id);
        if (rec && rec.dataUrl) return Promise.resolve({ name: rec.name, type: rec.type, blob: dataUrlToBlob(rec.dataUrl) });
      } catch (e2) {}
    }
    return hdReq('readonly', function (store) { return store.get(id); }).then(function (rec2) {
      if (!rec2 || !rec2.blob) return null;
      hdReq('readwrite', function (store) { return store.delete(id); }).catch(function () {});
      return { name: rec2.name, type: rec2.type, blob: rec2.blob };
    }).catch(function () { return null; });
  };

  AF.handoffReady = function (blob, name) {
    hdSrc = (blob && blob.size) ? { blob: blob, name: name || 'audio' } : null;
  };

  function hdInitChips() {
    AF.$$('.handoff-chip').forEach(function (a) {
      a.addEventListener('click', function (e) {
        if (!hdSrc) { e.preventDefault(); return; }
        e.preventDefault();
        if (hdBusy) return;
        hdBusy = true;
        var href = a.getAttribute('href') || '';
        AF.handoffPut(hdSrc.blob, hdSrc.name).then(function (id) {
          var sep = href.indexOf('?') >= 0 ? '&' : '?';
          window.location.href = href + sep + 'h=' + encodeURIComponent(id);
        }).catch(function (err) {
          hdBusy = false;
          console.warn('[AudioFeather] handoff failed', err);
          AF.toast(AF.t('handoff.fail'), true);
        });
      });
    });
  }
  hdInitChips();

  AF.consumeHandoff = function (onFile) {
    var id = '';
    try { id = new URLSearchParams(window.location.search).get('h') || ''; } catch (e) {}
    if (!id) return Promise.resolve(false);
    try {
      var url = new URL(window.location.href);
      url.searchParams.delete('h');
      window.history.replaceState(null, '', url.pathname + (url.search || '') + (url.hash || ''));
    } catch (e2) {}
    return AF.handoffGet(id).then(function (rec) {
      if (!rec || !rec.blob) { AF.toast(AF.t('handoff.notFound'), true); return false; }
      var file;
      try { file = new File([rec.blob], rec.name || 'audio', { type: rec.type || rec.blob.type || 'audio/wav' }); }
      catch (e3) { file = rec.blob; try { file.name = rec.name || 'audio'; } catch (e4) {} }
      onFile(file);
      AF.toast(AF.t('handoff.received'));
      return true;
    }).catch(function () {
      AF.toast(AF.t('handoff.notFound'), true);
      return false;
    });
  };

  /* ── ZIP 작성기 (STORE + CRC32, 순수 JS · 외부 라이브러리 없음) ── */
  var _crcTable = null;
  function crc32(u8) {
    if (!_crcTable) {
      _crcTable = new Uint32Array(256);
      for (var n = 0; n < 256; n++) {
        var c = n;
        for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
        _crcTable[n] = c >>> 0;
      }
    }
    var crc = 0xFFFFFFFF;
    for (var i = 0; i < u8.length; i++) crc = _crcTable[(crc ^ u8[i]) & 0xFF] ^ (crc >>> 8);
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }
  function utf8Bytes(str) {
    if (window.TextEncoder) return new TextEncoder().encode(str);
    var s = unescape(encodeURIComponent(str)), out = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }
  AF.uniqueName = function (name, used) {
    used = used || {};
    var m = String(name).match(/\.[^.]+$/);
    var ext = m ? m[0] : '';
    var base = ext ? name.slice(0, -ext.length) : name;
    var cand = name, n = 2;
    while (used[cand]) { cand = base + '-' + n + ext; n++; }
    used[cand] = true;
    return cand;
  };
  AF.zipBlob = function (entries) {
    // entries: [{name, blob}] → Promise<Blob> (STORE 방식 ZIP, UTF-8 파일 이름)
    function readOne(e) {
      if (e.blob && typeof e.blob.arrayBuffer === 'function') return e.blob.arrayBuffer();
      if (e.bytes) return Promise.resolve(e.bytes.buffer ? e.bytes.buffer.slice(e.bytes.byteOffset, e.bytes.byteOffset + e.bytes.byteLength) : e.bytes);
      return AF.readArrayBuffer(e.blob);
    }
    return Promise.all(entries.map(readOne)).then(function (bufs) {
      var now = new Date();
      var dosTime = ((now.getHours() & 31) << 11) | ((now.getMinutes() & 63) << 5) | ((now.getSeconds() >> 1) & 31);
      var dosDate = (((Math.max(1980, now.getFullYear()) - 1980) & 127) << 9) | (((now.getMonth() + 1) & 15) << 5) | (now.getDate() & 31);
      var chunks = [], central = [], offset = 0;
      entries.forEach(function (e, idx) {
        var nameBytes = utf8Bytes(e.name);
        var data = new Uint8Array(bufs[idx]);
        var crc = crc32(data);
        var lh = new Uint8Array(30 + nameBytes.length);
        var dv = new DataView(lh.buffer);
        dv.setUint32(0, 0x04034b50, true);
        dv.setUint16(4, 20, true);
        dv.setUint16(6, 0x0800, true); // UTF-8 파일 이름 플래그
        dv.setUint16(8, 0, true); // STORE
        dv.setUint16(10, dosTime, true);
        dv.setUint16(12, dosDate, true);
        dv.setUint32(14, crc, true);
        dv.setUint32(18, data.length, true);
        dv.setUint32(22, data.length, true);
        dv.setUint16(26, nameBytes.length, true);
        dv.setUint16(28, 0, true);
        lh.set(nameBytes, 30);
        chunks.push(lh, data);
        var ch = new Uint8Array(46 + nameBytes.length);
        var cv = new DataView(ch.buffer);
        cv.setUint32(0, 0x02014b50, true);
        cv.setUint16(4, 20, true);
        cv.setUint16(6, 20, true);
        cv.setUint16(8, 0x0800, true);
        cv.setUint16(10, 0, true);
        cv.setUint16(12, dosTime, true);
        cv.setUint16(14, dosDate, true);
        cv.setUint32(16, crc, true);
        cv.setUint32(20, data.length, true);
        cv.setUint32(24, data.length, true);
        cv.setUint16(28, nameBytes.length, true);
        cv.setUint16(30, 0, true);
        cv.setUint16(32, 0, true);
        cv.setUint16(34, 0, true);
        cv.setUint16(36, 0, true);
        cv.setUint32(38, 0, true);
        cv.setUint32(42, offset, true);
        ch.set(nameBytes, 46);
        central.push(ch);
        offset += lh.length + data.length;
      });
      var centralSize = 0;
      central.forEach(function (c) { centralSize += c.length; });
      var eocd = new Uint8Array(22);
      var ev = new DataView(eocd.buffer);
      ev.setUint32(0, 0x06054b50, true);
      ev.setUint16(4, 0, true);
      ev.setUint16(6, 0, true);
      ev.setUint16(8, entries.length, true);
      ev.setUint16(10, entries.length, true);
      ev.setUint32(12, centralSize, true);
      ev.setUint32(16, offset, true);
      ev.setUint16(20, 0, true);
      return new Blob(chunks.concat(central, [eocd]), { type: 'application/zip' });
    });
  };
})();
