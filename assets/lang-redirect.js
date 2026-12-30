/* Feather language redirect: ko pages only.
   First supported language (ko/en/ja) in navigator.languages wins, so
   [de, ko] stays Korean and [de, ja] goes Japanese. If no supported
   language is listed (de, zh, th, es, ...), fall back to English.
   A manual language-link choice is remembered and never overridden.
   Bots/crawlers are not redirected. en/ja pages never redirect, so
   no loop is possible. Only pages with an en/ja counterpart move. */
(function () {
  'use strict';
  var host = String(window.location.hostname || '').toLowerCase();
  if (host.endsWith('.')) host = host.slice(0, -1);
  var allowed = {
    'imgfeather.com': 1, 'www.imgfeather.com': 1,
    'mp3feather.com': 1, 'www.mp3feather.com': 1,
    'clipfeather.com': 1, 'www.clipfeather.com': 1,
    'doowoki1.github.io': 1, 'localhost': 1, '127.0.0.1': 1
  };
  if (!allowed[host] && !(host.length > 10 && host.slice(-10) === '.pages.dev')) return;

  var KEY = 'feather-lang-pref';
  var LEGACY_KEY = 'img-lang-pref';
  var SUPPORTED = { ko: 1, en: 1, ja: 1 };
  var PAGES = {"aac-to-mp3.html":1,"audio-converter.html":1,"audio-effects.html":1,"audio-joiner.html":1,"audio-splitter.html":1,"audio-trimmer.html":1,"background-noise-remover.html":1,"compress-audio.html":1,"contact.html":1,"equalizer.html":1,"fade-out-audio.html":1,"flac-to-mp3.html":1,"guide-audio-formats.html":1,"guide-reduce-background-noise.html":1,"guide-split-large-audio.html":1,"guides.html":1,"index.html":1,"m4a-to-mp3.html":1,"mic-test.html":1,"mkv-to-mp3.html":1,"mov-to-mp3.html":1,"mp3-cutter.html":1,"mp3-to-m4a.html":1,"mp3-to-wav.html":1,"mp4-to-mp3.html":1,"noise-remover.html":1,"ogg-to-mp3.html":1,"opus-to-mp3.html":1,"privacy.html":1,"remove-silence.html":1,"reverse-audio.html":1,"ringtone-maker.html":1,"speed-changer.html":1,"tag-editor.html":1,"terms.html":1,"video-to-mp3.html":1,"voice-changer.html":1,"voice-recorder.html":1,"volume-booster.html":1,"wav-to-mp3.html":1,"webm-to-mp3.html":1};

  function stored() {
    try {
      var v = window.localStorage.getItem(KEY) || window.localStorage.getItem(LEGACY_KEY);
      return SUPPORTED[v] ? v : null;
    } catch (e) { return null; }
  }

  document.addEventListener('click', function (ev) {
    var a = ev.target && ev.target.closest ? ev.target.closest('a[hreflang]') : null;
    if (!a) return;
    var lang = String(a.getAttribute('hreflang') || '').toLowerCase().split('-')[0];
    if (!SUPPORTED[lang]) return;
    try {
      window.localStorage.setItem(KEY, lang);
      window.localStorage.setItem(LEGACY_KEY, lang);
    } catch (e) {}
  }, true);

  var path = window.location.pathname || '/';
  var segments = path.split('/').filter(function (s) { return s !== ''; });
  var langIndex = -1;
  if (segments[0] === 'en' || segments[0] === 'ja') langIndex = 0;
  else if (host === 'doowoki1.github.io' && (segments[1] === 'en' || segments[1] === 'ja')) langIndex = 1;
  if (langIndex >= 0) return; /* already en/ja: never move, no loop */
  if (stored()) return; /* manual choice wins */

  var ua = String(window.navigator.userAgent || '');
  if (window.navigator.webdriver ||
      /bot|crawl|spider|slurp|bingpreview|facebookexternalhit|headless|lighthouse|pagespeed/i.test(ua)) return;

  var langs = (window.navigator.languages && window.navigator.languages.length)
    ? window.navigator.languages
    : [window.navigator.language || ''];
  var target = null;
  for (var i = 0; i < langs.length; i++) {
    var code = String(langs[i] || '').toLowerCase().split('-')[0];
    if (SUPPORTED[code]) { target = code; break; }
  }
  if (!target) target = 'en'; /* unsupported language: English fallback */
  if (target === 'ko') return;

  var isDir = path.endsWith('/');
  var page = isDir ? 'index.html' : segments[segments.length - 1];
  if (!page) page = 'index.html';
  var pageFile = page.endsWith('.html') ? page : page + '.html';
  if (!PAGES[pageFile]) return; /* no en/ja counterpart: stay, avoid 404 */

  var prefix = isDir ? path : path.slice(0, path.length - page.length);
  var dest = prefix + target + '/' + (page === 'index.html' ? '' : page)
    + window.location.search + window.location.hash;
  if (dest !== path + window.location.search + window.location.hash) {
    window.location.replace(dest);
  }
})();
