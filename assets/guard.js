(function(){'use strict';
var host=(window.location.hostname||'').toLowerCase();
if(!(host===''||host==='doowoki1.github.io'||host==='mp3feather.com'||host==='www.mp3feather.com'||host==='localhost'||host==='127.0.0.1'||host.slice(-10)==='.github.io'))return;
if('serviceWorker' in navigator&&(location.protocol==='https:'||host==='localhost'||host==='127.0.0.1')){
  var base=location.pathname.indexOf('/en/')>-1||location.pathname.indexOf('/ja/')>-1?'../':'./';
  navigator.serviceWorker.register(base+'sw.js').catch(function(){});
}
var lang=(document.documentElement.lang||'ko').slice(0,2);
var T={ko:{big:'큰 파일입니다. 브라우저 메모리 한계로 처리가 실패할 수 있어요. 1시간 이상 파일은 분할 도구를 먼저 써 보세요.',codec:'이 형식은 브라우저에 따라 열리지 않을 수 있습니다. 안 열리면 MP3·WAV·M4A로 바꿔서 올려 보세요.',split:'오디오 분할 도구 열기'},
en:{big:'Large file. Processing may fail due to browser memory limits. For files over 1 hour, try the splitter first.',codec:'This format may not open in every browser. If it fails, convert it to MP3, WAV or M4A first.',split:'Open audio splitter'},
ja:{big:'大きなファイルです。ブラウザのメモリ制限で処理に失敗する場合があります。1時間以上のファイルは分割ツールを先にお試しください。',codec:'この形式はブラウザによって開けない場合があります。失敗したらMP3・WAV・M4Aに変換してお試しください。',split:'オーディオ分割ツールを開く'}}[lang]||{};
function notice(msg,link){
  var old=document.getElementById('af-guard-notice');if(old)old.remove();
  var d=document.createElement('div');d.id='af-guard-notice';d.setAttribute('role','status');
  d.style.cssText='margin:12px auto;max-width:860px;padding:12px 16px;border:1px solid #f59e0b;border-radius:12px;background:#fffbeb;color:#92400e;font-size:14px;line-height:1.6';
  d.textContent=msg+' ';
  if(link){var a=document.createElement('a');var base=location.pathname.indexOf('/en/')>-1||location.pathname.indexOf('/ja/')>-1?'../':'./';a.href=base+'audio-splitter.html';a.textContent=T.split;d.appendChild(a);}
  var main=document.querySelector('main')||document.body;main.insertBefore(d,main.firstChild);
}
document.addEventListener('change',function(e){
  var t=e.target;if(!t||t.type!=='file'||!t.files||!t.files.length)return;
  for(var i=0;i<t.files.length;i++){var f=t.files[i];
    if(f.size>100*1024*1024){notice(T.big,true);return;}
    if(/\.(wma|aac|opus|flac|aiff)$/i.test(f.name)){notice(T.codec,false);return;}
  }
},true);
// settings persistence (selects & number/range inputs only, never files)
try{
  var key='af-settings:'+location.pathname;
  var saved=JSON.parse(localStorage.getItem(key)||'{}');
  var els=document.querySelectorAll('select[id],input[type=number][id],input[type=range][id]');
  els.forEach(function(el){if(saved[el.id]!=null){el.value=saved[el.id];el.dispatchEvent(new Event('change',{bubbles:true}));}
    el.addEventListener('change',function(){saved[el.id]=el.value;try{localStorage.setItem(key,JSON.stringify(saved))}catch(_){}});});
}catch(_){}
})();
