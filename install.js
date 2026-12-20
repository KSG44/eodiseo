'use strict';

const Install=(()=>{
  if(location.protocol!=='file:') {
    const manifest=element('link');
    manifest.rel='manifest';
    manifest.href='app.webmanifest';
    document.head.append(manifest);
  }
  let prompt;
  window.addEventListener('beforeinstallprompt',event=>{
    event.preventDefault();
    prompt=event;
    $('#installApp').hidden=false;
  });
  window.addEventListener('appinstalled',()=>{
    prompt=null;
    $('#installApp').hidden=true;
    $('#offlineStatus').textContent='홈 화면에 추가했어요.';
  });
  function start(){
    const status=$('#offlineStatus');
    const prepare=$('#offlineMap');
    const available=location.protocol!=='file:' && window.isSecureContext && 'serviceWorker' in navigator;
    if(!available){
      $('#installGuide').hidden=true;
      return;
    }
    $('#installApp').onclick=async()=>{
      const current=prompt;
      if(!current) return;
      prompt=null;
      $('#installApp').hidden=true;
      try {await current.prompt();} catch { status.textContent='브라우저 메뉴에서 홈 화면에 추가하세요.'; }
    };
    function ready() {
      prepare.textContent='오프라인 지도 저장됨';
      prepare.disabled=true;
      status.textContent='인터넷 없이도 장소를 비교할 수 있어요. 링크 모임은 연결 후 이용하세요.';
    }
    navigator.serviceWorker.getRegistration().then(reg=>{
      if(reg?.active?.scriptURL===location.origin+'/service-worker.js') ready();
    }).catch(()=>{});
    prepare.onclick=async()=>{
      prepare.disabled=true;
      status.textContent='지도와 시간표를 저장하고 있어요…';
      try{
        const reg=await navigator.serviceWorker.register('/service-worker.js',{updateViaCache:'none'});
        const worker=reg.installing||reg.waiting||reg.active;
        if(!worker) throw Error();
        const check=()=>{
          if(worker.state==='activated') ready();
          else if(worker.state==='redundant') failed();
        };
        worker.addEventListener('statechange',check);
        check();
      }catch{ failed(); }
    };
    function failed(){
      prepare.disabled=false;
      status.textContent='저장하지 못했어요. 인터넷 연결과 기기 저장 공간을 확인한 뒤 다시 시도하세요.';
    }
  }
  return {start};
})();
