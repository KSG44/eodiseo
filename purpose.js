'use strict';

const Purpose = ((geo)=>{
  const labels={drinks:'술자리',cafe:'카페',food:'맛집',shopping:'쇼핑',walk:'산책',tour:'서울 관광',study:'스터디',visitors:'타지역 친구'};
  const subjects={drinks:'술집 후보',cafe:'카페',food:'음식점',shopping:'쇼핑 시설',walk:'공원',tour:'서울 명소',study:'공부할 곳 후보',visitors:'교통 거점'};
  const poolSize=36;
  const radius=1;
  const cell=value=>Math.floor(value*50);
  const key=(x,y)=>x*10000+y;

  // Cache only the selected POI types; one cell exceeds 1 km throughout Korea.
  function build(groups,travel){
    const indexes=new Map();
    const major=new Set(Object.entries(travel.hubs).flatMap(([area,names])=>names.map(name=>area+' '+name)));
    function source(type){
      switch(type){
        case 'drinks': return groups.food.filter(p=>/맥주|호프|주점|포차(?!이나)|막걸리|이자카야|비어|와인바|칵테일|술집|펍|\b(?:beer|pub)\b/i.test(p.name));
        case 'shopping': return groups.mall;
        case 'walk': return groups.park;
        case 'tour': return travel.firstStops(groups,'서울');
        case 'study': return [...groups.cafe,...groups.site].filter(p=>/스터디|study cafe|도서관|독서실/i.test(p.name));
        case 'visitors': return [...groups.station,...groups.terminal,...groups.airport].filter(p=>major.has(p.area.split(' ')[0]+' '+p.name));
        default: return groups[type];
      }
    }
    function index(type){
      if(!indexes.has(type)){
        const cells=new Map();
        for(const p of source(type)){
          const id=key(cell(p.lon),cell(p.lat));
          if(!cells.has(id)) cells.set(id,[]);
          cells.get(id).push(p);
        }
        indexes.set(type,cells);
      }
      return indexes.get(type);
    }
    function nearby(place,type,arrivals) {
      const cells=index(type);
      const hits=[];
      const x=cell(place.lon),y=cell(place.lat);
      const add=p=>{
        const km=geo.distance(place,p);
        if(km<=radius) hits.push({p,km});
      };
      for(let i=x-1;i<=x+1;i++) for(let j=y-1;j<=y+1;j++){
        cells.get(key(i,j))?.forEach(add);
      }
      if(type==='visitors') for(const p of arrivals) if(!hits.some(h=>h.p===p)) add(p);
      hits.sort((a,b)=>a.km-b.km);
      if(!hits.length) return {weight:0,note:''};
      const {p,km}=hits[0];
      const where=p===place ? '이곳' : '직선 '+geo.describeDistance(km);
      const note=subjects[type]+' · '+p.name+' ('+where+')';
      const priority=type==='visitors' && (arrivals.has(place) || (!arrivals.size && p===place));
      // A nearby choice matters more than raw density in well-mapped areas.
      const weight=priority?1:.8*(1-km/radius)+.2*Math.min(1,hits.length/5);
      return {weight,note};
    }

    return (items,type,order,arrivals,limit=3)=>{
      if(!items.length || !Object.hasOwn(labels,type)) return items.slice(0,limit);
      const first=items[0];
      const count=first.distances.length;
      // Bound the largest possible detour introduced by the purpose preference.
      const cost=item=>{
        if(order==='rail') return item.worst/3;
        if(order==='travel'){
          if(item.hubsOnly) return item.effort/2;
          return item.effort/(item.anchor ? 1 : count*(item.trips?3:1.5));
        }
        if(order==='fair') return item.time.worst/8;
        if(order==='fast' || order==='changes') return item.time.total/(count*8);
        return (order==='average' ? item.average : item.max)/1.5;
      };
      const matches=items.map(item=>{
        const {weight,note}=nearby(item.place,type,arrivals);
        return {...item,purposeNote:note,score:cost(item)-weight};
      });
      const top=matches.sort((a,b)=>Number(!!a.conflict)-Number(!!b.conflict) ||
        (order==='changes' && a.time.changes-b.time.changes) || a.score-b.score).slice(0,limit);
      return top.some(item=>item.purposeNote) ? top : items.slice(0,limit);
    };
  }

  function metrics(item){
    if(item.time){
      const mean=Math.round(item.time.total/item.distances.length);
      return {mean,max:item.time.worst,label:'예상 평균 '+mean+'분 · 최장 '+item.time.worst+'분'};
    }
    return {mean:item.average,max:item.max,label:'직선 평균 '+geo.describeDistance(item.average)+' · 최대 '+geo.describeDistance(item.max)};
  }

  function compare(item,ranked){
    if(ranked.length<2) return '';
    const other=ranked[item===ranked[0]?1:0];
    if(!!item.time!==!!other.time) return '';
    const a=metrics(item), b=metrics(other);
    const timed=!!item.time;
    const difference=(value,base)=>{
      if(timed) return value-base;
      const shown=x=>x<.9995?Math.round(x*1000)/1000:Math.round(x*10)/10;
      return Math.round((shown(value)-shown(base))*1000)/1000;
    };
    const mean=difference(a.mean,b.mean),max=difference(a.max,b.max);
    const delta=x=>{
      if(!x) return '같아요';
      const amount=timed?Math.abs(x)+'분':geo.describeDistance(Math.abs(x));
      return amount+(x>0?' 늘어요':' 줄어요');
    };
    const worst=timed?'최장 시간은':'최대 거리는';
    const prefix=other.place.name+' 대비 ';
    if(!mean && !max) return prefix+'평균과 '+(timed?'최장 시간이':'최대 거리가')+' 같아요.';
    if(mean===max) {
      const amount=timed?Math.abs(mean)+'분':geo.describeDistance(Math.abs(mean));
      return prefix+(timed?'평균과 최장 시간이 ':'평균과 최대 거리가 ')+amount+'씩 '+(mean>0?'늘어요.':'줄어요.');
    }
    if(!mean) return prefix+worst+' '+delta(max)+'.';
    if(!max) return prefix+'평균은 '+delta(mean)+'.';
    const first=delta(mean).replace('늘어요','늘고').replace('줄어요','줄고');
    return prefix+'평균은 '+first+' '+worst+' '+delta(max)+'.';
  }
  return {labels,poolSize,build,metrics,compare};
})(typeof module==='undefined'?Meet:require('./meet.js'));
if(typeof module!=='undefined') module.exports=Purpose;
