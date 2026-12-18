/* AudioFeather — 웨이브폼 구간 선택 UI (MP3 자르기 · 녹음기 공용) */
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
    this.drag = null;
    this.onChange = opts.onChange || function () {};
    this._bind();
    var self = this;
    if (window.ResizeObserver) {
      this._ro = new ResizeObserver(function () { self.draw(); });
      this._ro.observe(wrap);
    } else {
      window.addEventListener('resize', function () { self.draw(); });
    }
  }

  Trim.prototype.setBuffer = function (buffer) {
    this.stop();
    this.buffer = buffer;
    this.duration = buffer.duration;
    this.peaks = AF.computePeaks(buffer, 800);
    this.minSec = Math.min(0.05, Math.max(0.005, this.duration / 50));
    this.start = 0;
    this.end = this.duration;
    this._layout();
    this.draw();
    this._emit();
  };

  Trim.prototype.clear = function () {
    this.stop();
    this.buffer = null;
    this.peaks = null;
    this.duration = 0;
    this.start = this.end = 0;
  };

  Trim.prototype.get = function () { return { start: this.start, end: this.end }; };

  Trim.prototype.setSelection = function (s, e, silent) {
    if (!this.duration) return;
    s = clamp(s, 0, this.duration);
    e = clamp(e, 0, this.duration);
    if (e < s) { var t = s; s = e; e = t; }
    if (e - s < this.minSec) {
      if (s + this.minSec <= this.duration) e = s + this.minSec;
      else { e = this.duration; s = Math.max(0, e - this.minSec); }
    }
    this.start = s;
    this.end = e;
    this._layout();
    this.draw();
    if (!silent) this._emit();
  };

  Trim.prototype._emit = function () {
    this._aria();
    this.onChange(this.get());
  };

  Trim.prototype._aria = function () {
    if (this.hL) this.hL.setAttribute('aria-valuetext', AF.fmtTime(this.start, true));
    if (this.hR) this.hR.setAttribute('aria-valuetext', AF.fmtTime(this.end, true));
  };

  Trim.prototype._layout = function () {
    if (!this.duration) return;
    var d = this.duration;
    var l = (this.start / d) * 100, w = ((this.end - this.start) / d) * 100;
    this.selEl.style.left = l + '%';
    this.selEl.style.width = w + '%';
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
    var selL = this.duration ? (this.start / this.duration) * cw : 0;
    var selR = this.duration ? (this.end / this.duration) * cw : cw;
    var step = Math.max(1, Math.round(2 * dpr));
    var bw = Math.max(1, step - Math.max(1, Math.round(dpr)));
    for (var x = 0; x < cw; x += step) {
      var idx = Math.min(b - 1, Math.floor((x / cw) * b));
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
    return clamp((clientX - rect.left) / rect.width, 0, 1) * this.duration;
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
    this.cursor.hidden = false;
    this.cursor.style.left = clamp((sec / this.duration) * 100, 0, 100) + '%';
  };

  AF.Trim = Trim;
})();
