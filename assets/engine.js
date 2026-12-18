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
})();
