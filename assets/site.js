/* AudioFeather — 헤더 메뉴 등 공통 동작 (엔진 없는 페이지에서도 로드) */
(function () {
  'use strict';
  var dds = Array.prototype.slice.call(document.querySelectorAll('.nav-dd'));
  function closeAll(except) {
    dds.forEach(function (dd) {
      if (dd === except) return;
      var btn = dd.querySelector('.nav-dd-btn');
      var menu = dd.querySelector('.dd-menu');
      if (btn) btn.setAttribute('aria-expanded', 'false');
      if (menu) menu.hidden = true;
    });
  }
  dds.forEach(function (dd) {
    var btn = dd.querySelector('.nav-dd-btn');
    var menu = dd.querySelector('.dd-menu');
    if (!btn || !menu) return;
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      var open = btn.getAttribute('aria-expanded') === 'true';
      closeAll(open ? null : dd);
      btn.setAttribute('aria-expanded', open ? 'false' : 'true');
      menu.hidden = open;
    });
    document.addEventListener('click', function (e) {
      if (!dd.contains(e.target)) { closeAll(null); }
    });
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeAll(null);
  });

  // 문의 페이지: 이메일 주소 복사 버튼
  var copyBtn = document.getElementById('copy-email');
  if (copyBtn) {
    var origLabel = copyBtn.textContent;
    var done = function (ok) {
      copyBtn.textContent = ok ? (copyBtn.getAttribute('data-copied') || origLabel)
                               : (copyBtn.getAttribute('data-failed') || origLabel);
      if (ok) setTimeout(function () { copyBtn.textContent = origLabel; }, 2000);
    };
    copyBtn.addEventListener('click', function () {
      var mail = copyBtn.getAttribute('data-mail') || '';
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(mail).then(function () { done(true); }, function () { done(false); });
      } else {
        done(false);
      }
    });
  }
})();
