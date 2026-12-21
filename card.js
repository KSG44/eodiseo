'use strict';

const AppointmentCard=(()=>{
  function dateLabel(value) {
    const day=new Date(value+'T12:00:00Z');
    return day.getUTCFullYear()+'년 '+(day.getUTCMonth()+1)+'월 '+day.getUTCDate()+'일 ('+'일월화수목금토'[day.getUTCDay()]+')';
  }
  function mapNote(place,point) {
    if(!point) return '';
    return Rendezvous.target(place,point)===place ? '지도는 장소 중심 기준' : '직접 찍은 핀 · '+point.lat+', '+point.lon;
  }
  function text({title,place,point,when,at,count,stops},links=true) {
    const lines=[title+' · '+count+'명',dateLabel(when.value)+' '+TimeUI.clock(at),'약속 장소  '+place.name+' · '+address(place)];
    const meeting=Rendezvous.label(place,point);
    if(meeting) lines.push((point?'만날 지점  ':'추천 만남 지점  ')+meeting);
    if(point) lines.push(mapNote(place,point));
    if(links) lines.push(urlOf(Rendezvous.target(place,point)));
    stops.forEach((p,i)=>{
      lines.push((i+1)+'. '+p.name+' · '+address(p));
      if(links) lines.push(urlOf(p));
    });
    return lines.join('\n');
  }

  function illustration(ctx) {
    const picture=$('.intro img');
    if(!picture.complete || !picture.naturalWidth) return false;
    const temp=element('canvas');
    temp.width=592;temp.height=432;
    const buffer=temp.getContext('2d');
    try {
      buffer.drawImage(picture,0,0,592,432);
      buffer.getImageData(0,0,1,1);
      ctx.drawImage(temp,625,153,345,252);
      return true;
    } catch {return false;}
  }

  function paint(canvas,{title,place,point,when,at,count,stops}) {
    const theme=getComputedStyle(document.documentElement);
    const color=name=>theme.getPropertyValue(name).trim();
    const brand=color('--brand'), ink=color('--ink'), secondary=color('--muted');
    const gold=color('--gold'), tint=color('--tint');
    canvas.width=1080;
    const ctx=canvas.getContext('2d');
    const font=(size,weight)=>{ctx.font=weight+' '+size+'px Pretendard,"Apple SD Gothic Neo","Malgun Gothic",sans-serif';};
    const fit=(t,width,size,weight)=>{
      font(size,weight);
      while(size>28 && ctx.measureText(t).width>width) font(--size,weight);
      return size;
    };
    const wrap=(t,width,size,weight)=>{
      font(size,weight);
      const list=[''];
      for(const char of t) {
        if(ctx.measureText(list.at(-1)+char).width>width) list.push(char.trimStart());
        else list[list.length-1]+=char;
      }
      return list;
    };
    const titleLines=wrap(title,495,42,700);
    const placeLines=wrap(place.name,770,60,780);
    const addressLines=wrap(address(place),770,32,530);
    const offset=Math.max(0,(titleLines.length-2)*48);
    const rows=stops.map(p=>wrap(p.name,595,41,660));
    const start=Rendezvous.target(place,point);
    const meeting=Rendezvous.label(place,point);
    const meetingLines=meeting ? wrap((point?'만날 지점  ·  ':'추천  ·  ')+meeting,760,38,710) : [];
    const meetingTop=779+offset+(placeLines.length-1)*70+(addressLines.length-1)*40;
    const stopTop=meetingTop+(meeting?18+48*meetingLines.length:0)+(point?40:0);
    const stopsHeight=rows.reduce((n,lines)=>n+lines.length*50+58,0);
    const height=stopTop+stopsHeight+(stops.length ? 208 : 188);
    canvas.height=height;
    ctx.textBaseline='middle';
    const rect=(x,y,w,h,r,color)=>{
      ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fillStyle=color;ctx.fill();
    };
    const circle=(x,y,r,c)=>{
      ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle=c;ctx.fill();
    };
    const type=(t,x,y,size,weight,color,width=900,align='left')=>{
      fit(t,width,size,weight);
      ctx.fillStyle=color;
      ctx.textAlign=align;
      ctx.fillText(t,x,y,width);
    };
    const line=(x,y,u,v,color,w,dashes=[])=>{
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);
      ctx.strokeStyle=color;ctx.lineWidth=w;ctx.setLineDash(dashes);ctx.stroke();ctx.setLineDash([]);
    };
    const pin=(x,y,r,color,rotate=0)=>{
      ctx.save();ctx.translate(x,y);ctx.rotate(rotate);
      ctx.fillStyle=color;
      ctx.beginPath();
      ctx.arc(0,0,r,Math.PI*.78,Math.PI*2.22);
      ctx.lineTo(0,r*1.85);
      ctx.closePath();ctx.fill();
      circle(0,0,r*.33,'#fff');
      ctx.restore();
    };
    const bg=ctx.createLinearGradient(0,0,1080,height);
    bg.addColorStop(0,'#f1f7eb');bg.addColorStop(.65,'#dfe7e2');bg.addColorStop(1,'#bacabf');
    ctx.fillStyle=bg;ctx.fillRect(0,0,1080,height);
    ctx.shadowBlur=40;ctx.shadowOffsetY=17;ctx.shadowColor='#264c3523';
    rect(54,53,972,height-106,52,'white');
    ctx.shadowColor='transparent';
    pin(150,124,18,gold,.42);
    pin(126,125,20,brand,-.33);
    type('어디서볼까',188,132,41,820,ink);
    rect(794,94,174,68,34,tint);
    type(count+'명 약속',881,130,32,680,brand,150,'center');
    titleLines.forEach((t,i)=>type(t,113,231+i*48,42,700,ink,495));
    type(dateLabel(when.value),113,348+offset,37,600,secondary,500);
    type(TimeUI.clock(at),108,454+offset,127,830,brand,490);
    if(!illustration(ctx)){
      circle(796,309,136,tint);
      pin(841,293,57,gold,.29);
      pin(746,283,66,brand,-.29);
    }
    const divide=562+offset;
    line(109,divide,971,divide,color('--line'),3,[12,11]);
    ctx.save();
    ctx.globalCompositeOperation='destination-out';
    circle(54,divide,25,'white');circle(1026,divide,25,'white');
    ctx.globalCompositeOperation='destination-over';
    ctx.fillStyle=bg;ctx.fillRect(0,0,1080,height);ctx.restore();
    pin(147,divide+90,30,brand);
    placeLines.forEach((t,i)=>type(t,213,divide+95+i*70,60,780,ink,770));
    addressLines.forEach((t,i)=>type(t,213,divide+158+(placeLines.length-1)*70+i*40,32,530,secondary,770));
    meetingLines.forEach((t,i)=>type(t,213,meetingTop+9+i*48,38,710,brand,760));
    if(point) type(mapNote(place,point),213,stopTop-52,30,550,secondary,760);
    let y=stopTop, previous=divide+170;
    rows.forEach((lines,i)=>{
      const meters=Meet.describeDistance(Meet.distance(i?stops[i-1]:start,stops[i]));
      line(147,previous,147,y+13,color('--brand-line'),5,[8,8]);
      previous=y+83;
      circle(147,y+48,29,tint);
      type(String(i+1),147,y+50,31,760,brand,40,'center');
      lines.forEach((t,k)=>type(t,213,y+50+k*50,41,660,ink,595));
      type(meters,966,y+50,31,590,secondary,145,'right');
      y+=lines.length*50+58;
    });
    const foot=height-127;
    type(stops.length ? '방문 순서 · 구간별 직선거리' : '여기서 만나요!',113,foot,29,570,secondary);
    line(850,foot,956,foot,brand,6,[2,10]);
    circle(839,foot,10,brand);
    circle(963,foot,10,gold);
  }

  function render(body,m,status,showMap,shareable){
    const {button,pair,hint}=UI;
    const canvas=element('canvas','ticket');
    canvas.setAttribute('role','img');
    const preview=element('div','card-preview');
    preview.append(canvas);
    const draw=()=>{
      paint(canvas,m);
      canvas.setAttribute('aria-label',text(m,false));
    };
    draw();
    document.fonts.ready.then(()=>{if(canvas.isConnected) draw();});
    const map=button('',showMap,'outline');
    map.innerHTML=icon('map')+'일정 지도';
    body.append(preview);
    if(!shareable) {
      body.append(map);
      return {draw};
    }
    const disclosure=element('details','card-links');
    const label=element('summary','','약속 내용과 장소 링크');
    const box=element('textarea');
    box.rows=5;
    box.readOnly=true;
    box.setAttribute('aria-label','공유할 약속 내용');
    const mapLinks=element('div','shared-places');
    const start=Rendezvous.target(m.place,m.point);
    const caption=m.point ? (start===m.place ? m.point.label+' · 장소 중심' : m.place.name+' · 직접 찍은 핀') : address(m.place);
    mapLinks.append(Itinerary.link(start,caption));
    for(const p of m.stops) mapLinks.append(Itinerary.link(p,address(p)));
    disclosure.append(label,mapLinks,box);
    const paintAgain=()=>{draw();box.value=text(m);};
    box.value=text(m);
    const copy=button('',async()=>{
      try {
        await navigator.clipboard.writeText(text(m));
        status.textContent='약속과 장소 링크를 복사했어요.';
      } catch {
        disclosure.open=true;
        box.focus();box.select();
        status.textContent='선택된 내용을 복사해 주세요.';
      }
    },'outline');
    copy.id='copyPlan';
    copy.innerHTML=icon('copy')+'내용 복사';
    const filename='어디서볼까-'+m.when.value+'.png';
    const png=()=>new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error()),'image/png'));
    const download=button('',async()=>{
      try{
        const url=URL.createObjectURL(await png());
        const a=element('a');
        a.download=filename;
        a.href=url;
        body.append(a);
        a.click();
        a.remove();
        setTimeout(()=>URL.revokeObjectURL(url),45000);
      }catch{status.textContent='이미지를 만들 수 없어요. 약속 내용을 복사해 주세요.';}
    },'primary wide');
    download.id='saveCard';
    download.innerHTML=icon('download')+'이미지 저장';
    const share=button('',async()=>{
      try{
        const payload={text:text(m)};
        if(typeof File==='function' && navigator.canShare) {
          const files=[new File([await png()],filename,{type:'image/png'})];
          if(navigator.canShare({files})) payload.files=files;
        }
        await navigator.share(payload);
      }catch(error){if(error.name!=='AbortError') status.textContent='이미지를 저장하거나 내용을 복사해 공유해 주세요.';}
    },'primary wide');
    share.id='sharePlan';
    share.innerHTML=icon('share')+'공유하기';
    body.append(navigator.share?pair(download,share):download,pair(map,copy),
      hint('모임 이름과 인원, 약속 시각, 장소와 일정만 담았어요. 출발지와 개인별 이동 정보는 빠져요.'),disclosure);
    return {draw:paintAgain};
  }
  return {render};
})();
