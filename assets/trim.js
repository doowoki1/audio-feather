/* AudioFeather — 웨이브폼 구간 선택 UI (MP3 자르기 · 벨소리 · 녹음기 공용)
   확대(1x/2x/4x/8x)와 보기 구간 이동을 지원합니다. */
(function () {
  'use strict';
  var AF = window.AF;

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

  function Trim(wrap, opts) {
    opts = opts || {};
    this.wrap = wrap;
    this.canvas = wrap.querySelector('canvas');
    this.selEl = wrap.querySelector('.wave-sel');
    this.hL = wrap.querySelector('.sel-handle-l');
    this.hR = wrap.querySelector('.sel-handle-r');
    this.cursor = wrap.querySelector('.wave-cursor');
    this.buffer = null;
    this.peaks = null;
    this.duration = 0;
    this.start = 0;
    this.end = 0;
    this.zoom = 1;
    this.viewStart = 0;
    this.drag = null;
    this.history = [];
    this._dragFrom = null;
    this.onChange = opts.onChange || function () {};
    this.onViewChange = opts.onViewChange || function () {};
    this.onHistory = opts.onHistory || function () {};
    this._bind();
    var self = this;
    if (window.ResizeObserver) {
      this._ro = new ResizeObserver(function () { self.draw(); });
      this._ro.observe(wrap);
    } else {
      window.addEventListener('resize', function () { self.draw(); });
    }
  }

  Trim.prototype.viewDur = function () {
    if (!this.duration) return 0;
    return this.duration / Math.max(1, this.zoom);
  };

  Trim.prototype.setBuffer = function (buffer) {
    this.stop();
    this.buffer = buffer;
    this.duration = buffer.duration;
    this.peaks = AF.computePeaks(buffer, 800);
    this.minSec = Math.min(0.05, Math.max(0.005, this.duration / 50));
    this.zoom = 1;
    this.viewStart = 0;
    this.start = 0;
    this.end = this.duration;
    this.history = [];
    this._dragFrom = null;
    this._historyEmit();
    this._layout();
    this.draw();
    this._emit();
    this._viewEmit();
  };

  Trim.prototype.clear = function () {
    this.stop();
    this.buffer = null;
    this.peaks = null;
    this.duration = 0;
    this.zoom = 1;
    this.viewStart = 0;
    this.start = this.end = 0;
    this.history = [];
    this._historyEmit();
  };

  /* ── 선택 구간 되돌리기(Undo) 기록 ─────────────────── */
  Trim.prototype._pushState = function (st) {
    if (!st) return;
    var last = this.history[this.history.length - 1];
    if (last && Math.abs(last.start - st.start) < 1e-4 && Math.abs(last.end - st.end) < 1e-4) return;
    this.history.push({ start: st.start, end: st.end });
    if (this.history.length > 60) this.history.shift();
    this._historyEmit();
  };
  Trim.prototype._historyEmit = function () { this.onHistory(this.history.length > 0); };
  /* 현재 선택을 되돌릴 지점으로 기록 (직접 호출용, 대부분 setSelection 이 자동 기록) */
  Trim.prototype.remember = function () { if (this.duration) this._pushState(this.get()); };
  Trim.prototype.canUndo = function () { return this.history.length > 0; };
  Trim.prototype.undo = function () {
    if (!this.history.length) return false;
    var prev = this.history.pop();
    this._noRecord = true;
    this.setSelection(prev.start, prev.end);
    this._noRecord = false;
    this._historyEmit();
    return true;
  };

  Trim.prototype.get = function () { return { start: this.start, end: this.end }; };
  Trim.prototype.getView = function () {
    return { zoom: this.zoom, viewStart: this.viewStart, viewDur: this.viewDur() };
  };

  Trim.prototype.setViewStart = function (sec) {
    if (!this.duration) return;
    var vd = this.viewDur();
    this.viewStart = clamp(sec, 0, Math.max(0, this.duration - vd));
    this._layout();
    this.draw();
    this._viewEmit();
  };

  Trim.prototype.setZoom = function (z) {
    z = clamp(Number(z) || 1, 1, 16);
    var prevZoom = this.zoom;
    if (!this.duration) { this.zoom = z; this._viewEmit(); return; }
    if (Math.abs(z - this.zoom) < 1e-6) return;
    var vd = this.duration / z;
    // 선택 구간 가운데를 중심으로 확대·축소한다. 선택이 없으면 현재 보기 중심 유지
    var selW = this.end - this.start;
    var center = selW > 0 && selW <= vd ? (this.start + this.end) / 2
      : this.viewStart + (prevZoom > 1 ? this.viewDur() / 2 : this.duration / 2);
    this.zoom = z;
    if (z <= 1) { this.viewStart = 0; }
    else { this.viewStart = clamp(center - vd / 2, 0, Math.max(0, this.duration - vd)); }
    this._layout();
    this.draw();
    this._viewEmit();
  };

  Trim.prototype.revealSelection = function () {
    if (!this.duration || this.zoom <= 1) return;
    var vd = this.viewDur();
    if (this.start < this.viewStart || this.end > this.viewStart + vd) {
      var center = (this.start + this.end) / 2;
      this.viewStart = clamp(center - vd / 2, 0, Math.max(0, this.duration - vd));
      this._layout();
      this.draw();
      this._viewEmit();
    }
  };

  Trim.prototype.setSelection = function (s, e, silent) {
    if (!this.duration) return;
    s = clamp(s, 0, this.duration);
    e = clamp(e, 0, this.duration);
    if (e < s) { var t = s; s = e; e = t; }
    if (e - s < this.minSec) {
      if (s + this.minSec <= this.duration) e = s + this.minSec;
      else { e = this.duration; s = Math.max(0, e - this.minSec); }
    }
    // 선택이 실제로 바뀌면(드래그·되돌리기 중이 아닐 때) 이전 상태를 되돌리기 기록에 남김
    var changed = Math.abs(s - this.start) > 1e-4 || Math.abs(e - this.end) > 1e-4;
    if (changed && !this._inDrag && !this._noRecord) this._pushState({ start: this.start, end: this.end });
    this.start = s;
    this.end = e;
    this.revealSelection();
    this._layout();
    this.draw();
    if (!silent) this._emit();
  };

  Trim.prototype._emit = function () {
    this._aria();
    this.onChange(this.get());
  };

  Trim.prototype._viewEmit = function () {
    this.wrap.dataset.zoom = String(this.zoom);
    this.wrap.dataset.viewStart = this.viewStart.toFixed(3);
    this.wrap.dataset.viewDur = this.viewDur().toFixed(3);
    this.onViewChange(this.getView());
  };

  Trim.prototype._aria = function () {
    if (this.hL) this.hL.setAttribute('aria-valuetext', AF.fmtTime(this.start, true));
    if (this.hR) this.hR.setAttribute('aria-valuetext', AF.fmtTime(this.end, true));
  };

  Trim.prototype._layout = function () {
    if (!this.duration) return;
    var vd = this.viewDur() || this.duration;
    var l = ((this.start - this.viewStart) / vd) * 100;
    var r = ((this.end - this.viewStart) / vd) * 100;
    var cl = Math.max(0, Math.min(100, l)), cr = Math.max(0, Math.min(100, r));
    this.selEl.style.left = cl + '%';
    this.selEl.style.width = Math.max(0, cr - cl) + '%';
    this.selEl.style.visibility = (cr - cl) > 0.01 ? 'visible' : 'hidden';
    this.wrap.dataset.selLeft = cl.toFixed(2);
    this.wrap.dataset.selWidth = Math.max(0, cr - cl).toFixed(2);
  };

  Trim.prototype.draw = function () {
    var cv = this.canvas, wrap = this.wrap;
    if (!cv) return;
    var rect = wrap.getBoundingClientRect();
    var w = Math.max(1, Math.floor(rect.width)), h = Math.max(1, Math.floor(rect.height));
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var cw = Math.round(w * dpr), ch = Math.round(h * dpr);
    if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
    var ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, cw, ch);
    if (!this.peaks) return;
    var data = this.peaks.data, b = this.peaks.buckets, max = this.peaks.max;
    var mid = ch / 2;
    var vd = this.viewDur() || this.duration;
    var vs = this.viewStart;
    var selL = this.duration ? ((this.start - vs) / vd) * cw : 0;
    var selR = this.duration ? ((this.end - vs) / vd) * cw : cw;
    var step = Math.max(1, Math.round(2 * dpr));
    var bw = Math.max(1, step - Math.max(1, Math.round(dpr)));
    for (var x = 0; x < cw; x += step) {
      var time = vs + (x / cw) * vd;
      var idx = Math.min(b - 1, Math.max(0, Math.floor((time / this.duration) * b)));
      var v = data[idx] / max;
      var amp = Math.max(1.5 * dpr, Math.pow(v, 0.72) * (ch * 0.43));
      var inSel = x >= selL - 0.5 && x <= selR + 0.5;
      ctx.fillStyle = inSel ? '#4338ca' : '#b4b1e4';
      if (inSel) {
        var g = ctx.createLinearGradient(0, 0, 0, ch);
        g.addColorStop(0, '#6d28d9');
        g.addColorStop(0.5, '#4338ca');
        g.addColorStop(1, '#6d28d9');
        ctx.fillStyle = g;
      }
      ctx.fillRect(x, mid - amp, bw, amp * 2);
    }
  };

  Trim.prototype._secFromEvent = function (clientX) {
    var rect = this.wrap.getBoundingClientRect();
    if (!rect.width || !this.duration) return 0;
    var frac = clamp((clientX - rect.left) / rect.width, 0, 1);
    return this.viewStart + frac * (this.viewDur() || this.duration);
  };

  Trim.prototype._bind = function () {
    var self = this;
    var wrap = this.wrap;

    wrap.addEventListener('pointerdown', function (e) {
      if (!self.duration) return;
      if (e.button != null && e.button !== 0) return;
      e.preventDefault();
      var t = e.target;
      // 손잡이를 잡으면 시작/끝 조절, 그 밖의 웨이브폼 드래그는 새 구간 선택
      var mode = 'new';
      if (t.closest && t.closest('.sel-handle-l')) mode = 'start';
      else if (t.closest && t.closest('.sel-handle-r')) mode = 'end';
      var pos = self._secFromEvent(e.clientX);
      self._dragFrom = self.get();
      self._inDrag = true;
      self.drag = { mode: mode, id: e.pointerId, anchor: pos };
      if (mode === 'new') {
        self.setSelection(pos, pos + self.minSec);
      }
      try { wrap.setPointerCapture(e.pointerId); } catch (err) {}
      if (t.focus && mode !== 'new') { try { t.focus({ preventScroll: true }); } catch (err2) {} }
    });

    wrap.addEventListener('pointermove', function (e) {
      var d = self.drag;
      if (!d || e.pointerId !== d.id) return;
      e.preventDefault();
      var pos = self._secFromEvent(e.clientX);
      if (d.mode === 'start') {
        self.setSelection(Math.min(pos, self.end - self.minSec), self.end);
      } else if (d.mode === 'end') {
        self.setSelection(self.start, Math.max(pos, self.start + self.minSec));
      } else {
        self.setSelection(Math.min(d.anchor, pos), Math.max(d.anchor, pos));
      }
    });

    function endDrag(e) {
      if (!self.drag || (e && e.pointerId !== self.drag.id)) return;
      self.drag = null;
      self.selEl.classList.remove('is-moving');
      self._inDrag = false;
      if (self._dragFrom) {
        var from = self._dragFrom;
        self._dragFrom = null;
        if (Math.abs(from.start - self.start) > 1e-4 || Math.abs(from.end - self.end) > 1e-4) self._pushState(from);
      }
    }
    wrap.addEventListener('pointerup', endDrag);
    wrap.addEventListener('pointercancel', endDrag);
    wrap.addEventListener('lostpointercapture', endDrag);

    wrap.addEventListener('keydown', function (e) {
      if (!self.duration) return;
      var t = e.target;
      var isL = t.classList && t.classList.contains('sel-handle-l');
      var isR = t.classList && t.classList.contains('sel-handle-r');
      var isSel = t.classList && t.classList.contains('wave-sel');
      if (!isL && !isR && !isSel) return;
      var step = e.shiftKey ? 1 : 0.1;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        var dir = e.key === 'ArrowLeft' ? -1 : 1;
        if (isL) self.setSelection(self.start + dir * step, self.end);
        else if (isR) self.setSelection(self.start, self.end + dir * step);
        else {
          var width = self.end - self.start;
          var ns = clamp(self.start + dir * step, 0, self.duration - width);
          self.setSelection(ns, ns + width);
        }
      } else if (e.key === 'Home' && (isL || isSel)) {
        e.preventDefault();
        if (isL) self.setSelection(0, self.end);
        else self.setSelection(0, self.end - self.start);
      } else if (e.key === 'End' && (isR || isSel)) {
        e.preventDefault();
        if (isR) self.setSelection(self.start, self.duration);
        else self.setSelection(self.duration - (self.end - self.start), self.duration);
      }
    });
  };

  Trim.prototype.play = function () {
    if (!this.buffer) return;
    var self = this;
    AF.playBuffer(this.buffer, {
      offset: this.start,
      duration: this.end - this.start,
      onTime: function (t) { self.setPlayhead(t); },
      onEnd: function () { self.setPlayhead(null); if (self.onPlayEnd) self.onPlayEnd(); }
    });
  };
  Trim.prototype.stop = function () {
    AF.stopBuffer();
    this.setPlayhead(null);
    if (this.onPlayEnd) this.onPlayEnd();
  };
  Trim.prototype.setPlayhead = function (sec) {
    if (!this.cursor) return;
    if (sec == null || !this.duration) { this.cursor.hidden = true; return; }
    var vd = this.viewDur() || this.duration;
    var pct = ((sec - this.viewStart) / vd) * 100;
    if (pct < 0 || pct > 100) { this.cursor.hidden = true; return; }
    this.cursor.hidden = false;
    this.cursor.style.left = clamp(pct, 0, 100) + '%';
  };

  AF.Trim = Trim;
})();
