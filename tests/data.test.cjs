const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { gunzipSync } = require('node:zlib');
const { buildRail, rank, search, within } = require('../meet.js');
const Travel = require('../travel.js');

const dataDir = path.resolve(__dirname, '../data');
const read = filename => fs.readFileSync(path.join(dataDir, filename), 'utf8');
const unpack = data => JSON.parse(gunzipSync(Buffer.from(data, 'base64')).toString());
const catalog = unpack(read('places.js').match(/^const placeData = "([A-Za-z0-9+/=]+)";/)[1]);
const places = Object.entries(catalog.groups).flatMap(([kind, group]) =>
  group.map(([name,x,y,a,street,aliases]) => ({
    kind, name, area:catalog.areas[a], street, aliases,
    lon:(12700000 + x) / 1e5, lat:(3700000 + y) / 1e5
  })));
const stations = places.filter(p => p.kind === 'station');
const named = name => stations.find(p => p.name === name);
const rail = buildRail(stations, catalog.lines);
for (const [line, ids] of catalog.lines) {
  const label = line.replace(/호선 .+지선$/, '호선');
  for (const id of ids) {
    const lines = stations[id].lines ??= [];
    if (!lines.includes(label)) lines.push(label);
  }
}

test('장소의 지역명과 좌표 및 노선의 역 참조가 유효하다', () => {
  for (const p of places) {
    assert.ok(p.name.length && p.area.length && p.lat >= 33 && p.lat <= 39 && p.lon >= 124 && p.lon < 132, p.name);
  }
  for (const [line, ids, oneWayEdges = 0] of catalog.lines) {
    assert.ok(line && ids.length >= 2 && oneWayEdges < ids.length);
    assert.ok(ids.every(id => Number.isInteger(id) && !!stations[id]), line);
  }
});

test('폐쇄나 공사 중임을 알리는 이름은 추천 후보에 넣지 않는다', () => {
  const unavailable = places.filter(p =>
    ['station','terminal','food','cafe','park'].includes(p.kind) &&
    /공사\s*중|폐업|폐쇄|폐점|조성사업/.test(p.name));
  assert.deepEqual(unavailable, []);
});

test('실제 역명과 지역, 약칭, 동네, 주요 장소로 출발지를 찾는다', () => {
  for (const [query, name, city] of [
    ['홍대', '홍대입구역', '서울'], ['부산 시청역','시청역','부산'], ['판교역','판교역','경기'],
    ['인천공항','인천국제공항','인천'], ['코엑스','코엑스','서울'], ['연남동','연남동','서울'],
    ['ㄱㄴㅇ','강남역','서울'], ['울릉도','울릉도','경북']
  ]) {
    const [found] = search(places, query);
    assert.equal(found.name, name, query);
    assert.ok(found.area.startsWith(city), query + ' ' + found.area);
  }
  const two = search(places,'신촌역').filter(p => p.name === '신촌역');
  assert.equal(two.length, 2);
  assert.notEqual(two[0].area, two[1].area);
  assert.equal(search(places,'서울역').filter(p => p.name === '서울역').length, 1);
});

test('서로 다른 권역의 동명 역을 환승역으로 연결하지 않는다', () => {
  assert.deepEqual(rail([named('서울역'),named('부산역')]), []);
  for (const [from, to, area] of [
    ['서울역','강남역','서울'], ['서면역','해운대역','부산'], ['상무역','광주송정역','광주'],
    ['판암역','반석역','대전'], ['상인역','범어역','대구']
  ]) {
    const results = rail([named(from),named(to)]);
    assert.equal(results.length, 3, area);
    assert.ok(results.every(item => item.place.area.startsWith(area)), area);
  }
});

test('지하철과 직선거리 기준은 각자 다른 경로와 장소를 추천한다', () => {
  const people = ['서울역','강남역'].map(named);
  const [first] = rail(people);
  assert.equal(first.place.name, '사당역');
  assert.deepEqual(first.trips.map(t => t.stops), [7,4]);
  assert.deepEqual(first.trips.map(t => t.legs), [['4호선'], ['2호선']]);
  assert.notEqual(rank(people,stations,'balanced')[0].place, first.place);
});

test('지역 지도 파일을 모두 해제할 수 있으며 실제 도형과 경계가 있다', () => {
  const regions = JSON.parse(read('regions.js').replace(/^const mapRegions = /,'').replace(/;\s*$/,''));
  const names = [...regions.map(r => r[0]),'country'];
  assert.deepEqual(fs.readdirSync(path.join(dataDir,'map')).sort(), names.map(n => n + '.js').sort());
  for (const key of names) {
    const [, ref, data] = read('map/' + key + '.js').match(/^EodiseoMap\.register\("(\w+)","([A-Za-z0-9+/=]+)"\);/);
    assert.equal(ref, key);
    const tile = unpack(data);
    const layers = Object.values(tile);
    assert.ok(layers.length, key);
    for (const layer of layers) for (const [l,b,r,t,commands] of layer) {
      assert.ok(l <= r && b <= t && /^M[\d MZ-]+$/.test(commands), key);
    }
  }
});

test('시·도와 시·군·구를 구분하고 긴 명칭과 하위 행정구역을 찾는다', () => {
  const names = Travel.regions(catalog.areas);
  assert.equal(Object.keys(Travel.provinces).length, 17);
  for (const [short, full] of Object.entries(Travel.provinces)) {
    assert.equal(Travel.findRegions(names, full)[0], short);
  }
  for (const [query, region] of [
    ['서울시 종로구','서울 종로구'], ['경기도 수원','경기 수원시'], ['광주광역시','광주'],
    ['경기 광주','경기 광주시'], ['강원도 강릉','강원 강릉시'], ['해운대','부산 해운대구'],
    ['세종','세종'], ['수원 영통','경기 수원시 영통구']
  ]) assert.equal(Travel.findRegions(names, query)[0], region, query);
  for (const area of catalog.areas) assert.ok(names.includes(area));
  assert.ok(within(named('수원역'), '경기 수원시'));
  assert.ok(!within(named('경기광주역'), '광주'));
});

test('서울 도착역은 승차권에 맞게 선택하며 출발지와 교통편별 바로가기를 제공한다', () => {
  for (const [mode, departure, expected] of [
    ['KTX','부산역','서울역'], ['KTX','전주역','용산역'], ['KTX','강릉역','청량리역'], ['SRT','대전역','수서역']
  ]) {
    const list = Travel.arrivals(stations, mode, '서울', named(departure));
    assert.equal(list[0].name, expected);
    assert.ok(list.every(place => within(place,'서울')));
    assert.equal(new Set(list).size, list.length);
  }
  assert.deepEqual(Travel.arrivals(stations,'KTX','제주',named('서울역')), []);
});

test('부산과 대전에서 서울역에 도착한 뒤 홍대 일행을 만나 경복궁으로 간다', () => {
  const rows = ['부산역','대전역','홍대입구역'].map(name => ({place:named(name)}));
  const plan = places.find(p => p.name === '경복궁' && p.kind === 'site' && within(p,'서울'));
  const next = Travel.nearestStop(plan, stations);
  assert.equal(next.name, '경복궁역');
  const route = () => {
    const metro = rail(rows.map(Travel.origin), {region:'서울', onward:next, all:true});
    return Travel.rank({rows, candidates:{station:stations}, category:'station', region:'서울', plan, metro});
  };
  for (const row of rows.slice(0,2)) row.arrival = {mode:'KTX', place:named('서울역')};
  const [first] = route();
  assert.equal(first.place.name, '서울역');
  assert.deepEqual(first.trips.map(t => t.stops), [0,0,2]);
  assert.deepEqual(first.trips[2].legs, ['공항철도']);
  assert.deepEqual(first.onward, {stops:5, cost:8, legs:['1호선','종로3가역에서 3호선']});
  assert.equal(first.staying, 2);
  assert.equal(first.effort, 10);
  for (const row of rows.slice(0,2)) row.arrival.place = named('용산역');
  assert.equal(route()[0].place.name, '용산역');
  assert.equal(rows[0].place.name, '부산역');
});

test('도착지가 미정이어도 외곽으로 쏠리지 않고 첫 일정이나 주요 환승지 주변을 추천한다', () => {
  const rows = ['부산역','동대구역'].map(name => ({place:named(name)}));
  const candidates = {station:stations, cafe:places.filter(p => p.kind === 'cafe')};
  const options = {rows, candidates, category:'station', region:'서울', metro:[]};
  const [hub] = Travel.rank(options);
  assert.ok(hub.hubsOnly);
  assert.ok(hub.place.lines.length >= 3);
  assert.equal(Travel.rank({...options,category:'cafe'})[0].anchor, hub.place);
  const plan = places.find(p => p.name === '경복궁' && p.kind === 'site');
  const [visit] = Travel.rank({...options,plan});
  assert.equal(visit.place.name,'경복궁역');
  assert.equal(visit.anchor, plan);
  assert.deepEqual(Travel.rank({...options,region:'부산 영도구'}), []);
});
