function denied(status,error){
  const headers={'Cache-Control':'no-store'};
  if(status===429) headers['Retry-After']='60';
  return Response.json({error},{status,headers});
}

export async function checkLimit(binding,ip){
  try {
    if(ip && (await binding.limit({key:ip})).success) return null;
    if(ip) return denied(429,'요청이 많아요. 1분 후 다시 시도해 주세요.');
  } catch {}
  return denied(503,'요청을 확인하지 못했어요. 잠시 후 다시 시도해 주세요.');
}

export async function checkCreation(env,ip,token,hostname){
  const limited=await checkLimit(env.CREATE_LIMIT,ip);
  if(limited) return limited;
  const invalid=()=>denied(403,'보안 확인을 다시 진행해 주세요.');
  if(typeof token!=='string' || !token || token.length>2048) return invalid();
  const unavailable=()=>denied(503,'보안 확인에 연결할 수 없어요. 잠시 후 다시 시도하거나 모임 코드를 이용하세요.');
  if(!env.TURNSTILE_SECRET) return unavailable();
  try {
    const response=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(6000),
      body:new URLSearchParams({secret:env.TURNSTILE_SECRET,response:token,remoteip:ip})
    });
    if(!response.ok) return unavailable();
    const data=await response.json();
    if(data.success!==true || data.hostname!==hostname || data.action!=='create_room') return invalid();
    return null;
  } catch {
    return unavailable();
  }
}
