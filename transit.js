'use strict';

const Transit = ((geo) => {
  const transfer = 300;
  const walking = km => Math.ceil(km * 1.25 / 4.5 * 3600);
  const modes = {schedule:'시간표', typical:'구간 기준', estimate:'거리 추정', walk:'도보 추정', manual:'직접 입력', same:'같은 장소'};
  const dayFor = (date,offset=0) => ['END','DAY','DAY','DAY','DAY','DAY','SAT'][
    (new Date(date + 'T12:00:00Z').getUTCDay()+7+offset)%7];
  const arex = [330,180,240,210,480,270,330,360,150,420,210,180,240];

  function build(stations, lines, seconds, days) {
    const ids = new Map(stations.map((p,i)=>[p,i]));
    const edges = stations.map(()=>[]);
    const scheduled = new Set();
    const nearest = new WeakMap();
    let timetableDay, timetable;

    for (const [key,[line, stops, oneWay=0]] of lines.entries()) {
      function add(a,b,i) {
        const code = [line[0],a,b].join();
        const actual = seconds[code];
        if (actual) scheduled.add(a);
        const airport = line === '공항철도';
        const time = actual || (airport && arex[i]) ||
          Math.round(45 + geo.distance(stations[a], stations[b]) * 90);
        edges[a].push({to:b, line, key, time, scheduled:!!actual, estimate:!actual && !airport});
      }
      for (let i=1;i<stops.length;i++) {
        add(stops[i-1], stops[i], i-1);
        if (i>oneWay) add(stops[i], stops[i-1], i-1);
      }
    }

    const cells=new Map();
    const cell=value=>Math.floor(value*50);
    for(const [i,p] of stations.entries()){
      if(!edges[i].length) continue;
      const key=cell(p.lon)*10000+cell(p.lat);
      if(!cells.has(key)) cells.set(key,[]);
      cells.get(key).push(i);
    }
    function connect(place) {
      if (nearest.has(place)) return nearest.get(place);
      const id = ids.get(place);
      let result = edges[id]?.length ? {id,walk:0} : null;
      if (!result) {
        let best = 1.25;
        const x=cell(place.lon),y=cell(place.lat);
        for(let a=x-1;a<=x+1;a++) for(let b=y-1;b<=y+1;b++){
          const nearby=cells.get(a*10000+b);
          if(!nearby) continue;
          for (const i of nearby) {
            const km = geo.distance(stations[i],place);
            if (km < best) { best = km; result = {id:i,walk:walking(km)}; }
          }
        }
      }
      nearest.set(place,result);
      return result;
    }

    const staticRoutes=new Map();
    function typical(start, fewest, graph=edges) {
      const routeKey=start*4+(fewest?1:0)+(graph===edges?0:2);
      if(staticRoutes.has(routeKey)) return staticRoutes.get(routeKey);
      const best = [], seen = new Map(), open = [];
      const cmp = (a,b) => (fewest && a.transfers-b.transfers) || a.sec-b.sec || a.transfers-b.transfers;
      function add(item) {
        const key = item.id * (lines.length + 1) + item.key;
        if (seen.has(key) && cmp(seen.get(key),item)<=0) return;
        seen.set(key,item);
        if (!best[item.id] || cmp(best[item.id],item)>0) best[item.id]=item;
        let lo=0,hi=open.length;
        while (lo<hi) {
          const mid = (lo+hi)>>1;
          if (cmp(open[mid],item)>0) lo=mid+1;
          else hi=mid;
        }
        open.splice(lo,0,item);
      }
      add({id:start,key:-1,sec:0,transfers:0,via:[],mode:'typical',scheduled:true});
      while (open.length) {
        const trip = open.pop();
        for (const e of graph[trip.id]) {
          const change = trip.key!==-1 && trip.key!==e.key;
          const extra = trip.key===-1 ? 0 : change ? transfer : 30;
          const via = trip.key===e.key ? trip.via : trip.via.concat((change ? stations[trip.id].name + '에서 ' : '') + e.line);
          add({id:e.to, key:e.key, sec:trip.sec+extra+e.time, via, scheduled:trip.scheduled && e.scheduled,
            transfers:trip.transfers+Number(change), mode:e.estimate ? 'estimate' : trip.mode});
        }
      }
      if(staticRoutes.size>=8) staticRoutes.delete(staticRoutes.keys().next().value);
      staticRoutes.set(routeKey,best);
      return best;
    }

    function segments(day, previous) {
      if (day+previous!==timetableDay) {
        timetableDay=day+previous;
        timetable=[];
        function addRuns(runs,offset,idBase){
          runs.forEach((run,train)=>{
            for (let i=3;i<run.length;i+=3) {
              if(run[i-1]<offset) continue;
              timetable.push({train:train+idBase,line:run[0],from:run[i===3?1:i-3],dep:run[i-1]-offset,to:run[i],arr:run[i+1]-offset});
            }
          });
        }
        addRuns(days[previous]||[],86400,days[day].length);
        addRuns(days[day],0,0);
        timetable.sort((a,b)=>a.dep-b.dep);
      }
      return timetable;
    }

    const timedRoutes=new Map();
    function scheduledTrips(start, day, previous, release) {
      const key=[day,previous,start,release].join('/');
      if(timedRoutes.has(key)) return timedRoutes.get(key);
      const best=[], riding=[];
      best[start]={end:release,transfers:-1,via:[]};
      const runs=segments(day,previous);
      let lo=0,hi=runs.length;
      while(lo<hi){
        const middle=(lo+hi)>>>1;
        if(runs[middle].dep<release) lo=middle+1;
        else hi=middle;
      }
      for(let i=lo;i<runs.length;i++){
        const seg=runs[i];
        const source=best[seg.from];
        let ride=riding[seg.train];
        if (source && source.end + (seg.from===start ? 0 : transfer)<=seg.dep &&
            (!ride || source.transfers+1<ride.transfers)) {
          const via=source.via.concat((source.via.length ? stations[seg.from].name+'에서 ' : '')+seg.line+'호선');
          ride = riding[seg.train] = {via, transfers:source.transfers+1, board:source.board ?? seg.dep/60};
        }
        if (!ride) continue;
        const prev=best[seg.to];
        if (!prev || seg.arr<prev.end || seg.arr===prev.end && ride.transfers<prev.transfers) {
          best[seg.to]={...ride, end:seg.arr, sec:seg.arr-release, mode:'schedule'};
        }
      }
      if(timedRoutes.size>=8) timedRoutes.delete(timedRoutes.keys().next().value);
      timedRoutes.set(key,best);
      return best;
    }

    function from(place, {minute,day,previous=day==='END'?'SAT':'DAY',arrival=false,fewest=false}={}) {
      const start=connect(place);
      const typicalRoutes=start && typical(start.id,fewest);
      const gate=arrival ? transfer : 0;
      const timed=start && !fewest && Number.isInteger(minute) && days[day] && scheduled.has(start.id)
        ? scheduledTrips(start.id,day,previous,minute*60+start.walk+gate) : null;
      return dest=>{
        const km=geo.distance(place,dest);
        if (km<.001) return {minutes:0,transfers:0,mode:'same',via:[]};
        const onFoot=km<=2 ? {minutes:Math.ceil(walking(km)/60),transfers:0,mode:'walk',via:[]} : null;
        if (!start) return onFoot;
        const end=connect(dest);
        if (!end || start.id===end.id) return onFoot;
        let trip=typicalRoutes[end.id];
        if (!trip) return onFoot;
        if (timed && trip.scheduled) {
          trip=timed[end.id];
          if (!trip) return onFoot;
        }
        const minutes=Math.ceil((trip.sec+start.walk+end.walk+gate)/60);
        if (onFoot && (fewest && trip.transfers>0 || onFoot.minutes<=minutes)) return onFoot;
        return {minutes, mode:trip.mode, board:trip.board, via:trip.via, transfers:trip.transfers,
          walk:Math.ceil((start.walk+end.walk)/60), access:start.walk ? stations[start.id].name : '',
          exit:end.walk ? stations[end.id].name : ''};
      };
    }
    let inbound;
    function arriveBy(dest,{minute,day,previous,arrival=false}) {
      const gate=arrival ? transfer : 0;
      if(!inbound){
        inbound=stations.map(()=>[]);
        edges.forEach((list,id)=>list.forEach(e=>inbound[e.to].push({...e,to:id})));
      }
      const id=ids.get(dest);
      const end=inbound[id]?.length?{id,walk:0}:connect(dest);
      const routes=end && typical(end.id,false,inbound);
      const latest=[];
      if(end && days[day] && inbound[end.id].some(e=>e.scheduled)) {
        const runs=segments(day,previous);
        const aboard=new Set();
        latest[end.id]=minute*60-end.walk;
        for(let i=runs.length-1;i>=0;i--){
          const seg=runs[i];
          if(!aboard.has(seg.train)){
            const leave=latest[seg.to];
            if(leave==null || seg.arr+(seg.to===end.id?0:transfer)>leave) continue;
            aboard.add(seg.train);
          }
          if(latest[seg.from]==null || latest[seg.from]<seg.dep) latest[seg.from]=seg.dep;
        }
      }
      return place=>{
        const km=geo.distance(place,dest);
        if(km<.001) return {minutes:0,mode:'same'};
        const foot=km<=2?{minutes:Math.ceil(walking(km)/60),mode:'walk'}:null;
        const start=connect(place);
        const trip=start && routes?.[start.id];
        if(!trip || start.id===end.id) return foot;
        let leg;
        if(trip.scheduled && latest[end.id]!=null) {
          if(latest[start.id]==null) return foot;
          leg={minutes:minute-Math.floor((latest[start.id]-start.walk-gate)/60),mode:'schedule'};
        } else {
          leg={minutes:Math.ceil((trip.sec+start.walk+end.walk+gate)/60),mode:trip.mode};
        }
        return foot && foot.minutes<=leg.minutes ? foot : leg;
      };
    }
    return {from,arriveBy};
  }

  function summarize(legs) {
    if (!legs.every(Boolean)) return null;
    const minutes = legs.map(t=>t.minutes);
    return {total:minutes.reduce((a,b)=>a+b,0), worst:Math.max(...minutes),
      changes:legs.every(t=>t.transfers!=null) ? legs.reduce((sum,t)=>sum+t.transfers,0) : null};
  }

  const sorts=['fast','fair','changes'];
  function rank(origins, candidates, lookups, region, order, limit=3, fits) {
    const results=[];
    for (const place of candidates) {
      if (!geo.within(place,region)) continue;
      const legs=lookups.map(fn=>fn(place));
      const time=summarize(legs);
      if (time && (order!=='changes' || time.changes!=null)) {
        results.push({...geo.distancesTo(origins,place),legs,time,conflict:fits ? !fits(legs) : false});
      }
    }
    results.sort(({time:a,conflict:x},{time:b,conflict:y})=>x-y || (order==='changes' && a.changes-b.changes) ||
      (order==='fair' && a.worst-b.worst) || a.total-b.total || a.worst-b.worst);
    return results.slice(0,limit);
  }
  return {dayFor,modes,build,sorts,rank,summarize};
})(typeof module === 'undefined' ? Meet : require('./meet.js'));
if (typeof module !== 'undefined') module.exports=Transit;
