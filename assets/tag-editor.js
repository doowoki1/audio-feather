/* MP3 태그 편집기 — 순수 JS ID3v2 파서/라이터 (외부 라이브러리 없음)
   · ID3v2.2 / 2.3 / 2.4 태그 읽기, ID3v2.3으로 쓰기 (UTF-16 + BOM 텍스트, APIC 커버)
   · 오디오 데이터(MPEG 프레임)는 1바이트도 바꾸지 않고 그대로 복사합니다. */
(function () {
  'use strict';
  var AF = window.AF, t = AF.t;
  var $ = AF.$, st = AF.setStatus;
  var status = $('#status');
  var drop = $('#drop'), input = $('#file-input');
  var editor = $('#editor-panel'), fileNameEl = $('#file-name'), fileMetaEl = $('#file-meta');
  var fTitle = $('#tag-title'), fArtist = $('#tag-artist'), fAlbum = $('#tag-album');
  var fYear = $('#tag-year'), fTrack = $('#tag-track'), fGenre = $('#tag-genre');
  var sideSummary = $('#tag-side-summary');
  var coverBox = $('#cover-box'), coverPreview = $('#cover-preview'), coverEmpty = $('#cover-empty');
  var coverInput = $('#cover-input'), coverBtn = $('#cover-btn'), coverRemove = $('#cover-remove');
  var applyBtn = $('#apply-btn');
  var resultPanel = $('#result-panel'), resultName = $('#result-name'), resultSub = $('#result-sub');
  var resultStats = $('#result-stats'), resultAudio = $('#result-audio'), resultDl = $('#result-dl');

  var state = {
    file: null, bytes: null, tagInfo: null, audioStart: 0, audioEnd: 0,
    cover: null, previewUrl: '', blob: null, outName: '', busy: false
  };

  var FRAME_MAP = {
    TIT2: 'title', TT2: 'title', TPE1: 'artist', TP1: 'artist', TALB: 'album', TAL: 'album',
    TYER: 'year', TYE: 'year', TDRC: 'year', TRCK: 'track', TRK: 'track', TCON: 'genre', TCO: 'genre'
  };

  /* ── 텍스트 디코딩 ─────────────────────────────────── */
  function cleanText(s) {
    s = String(s || '').replace(/\u0000+$/g, '');
    if (s.indexOf('\u0000') >= 0) {
      s = s.split('\u0000').filter(function (x) { return x.length > 0; }).join(' / ');
    }
    return s.trim();
  }
  function td(label, bytes) {
    try { return new TextDecoder(label).decode(bytes); } catch (e) {}
    var s = '';
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return s;
  }
  function decodeText(bytes, enc) {
    if (!bytes || !bytes.length) return '';
    if (enc === 0) {
      var s = '';
      for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
      return cleanText(s);
    }
    if (enc === 1) {
      if (bytes.length >= 2 && bytes[0] === 0xFF && bytes[1] === 0xFE) return cleanText(td('utf-16le', bytes.subarray(2)));
      if (bytes.length >= 2 && bytes[0] === 0xFE && bytes[1] === 0xFF) return cleanText(td('utf-16be', bytes.subarray(2)));
      return cleanText(td('utf-16le', bytes));
    }
    if (enc === 2) return cleanText(td('utf-16be', bytes));
    if (enc === 3) return cleanText(td('utf-8', bytes));
    return cleanText(td('latin1', bytes));
  }
  function decodeTextFrame(payload) {
    if (!payload || !payload.length) return '';
    return decodeText(payload.subarray(1), payload[0]);
  }

  function deUnsync(u8) {
    var out = new Uint8Array(u8.length), j = 0;
    for (var i = 0; i < u8.length; i++) {
      out[j++] = u8[i];
      if (u8[i] === 0xFF && i + 1 < u8.length && u8[i + 1] === 0x00) i++;
    }
    return out.subarray(0, j);
  }

  function parseAPIC(bytes, isPIC) {
    if (!bytes || bytes.length < 5) return null;
    var enc = bytes[0], p = 1, mime;
    if (isPIC) {
      var fmt = String.fromCharCode(bytes[1], bytes[2], bytes[3]).toLowerCase();
      mime = fmt === 'png' ? 'image/png' : 'image/jpeg';
      p = 4;
    } else {
      var start = p;
      while (p < bytes.length && bytes[p] !== 0) p++;
      mime = td('latin1', bytes.subarray(start, p)).toLowerCase();
      p++;
    }
    if (p >= bytes.length) return null;
    var ptype = bytes[p]; p++;
    if (enc === 1 || enc === 2) {
      while (p + 1 < bytes.length && !(bytes[p] === 0 && bytes[p + 1] === 0)) p += 2;
      p += 2;
    } else {
      while (p < bytes.length && bytes[p] !== 0) p++;
      p += 1;
    }
    if (p >= bytes.length) return null;
    var data = bytes.subarray(p);
    if (!data.length) return null;
    if (mime !== 'image/png' && mime !== 'image/jpeg') {
      if (data[0] === 0x89 && data[1] === 0x50) mime = 'image/png';
      else mime = 'image/jpeg';
    }
    return { mime: mime, type: ptype, data: new Uint8Array(data) };
  }

  function parseID3(u8) {
    var res = { present: false, size: 0, tags: {}, cover: null, version: '' };
    if (u8.length < 10 || u8[0] !== 0x49 || u8[1] !== 0x44 || u8[2] !== 0x33) return res;
    var verMajor = u8[3], verMinor = u8[4], flags = u8[5];
    if (verMajor === 0xFF || verMinor === 0xFF) return res;
    var size = ((u8[6] & 0x7f) << 21) | ((u8[7] & 0x7f) << 14) | ((u8[8] & 0x7f) << 7) | (u8[9] & 0x7f);
    var total = 10 + size + ((verMajor === 4 && (flags & 0x10)) ? 10 : 0);
    if (total > u8.length) total = u8.length;
    res.present = true;
    res.size = total;
    res.version = '2.' + verMajor + '.' + verMinor;
    if (verMajor < 2 || verMajor > 4) return res;
    var body = u8.subarray(10, Math.min(u8.length, 10 + size));
    if (flags & 0x80) body = deUnsync(body);
    var pos = 0;
    if (flags & 0x40) { // 확장 헤더
      if (body.length < 4) return res;
      if (verMajor === 4) {
        var eh = ((body[0] & 0x7f) << 21) | ((body[1] & 0x7f) << 14) | ((body[2] & 0x7f) << 7) | (body[3] & 0x7f);
        pos += eh;
      } else {
        var eh3 = ((body[0] << 24) | (body[1] << 16) | (body[2] << 8) | body[3]) >>> 0;
        pos += 4 + eh3;
      }
    }
    var idLen = verMajor === 2 ? 3 : 4;
    var hdrLen = idLen + (verMajor === 2 ? 3 : 6);
    while (pos + hdrLen <= body.length) {
      var id = '';
      for (var i = 0; i < idLen; i++) id += String.fromCharCode(body[pos + i]);
      if (!/^[A-Z0-9]+$/.test(id)) break;
      var fsize;
      if (verMajor === 2) {
        fsize = (body[pos + 3] << 16) | (body[pos + 4] << 8) | body[pos + 5];
      } else if (verMajor === 4) {
        fsize = ((body[pos + 4] & 0x7f) << 21) | ((body[pos + 5] & 0x7f) << 14) | ((body[pos + 6] & 0x7f) << 7) | (body[pos + 7] & 0x7f);
      } else {
        fsize = ((body[pos + 4] << 24) | (body[pos + 5] << 16) | (body[pos + 6] << 8) | body[pos + 7]) >>> 0;
      }
      if (fsize <= 0 || pos + hdrLen + fsize > body.length) break;
      var payload = body.subarray(pos + hdrLen, pos + hdrLen + fsize);
      var flags16 = verMajor === 2 ? 0 : ((body[pos + 8] << 8) | body[pos + 9]);
      pos += hdrLen + fsize;
      var bytes = payload;
      if (verMajor === 3) {
        if (flags16 & 0x00C0) continue; // 압축·암호화 프레임 건너뜀
        if (flags16 & 0x0020) bytes = bytes.subarray(1);
      } else if (verMajor === 4) {
        if (flags16 & 0x000C) continue; // 압축·암호화
        var skip = 0;
        if (flags16 & 0x0040) skip += 1;
        if (flags16 & 0x0001) skip += 4;
        if (skip) bytes = bytes.subarray(skip);
        if (flags16 & 0x0002) bytes = deUnsync(bytes);
      }
      if (id === 'APIC') {
        var ap = parseAPIC(bytes, false);
        if (ap && (!res.cover || ap.type === 3)) res.cover = ap;
      } else if (id === 'PIC') {
        var pp = parseAPIC(bytes, true);
        if (pp && (!res.cover || pp.type === 3)) res.cover = pp;
      } else if (FRAME_MAP[id]) {
        var key = FRAME_MAP[id];
        if (!res.tags[key]) {
          var val = decodeTextFrame(bytes);
          if (key === 'year' && val.length > 4) {
            var ym = val.match(/\d{4}/);
            if (ym) val = ym[0];
          }
          res.tags[key] = val;
        }
      }
    }
    return res;
  }

  var BR_MPEG1_L3 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
  var BR_MPEG1_L2 = [0, 32, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384];
  var BR_MPEG1_L1 = [0, 32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448];
  var BR_MPEG2_L3 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
  var BR_MPEG2_L2 = [0, 8, 16, 24, 32, 48, 56, 64, 80, 96, 112, 128, 144, 160];
  var BR_MPEG2_L1 = [0, 32, 48, 56, 64, 80, 96, 112, 128, 144, 160, 176, 192, 224, 256];
  var SR_TABLE = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };

  function frameAt(u8, i) {
    if (i + 4 > u8.length) return null;
    if (u8[i] !== 0xFF || (u8[i + 1] & 0xE0) !== 0xE0) return null;
    var ver = (u8[i + 1] >> 3) & 3;      // 3=MPEG1, 2=MPEG2, 0=MPEG2.5, 1=reserved
    var layer = (u8[i + 1] >> 1) & 3;    // 3=L1, 2=L2, 1=L3, 0=reserved
    var bri = (u8[i + 2] >> 4) & 0xF;
    var sri = (u8[i + 2] >> 2) & 3;
    var pad = (u8[i + 2] >> 1) & 1;
    if (ver === 1 || layer === 0 || bri === 0 || bri === 15 || sri === 3) return null;
    var sr = SR_TABLE[ver][sri];
    var mpeg1 = ver === 3;
    var br;
    if (mpeg1) br = layer === 3 ? BR_MPEG1_L1[bri] : (layer === 2 ? BR_MPEG1_L2[bri] : BR_MPEG1_L3[bri]);
    else br = layer === 3 ? BR_MPEG2_L1[bri] : (layer === 2 ? BR_MPEG2_L2[bri] : BR_MPEG2_L3[bri]);
    if (!br) return null;
    var len;
    if (layer === 3) len = Math.floor(12 * br * 1000 / sr + pad) * 4;         // Layer 1
    else if (layer === 2) len = Math.floor(144 * br * 1000 / sr) + pad;      // Layer 2
    else len = Math.floor((mpeg1 ? 144 : 72) * br * 1000 / sr) + pad;         // Layer 3
    if (len < 24) return null;
    return { len: len };
  }

  /* 실제 MPEG 오디오 프레임이 두 개 이상 연속으로 이어지는지 확인 (WAV 등 오탐 방지) */
  function findFirstSync(u8, from) {
    var lim = Math.min(u8.length - 4, from + 16384);
    for (var i = from; i <= lim; i++) {
      var f1 = frameAt(u8, i);
      if (!f1) continue;
      var n1 = i + f1.len;
      var f2 = frameAt(u8, n1);
      if (f2) {
        if (n1 + f2.len >= u8.length) return true;
        if (frameAt(u8, n1 + f2.len)) return true;
      }
      if (n1 + 1 <= u8.length - 4 && frameAt(u8, n1 + 1)) return true; // 첫 프레임 뒤 1바이트 패딩 여유
    }
    return false;
  }

  /* ── ID3v2.3 쓰기 ──────────────────────────────────── */
  function syncSafe(n) { return [(n >>> 21) & 0x7f, (n >>> 14) & 0x7f, (n >>> 7) & 0x7f, n & 0x7f]; }

  function utf16leBytes(str) {
    var out = new Uint8Array(str.length * 2);
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      out[i * 2] = c & 0xff;
      out[i * 2 + 1] = (c >>> 8) & 0xff;
    }
    return out;
  }
  function makeFrame(id, payload) {
    var out = new Uint8Array(10 + payload.length);
    for (var i = 0; i < 4; i++) out[i] = id.charCodeAt(i);
    var sz = payload.length;
    out[4] = (sz >>> 24) & 0xff; out[5] = (sz >>> 16) & 0xff; out[6] = (sz >>> 8) & 0xff; out[7] = sz & 0xff;
    out[8] = 0; out[9] = 0;
    out.set(payload, 10);
    return out;
  }
  function textFrame(id, text) {
    var body = utf16leBytes(String(text));
    var payload = new Uint8Array(3 + body.length);
    payload[0] = 1; // UTF-16 with BOM
    payload[1] = 0xFF; payload[2] = 0xFE;
    payload.set(body, 3);
    return makeFrame(id, payload);
  }
  function apicFrame(cover) {
    var mime = (cover.mime || 'image/jpeg').toLowerCase();
    var mlen = mime.length;
    var data = cover.data;
    var payload = new Uint8Array(1 + mlen + 1 + 1 + 1 + data.length);
    var p = 0;
    payload[p++] = 0; // ISO-8859-1
    for (var i = 0; i < mlen; i++) payload[p++] = mime.charCodeAt(i) & 0x7f;
    payload[p++] = 0;
    payload[p++] = cover.type || 3;
    payload[p++] = 0; // description 없음
    payload.set(data, p);
    return makeFrame('APIC', payload);
  }
  function buildID3(fields, cover) {
    var frames = [];
    [['title', 'TIT2'], ['artist', 'TPE1'], ['album', 'TALB'], ['year', 'TYER'], ['track', 'TRCK'], ['genre', 'TCON']].forEach(function (pair) {
      var val = (fields[pair[0]] || '').trim();
      if (val) frames.push(textFrame(pair[1], val));
    });
    if (cover && cover.data && cover.data.length) frames.push(apicFrame(cover));
    if (!frames.length) return new Uint8Array(0);
    var total = 0;
    frames.forEach(function (f) { total += f.length; });
    var tag = new Uint8Array(10 + total);
    tag[0] = 0x49; tag[1] = 0x44; tag[2] = 0x33; // ID3
    tag[3] = 3; tag[4] = 0; // v2.3.0
    tag[5] = 0; // flags
    var ss = syncSafe(total);
    tag[6] = ss[0]; tag[7] = ss[1]; tag[8] = ss[2]; tag[9] = ss[3];
    var off = 10;
    frames.forEach(function (f) { tag.set(f, off); off += f.length; });
    return tag;
  }

  /* ── UI ────────────────────────────────────────────── */
  function setPreview(cover) {
    if (state.previewUrl) { try { URL.revokeObjectURL(state.previewUrl); } catch (e) {} state.previewUrl = ''; }
    if (cover && cover.data && cover.data.length) {
      var blob = new Blob([cover.data], { type: cover.mime || 'image/jpeg' });
      state.previewUrl = URL.createObjectURL(blob);
      coverPreview.src = state.previewUrl;
      coverPreview.hidden = false;
      if (coverEmpty) coverEmpty.hidden = true;
      if (coverRemove) coverRemove.hidden = false;
      if (coverBtn) coverBtn.textContent = t('tag.cover.change');
    } else {
      coverPreview.removeAttribute('src');
      coverPreview.hidden = true;
      if (coverEmpty) coverEmpty.hidden = false;
      if (coverRemove) coverRemove.hidden = true;
      if (coverBtn) coverBtn.textContent = t('tag.cover.pick');
    }
  }

  function updateSide(info) {
    if (!sideSummary) return;
    if (!info) { sideSummary.textContent = t('tag.sideSummary'); return; }
    var ver = info.present ? info.version : t('tag.side.none');
    var cov = (state.cover && state.cover.data && state.cover.data.length) ? t('tag.stat.coverYes') : t('tag.stat.coverNo');
    sideSummary.textContent = t('tag.side.loaded', ver, cov);
  }

  function fillFields(tags) {
    fTitle.value = tags.title || '';
    fArtist.value = tags.artist || '';
    fAlbum.value = tags.album || '';
    fYear.value = tags.year || '';
    fTrack.value = tags.track || '';
    fGenre.value = tags.genre || '';
  }

  function readFields() {
    return {
      title: fTitle.value, artist: fArtist.value, album: fAlbum.value,
      year: fYear.value, track: fTrack.value, genre: fGenre.value
    };
  }

  function handleFiles(fs) {
    var file = fs[0];
    if (!file) return;
    state.file = file; state.bytes = null; state.tagInfo = null; state.blob = null; state.outName = '';
    state.cover = null;
    applyBtn.disabled = true;
    editor.hidden = true; resultPanel.hidden = true;
    AF.handoffReady(null, '');
    st(status, t('tag.msg.reading'), 'busy');
    AF.readArrayBuffer(file).then(function (ab) {
      var u8 = new Uint8Array(ab);
      var info = parseID3(u8);
      var audioStart = info.present ? info.size : 0;
      if (!findFirstSync(u8, audioStart)) {
        st(status, t('tag.warnNotMp3'), 'error');
        updateSide(null);
        return;
      }
      var audioEnd = u8.length;
      if (audioEnd - audioStart >= 128 &&
          u8[audioEnd - 128] === 0x54 && u8[audioEnd - 127] === 0x41 && u8[audioEnd - 126] === 0x47) {
        audioEnd -= 128; // 꼬리 ID3v1 태그는 정리
      }
      state.bytes = u8;
      state.tagInfo = info;
      state.audioStart = audioStart;
      state.audioEnd = audioEnd;
      state.cover = info.cover ? { mime: info.cover.mime, type: info.cover.type || 3, data: info.cover.data } : null;
      fillFields(info.tags || {});
      setPreview(state.cover);
      var coverTxt = state.cover ? t('tag.stat.coverYes') : t('tag.stat.coverNo');
      fileNameEl.textContent = AF.baseName(file.name);
      fileMetaEl.textContent = AF.fmtBytes(file.size) + ' · ' + (info.present ? 'ID3v' + info.version : t('tag.side.none')) + ' · ' + t('tag.stat.cover') + ' ' + coverTxt;
      editor.hidden = false;
      applyBtn.disabled = false;
      updateSide(info);
      st(status, t('tag.msg.loaded'), 'ok');
      editor.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }).catch(function (e) {
      console.warn('[AudioFeather] tag read failed', e);
      st(status, t('err.decode'), 'error');
    });
  }

  AF.bindDrop(drop, input, handleFiles);
  AF.consumeHandoff(function (file) { handleFiles([file]); });

  if (coverInput) {
    coverInput.addEventListener('change', function () {
      var f = coverInput.files && coverInput.files[0];
      coverInput.value = '';
      if (!f) return;
      var name = (f.name || '').toLowerCase();
      var mime = (f.type || '').toLowerCase();
      var isPng = mime === 'image/png' || /\.png$/.test(name);
      var isJpg = mime === 'image/jpeg' || mime === 'image/jpg' || /\.jpe?g$/.test(name);
      if (!isPng && !isJpg) { st(status, t('tag.cover.badType'), 'error'); return; }
      if (f.size > 5 * 1024 * 1024) { st(status, t('tag.cover.tooBig'), 'error'); return; }
      var type = isPng ? 'image/png' : 'image/jpeg';
      AF.readArrayBuffer(f).then(function (ab) {
        state.cover = { mime: type, type: 3, data: new Uint8Array(ab) };
        setPreview(state.cover);
        updateSide(state.tagInfo);
        st(status, '', '');
      }).catch(function () { st(status, t('tag.cover.badType'), 'error'); });
    });
  }
  if (coverRemove) {
    coverRemove.addEventListener('click', function () {
      state.cover = null;
      setPreview(null);
      updateSide(state.tagInfo);
    });
  }

  applyBtn.addEventListener('click', function () {
    if (!state.bytes || state.busy) return;
    state.busy = true; applyBtn.disabled = true;
    var fields = readFields();
    var tagBytes = buildID3(fields, state.cover);
    var audio = state.bytes.subarray(state.audioStart, state.audioEnd);
    var parts = tagBytes.length ? [tagBytes, audio] : [audio];
    var blob = new Blob(parts, { type: 'audio/mpeg' });
    var outName = AF.stripExt(state.file.name) + '-tagged.mp3';
    state.blob = blob; state.outName = outName;
    AF.handoffReady(blob, outName);
    AF.download(blob, outName);
    resultPanel.hidden = false;
    resultName.textContent = outName;
    resultSub.textContent = t('file.size') + ' ' + AF.fmtBytes(state.file.size) + ' → ' + AF.fmtBytes(blob.size);
    resultStats.textContent = '';
    [
      t('tag.stat.tagSize') + ' ' + AF.fmtBytes(tagBytes.length),
      t('tag.stat.audio') + ' ' + AF.fmtBytes(audio.length) + ' (' + t('tag.stat.same') + ')',
      t('tag.stat.cover') + ' ' + (state.cover ? t('tag.stat.coverYes') : t('tag.stat.coverNo'))
    ].forEach(function (txt) {
      var sp = document.createElement('span'); sp.textContent = txt; resultStats.appendChild(sp);
    });
    AF.setAudio(resultAudio, blob);
    st(status, t('tag.msg.done'), 'ok');
    resultPanel.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    state.busy = false; applyBtn.disabled = false;
  });

  resultDl.addEventListener('click', function () {
    if (state.blob) AF.download(state.blob, state.outName);
  });

  window.addEventListener('beforeunload', function () {
    if (state.previewUrl) { try { URL.revokeObjectURL(state.previewUrl); } catch (e) {} }
  });
})();
