'use strict';

const Rendezvous=(()=>{
  const luggage='https://english.seoul.go.kr/service/movement/public-transportation/subway-storage-facilities/';
  const city=id=>'https://mediahub.seoul.go.kr/archives/'+id;
  const subway=id=>'https://news.seoul.go.kr/traffic/archives/'+id;
  const touristDesk='https://korean.visitseoul.net/attractions/이태원-관광안내소지하_/27218';
  const storage=(zone)=>({label:zone+' 또타러기지 앞',source:luggage,bags:zone,indoor:true});
  const exits=(number,source)=>({label:number+'번 출구 바깥쪽',source});
  const points=new Map([
    ['서울역',{label:'2층 맞이방 트래블센터 앞',indoor:true,
      source:'https://info.korail.com/info/selectBbsNttView.do?bbsNo=199&key=911&nttNo=25626&pageIndex=1&searchCnd=SJ',
      bags:'지하 1층 공항철도 방향 환승 통로',bagSource:city(2019938)}],
    ['용산역',{label:'역 중앙 안내센터 앞',source:city(2002900),indoor:true}],
    ['수서역',{label:'SRT 지하 1층 종합안내센터 앞',indoor:true,
      source:'https://www.srail.or.kr/cms/article/view.do?pageId=KR0502000000&postNo=129'}],
    ['청량리역',{label:'역 광장 시계탑 앞',source:'https://culture.seoul.go.kr/culture/cultureEvent/view.do?cultcode=158358&menuNo=200011'}],
    ['이태원역',{label:'1번 출구 방향 지하 관광안내소 앞',source:touristDesk,indoor:true}],
    ['이촌역',{label:'2번 출구 방향 박물관 나들길 입구',source:'https://modu.museum.go.kr/notice/71'}],
    ['홍대입구역',{label:'3번 출구 앞 경의선숲길 쪽',source:city(1290159),bags:'지하 1층 3·4번 출구 근처'}],
    ['시청역',{label:'5번 출구 앞 서울광장 쪽',source:'https://plaza.seoul.go.kr/archives/262'}],
    ['강남역',{label:'11번 출구 앞 강남스퀘어 쪽',source:'https://tv.seoul.go.kr/v/745b35bb71b546a990eb83eabe8d8212'}],
    ['종로3가역',storage('지하 1층 6번 출구 근처')],
    ['잠실역',storage('지하 1층 3·4번 출구 근처')],
    ['명동역',storage('지하 1층 9·10번 출구 근처')],
    ['김포공항역',storage('5호선 지하 1층 안내센터 근처')],
    ['한강진역',exits(3,'https://love.seoul.go.kr/articles/10624')],
    ['녹사평역',exits(2,city(2019546))],
    ['광화문역',exits(2,subway(10374))],
    ['경복궁역',exits(5,subway(10374))],
    ['합정역',exits(7,subway(10374))],
    ['안국역',exits(6,subway(10403))],
    ['왕십리역',exits(5,city(2000520))],
    ['사당역',exits(4,'https://parks.seoul.go.kr/park/detailView.do?pIdx=36')],
    ['고속터미널역',exits('8-1','https://hangang.seoul.go.kr/www/contents/804.do?mid=528&tr_code=theme')]
  ]);

  function point(place){
    return place.kind==='station' && place.area?.startsWith('서울 ') ? points.get(place.name) : null;
  }
  function label(place){
    return point(place)?.label||'';
  }
  function directions(place){
    return 'https://map.kakao.com/link/to/'+encodeURIComponent(place.name)+','+place.lat+','+place.lon;
  }
  function link(title,url){
    const a=element('a','',title);
    a.href=url;
    a.target='_blank';
    a.rel='noopener noreferrer';
    a.insertAdjacentHTML('beforeend',icon('open'));
    return a;
  }
  function render(place){
    const info=point(place);
    const panel=element('details','rendezvous');
    const summary=element('summary');
    summary.innerHTML=icon('pin');
    const title=element('span');
    if(info) title.append(element('small','','추천 만남 지점'));
    title.append(element('b','',info?.label||'길찾기와 주변 카페'));
    summary.append(title);
    summary.insertAdjacentHTML('beforeend',icon('down'));
    panel.append(summary);
    panel.ontoggle=()=>{
      if(!panel.open || panel.childElementCount>1) return;
      const content=element('div','point-content');
      if(info){
        const sources=element('div','point-sources');
        sources.append(link('위치 안내',info.source));
        if(info.indoor) content.append(element('p','','역 안에서 기다릴 수 있어요. 통행로를 피해 옆에서 만나요.'));
        if(info.bags){
          if(info.source!==luggage){
            content.append(element('p','','짐 보관 · '+info.bags+' 또타러기지'));
            sources.append(link('짐 보관 안내',info.bagSource||luggage));
          } else content.append(element('p','','짐을 맡길 수 있어요. 이용 시간과 빈자리는 현장에서 확인해 주세요.'));
        }
        content.append(sources);
      }
      const actions=element('div','point-actions');
      const feedback=element('div','point-feedback');
      feedback.setAttribute('role','status');
      const destination=info?place.name+' · '+info.label:place.name+' · '+address(place);
      const copy=UI.button('위치 복사',async()=>{
        const message=destination+'\n'+urlOf(place);
        try{
          await navigator.clipboard.writeText(message);
          feedback.textContent='만날 위치와 지도 링크를 복사했어요.';
        } catch {
          const box=element('textarea');
          box.readOnly=true;
          box.value=message;
          box.setAttribute('aria-label','복사할 만남 위치와 지도 링크');
          feedback.replaceChildren('선택한 내용을 복사해 주세요.',box);
          box.focus();
          box.select();
        }
      },'point-copy');
      copy.insertAdjacentHTML('afterbegin',icon('copy'));
      actions.append(link(info?'역까지 길찾기':'길찾기',directions(place)),copy);
      content.append(actions,feedback);
      const cafes=Itinerary.nearby(groups.cafe,place,[place],0.5).slice(0,2);
      if(cafes.length){
        content.append(element('strong','','근처 카페 · 직선거리'));
        for(const {place:cafe,distance} of cafes){
          const a=link('',urlOf(cafe));
          a.className='point-cafe';
          a.prepend(element('span','',cafe.name),element('b','',Meet.describeDistance(distance)));
          content.append(a);
        }
        content.append(element('small','','영업 여부와 실제 동선은 카카오맵에서 확인해 주세요.'));
      } else content.append(element('small','','주변 500m 안에 등록된 다른 카페가 없어요.'));
      panel.append(content);
    };
    return panel;
  }
  return {label,render,directions};
})();
if(typeof module!=='undefined') module.exports=Rendezvous;
