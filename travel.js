'use strict';

const Travel = ((geo) => {
  const provinces = {
    서울:'서울특별시', 부산:'부산광역시', 대구:'대구광역시', 인천:'인천광역시',
    광주:'광주광역시', 대전:'대전광역시', 울산:'울산광역시', 세종:'세종특별자치시',
    경기:'경기도', 강원:'강원특별자치도', 충북:'충청북도', 충남:'충청남도',
    전북:'전북특별자치도', 전남:'전라남도', 경북:'경상북도', 경남:'경상남도', 제주:'제주특별자치도'
  };

  function regions(areas) {
    const names = new Set();
    for (const area of areas) {
      const parts = area.split(' ');
      names.add(parts[0]);
      if (parts.length > 2 && parts[1].endsWith('시')) names.add(parts.slice(0, 2).join(' '));
      names.add(area);
    }
    return [...names];
  }

  function findRegions(names, input) {
    let q = input.normalize('NFC').replace(/\s/g, '');
    for (const [short, full] of Object.entries(provinces)) {
      const alias = full.endsWith('시') ? short + '시' : short + '도';
      if (q.startsWith(full)) q = short + q.slice(full.length);
      else if (q.startsWith(alias)) q = short + q.slice(alias.length);
    }
    const matches = [];
    for (const region of names) {
      const compact = region.replaceAll(' ', '');
      const local = compact.slice(2);
      let score;
      if (q === compact) score = 0;
      else if (q === local || q === local.slice(0, -1)) score = 1;
      else if (compact.startsWith(q)) score = 2;
      else if (compact.includes(q) || compact.replace(/시(?=.)/, '').includes(q)) score = 3;
      else continue;
      matches.push({region, score});
    }
    return matches.sort((a,b) => a.score - b.score || a.region.length - b.region.length ||
      a.region.localeCompare(b.region, 'ko')).map(m => m.region);
  }

  // These are shortcuts to places, not a list of services or departure/arrival pairs.
  const hubs = {
    서울: ['서울역','용산역','청량리역','영등포역','수서역','서울고속버스터미널','센트럴시티터미널','동서울종합터미널','서울남부터미널','김포국제공항'],
    부산: ['부산역','구포역','부전역','부산종합버스터미널','부산서부시외버스터미널','김해국제공항'],
    대전: ['대전역','서대전역','대전복합터미널 서관','유성복합터미널'],
    대구: ['동대구역','서대구역','동대구터미널','대구국제공항'],
    광주: ['광주송정역','광주역','광주공항'], 울산: ['울산역','태화강역','울산공항'],
    경기: ['광명역','수원역','동탄역','평택지제역','행신역','부발역'],
    충북: ['오송역','충주역','제천역','청주국제공항'], 충남: ['천안아산역','공주역','계룡역','논산역'],
    경북: ['경주역','포항역','안동역','영주역'], 경남: ['창원중앙역','창원역','마산역','진주역','밀양역','진영역'],
    전북: ['전주역','익산역','남원역','정읍역'], 전남: ['목포역','여수엑스포역','순천역','나주역','여천역'],
    강원: ['강릉역','원주역','평창역','정동진역','동해역'], 세종: ['세종고속시외버스터미널'],
    인천: ['인천국제공항','인천종합터미널'], 제주: ['제주국제공항','제주시외버스터미널','서귀포시외버스터미널']
  };
  const sights = {
    서울: ['경복궁','서울숲','북촌한옥마을','광화문광장','남산서울타워','여의도한강공원','덕수궁','명동역'],
    부산: ['해운대 해수욕장','광안리해수욕장','감천문화마을','자갈치시장'],
    대전: ['엑스포과학공원'], 대구: ['서문시장','이월드'], 인천: ['송도 센트럴파크'],
    광주: ['국립아시아문화전당'], 울산: ['태화강 국가정원','대왕암공원'], 세종: ['세종호수공원'],
    경기: ['화성행궁','수원화성'], 강원: ['경포해수욕장'], 경북: ['불국사'],
    제주: ['성산일출봉','협재 해수욕장','동문시장']
  };
  const srt = new Set(['수서역','동탄역','평택지제역','천안아산역','오송역','대전역',
    '서대구역','동대구역','경주역','울산역','부산역','공주역','익산역','정읍역','광주송정역','나주역','목포역',
    '전주역','남원역','곡성역','구례구역','순천역','여천역','여수엑스포역','밀양역','진영역','창원중앙역',
    '창원역','마산역','진주역','포항역']);
  const airports = ['김포국제공항','인천국제공항','김해국제공항','제주국제공항','광주공항','울산공항',
    '양양국제공항','원주공항','청주국제공항','여수공항','사천공항','대구국제공항','무안국제공항'];

  const provinceOf = region => region.split(' ')[0];
  const origin = row => row.arrival?.place || row.place;

  function shortcuts(places, names, region) {
    const local = places.filter(p => geo.within(p, region));
    return names.map(name => local.find(p => p.name === name)).filter(Boolean);
  }

  function firstStops(groups, region) {
    const list = [...groups.site, ...groups.park, ...groups.station, ...groups.terminal];
    return shortcuts(list, [...(sights[provinceOf(region)] || []), ...hubs[provinceOf(region)]], region).slice(0, 8);
  }

  function landmarks(groups,province) {
    return shortcuts([...groups.site,...groups.park],sights[province]||[],province);
  }

  function searchArrival(list,mode,q) {
    const terminals={동서울터미널:'동서울종합터미널', 고터:'서울고속버스터미널', 고속터미널:'서울고속버스터미널'};
    if(mode==='버스' && Object.hasOwn(terminals,q)) q=terminals[q];
    if(mode==='항공') q=q.replace(/^(김포|인천|제주|청주|김해|대구|양양|무안)공항$/, '$1국제공항');
    return geo.search(list,q);
  }

  function arrivals(places, mode, region, departure) {
    const province = provinceOf(region);
    if (mode === '항공') {
      const near = ['경기','서울','인천'].includes(province) ? ['김포국제공항','인천국제공항'] : [];
      return places.filter(p => geo.within(p, province) || near.includes(p.name))
        .sort((a,b) => Number(geo.within(b, province)) - Number(geo.within(a, province)));
    }
    const names = [...hubs[province]];
    if (province === '서울') {
      if (mode === 'SRT') names.unshift('수서역');
      else if (/^(전북|전남|광주)/.test(departure.area)) names.unshift('용산역');
      else if (/^(강원|경북 (안동|영주))/.test(departure.area)) names.unshift('청량리역');
    }
    let nearby = shortcuts(places, names, province);
    if (mode === 'SRT') nearby = nearby.filter(p => srt.has(p.name));
    if (mode === 'KTX') nearby = nearby.filter(p => p.name !== '광주역');
    const local = nearby.filter(p => geo.within(p, region));
    const terminals = mode === '버스' ? places.filter(p => geo.within(p, region) && /터미널|시외버스/.test(p.name)) : [];
    return [...new Set([...local, ...terminals, ...nearby])].slice(0, 8);
  }

  function nearestStop(place, stations) {
    if (place?.lines?.length) return place;
    if (!place) return;
    let result, best = 1;
    for (const station of stations) {
      if (!station.lines?.length) continue;
      const km = geo.distance(place, station);
      if (km < best) {
        result = station;
        best = km;
      }
    }
    return result;
  }

  function rank({rows, candidates, category, region, plan, metro, limit=3}) {
    const origins = rows.map(origin);
    const province = provinceOf(region);
    const outside = rows.every(row => !row.arrival && row.place.area && !geo.within(row.place, province));
    const arrivals = rows.filter(row => row.arrival);
    let results = metro;
    let anchor, hubsOnly = false;
    if (!metro.length) {
      let local = candidates[category].filter(place => geo.within(place, region));
      // If nobody knows where they will arrive, don't let long-distance straight lines
      // pull a city trip to the outskirts. Use the first visit or a local interchange.
      if (outside) {
        anchor = plan;
        if (!anchor) {
          const major = shortcuts(candidates.station, hubs[province], region);
          if (major.length && category === 'station') {
            local = major;
            hubsOnly = true;
          } else if (major.length && (region.includes(' ') || provinces[region]?.endsWith('시'))) {
            major.sort((a,b) => (b.lines?.length || 0) - (a.lines?.length || 0) ||
              geo.distancesTo(origins, a).average - geo.distancesTo(origins, b).average);
            anchor = major[0];
          }
        }
      }
      results = local.map(place => geo.distancesTo(origins, place));
    }
    for (const item of results) {
      item.staying = arrivals.filter(row => row.arrival.place === item.place).length;
      if (item.trips) {
        const extra = arrivals.length - item.staying;
        item.effort = item.total + 3 * extra + (item.onward?.cost || 0);
      } else if (anchor) {
        item.anchor = anchor;
        item.effort = geo.distance(item.place, anchor);
      } else if (hubsOnly) {
        item.hubsOnly = true;
        item.effort = -(item.place.lines?.length || 0);
      } else {
        item.effort = item.average * rows.length + (plan ? geo.distance(item.place, plan) : 0);
      }
    }
    return results.sort((a,b) => a.effort - b.effort || b.staying - a.staying ||
      (a.worst || 0) - (b.worst || 0) || a.average - b.average || a.max - b.max).slice(0, limit);
  }

  return { provinces, hubs, regions, findRegions, firstStops, landmarks, searchArrival, arrivals, airports, origin, nearestStop, rank };
})(typeof module === 'undefined' ? Meet : require('./meet.js'));

if (typeof module !== 'undefined') module.exports = Travel;
