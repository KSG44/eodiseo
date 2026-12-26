'use strict';

const RoomChallenge=(()=>{
  let turnstileLoad;
  function loadTurnstile() {
    if(window.turnstile) return Promise.resolve(window.turnstile);
    return turnstileLoad??=new Promise((resolve,reject)=>{
      const script=element('script');
      script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      const timeout=setTimeout(()=>script.onerror(),15000);
      script.onerror=()=>{
        clearTimeout(timeout);
        script.remove();
        turnstileLoad=null;
        reject(Error('보안 확인을 불러올 수 없어요.'));
      };
      script.onload=()=>{
        clearTimeout(timeout);
        if(window.turnstile) resolve(window.turnstile);
        else script.onerror();
      };
      document.head.append(script);
    });
  }

  function mount(dialog,useCode,submit) {
    const sitekey=document.documentElement.dataset.turnstileSitekey;
    if(!sitekey) return;
    const box=element('div');
    const message=UI.hint('');
    message.setAttribute('role','status');
    const retry=UI.button('보안 확인 다시 시도',render,'text-action');
    const widget=element('div');
    box.append(widget,message,retry);
    submit.before(box);
    let widgetId,token,attempt=0;
    function remove(){
      attempt++;
      token=null;
      if(widgetId!=null) window.turnstile.remove(widgetId);
      widgetId=null;
    }
    async function render(){
      remove();
      box.hidden=!!useCode?.checked;
      submit.disabled=!useCode?.checked;
      if(useCode?.checked) return;
      const current=attempt;
      message.textContent='보안 확인 중…';
      retry.hidden=true;
      const failed=()=>{
        if(current!==attempt) return;
        token=null;
        submit.disabled=true;
        message.textContent='보안 확인을 완료하지 못했어요. '+(useCode?'다시 시도하거나 모임 코드를 이용하세요.':'다시 시도해 주세요.');
        retry.hidden=false;
      };
      try {
        const api=await loadTurnstile();
        if(current!==attempt || !dialog.open) return;
        widgetId=api.render(widget,{
          sitekey,action:'create_room',size:box.clientWidth<300?'compact':'flexible',
          'response-field':false,retry:'never','refresh-expired':'manual','refresh-timeout':'manual',
          callback:value=>{
            if(current!==attempt) return;
            token=value;
            submit.disabled=false;
            message.textContent='';
            retry.hidden=true;
          },
          'error-callback':()=>{failed();return true;},
          'expired-callback':failed,'timeout-callback':failed
        });
      } catch {failed();}
    }
    if(useCode) useCode.onchange=render;
    render();
    return {remove,render,get token(){return token;}};
  }

  return {mount};
})();
