const test = require('node:test');
const assert = require('node:assert/strict');
const { distance, rank, search, describeDistance, buildRail } = require('../meet.js');

function place(name, lon, area = '서울 중구', kind = 'station') {
  return { name, area, kind, lon, lat: 37 };
}

test('거리 균형은 가장 멀리 오는 사람의 거리를 줄인다', () => {
  const west = place('서쪽', 126.9);
  const east = place('동쪽', 127.1);
  const middle = place('중앙', 127);
  const group = [west, west, east];
  const balanced = rank(group, [west, east, middle], 'balanced');
  assert.equal(balanced[0].place, middle);
  assert.equal(balanced[0].distances.length, 3);
  assert.ok(balanced[0].max > 8.8 && balanced[0].max < 9);
  const efficient = rank(group, [east, middle, west], 'average');
  assert.equal(efficient[0].place, west);
  assert.ok(efficient[0].average < 6);
  assert.equal(rank([east, west], [west, east, middle], 'average')[0].place, middle);
});

test('한 곳에 모인 경우와 추천할 곳이 없는 경우를 구분한다', () => {
  const meeting = place('같은 장소', 127);
  assert.equal(distance(meeting, meeting), 0);
  assert.equal(rank([meeting, meeting], [meeting], 'balanced')[0].max, 0);
  assert.deepEqual(rank([meeting, meeting], [place('다른 도시', 129)], 'balanced'), []);
  assert.equal(describeDistance(.243), '243m');
  assert.equal(describeDistance(6.832), '6.8km');
});

test('역 이름, 초성, 지역명과 동명 역 검색', () => {
  const north = place('시청역', 126.98);
  const south = place('시청역', 129.07, '부산 연제구');
  const gangnam = place('강남역', 127.03, '서울 강남구');
  const cafe = place('강남역점', 127.03, '서울 강남구', 'cafe');
  const data = [cafe, north, south, gangnam];
  assert.equal(search(data, '강남')[0], gangnam);
  assert.equal(search(data, 'ㄱㄴㅇ')[0], gangnam);
  assert.equal(search(data, ' 부산 시청역 ')[0], south);
  assert.deepEqual(search(data, '시청역'), [north, south]);
  assert.deepEqual(search(data, '없는이름'), []);
});

test('지하철은 같은 역의 환승과 다른 노선의 동명 역을 구분한다', () => {
  const stops = ['A', '가', '환승', '나', 'B', '환승', '외부'].map((name, i) => place(name, 126.9 + i / 100));
  const rail = buildRail(stops, [['1호선', [0, 1, 2]], ['2호선', [2, 3, 4]], ['지선', [5, 6]]]);
  const [best] = rail([stops[0], stops[4]]);
  assert.equal(best.place, stops[2]);
  assert.deepEqual(best.trips.map(t => t.stops), [2, 2]);
  assert.deepEqual(best.trips.map(t => t.legs.length), [1, 1]);
  const [same] = rail([stops[0], stops[0]]);
  assert.equal(same.trips[0].stops, 0);
  assert.deepEqual(rail([stops[2], stops[5]]), []);
  assert.deepEqual(rail([stops[2], place('카페', 127)]), []);
});

test('순환선의 단방향 구간을 역주행하지 않는다', () => {
  const stops = ['A','B','C','D','E'].map((name, i) => place(name, 126.9 + i / 100));
  const rail = buildRail(stops, [['순환', [0, 1, 2, 3, 0, 4], 4]]);
  const view = rail([stops[1], stops[4]]);
  const via = view.find(result => result.place === stops[0]);
  assert.deepEqual(via.trips.map(t => t.stops), [3, 1]);
});

test('첫 일정으로 가는 편도 구간과 환승 안내를 진행 방향으로 계산한다', () => {
  const stops = ['A','B','C','D','E','F'].map((name, i) => place(name, 126.9 + i / 100));
  const rail = buildRail(stops, [
    ['순환', [0, 1, 2, 3, 0], 4], ['1호선', [0, 4]], ['2호선', [4, 5]]
  ]);
  const list = rail([stops[0],stops[3]], {onward:stops[5], all:true});
  assert.equal(list.length, 6);
  const b = list.find(item => item.place === stops[1]);
  assert.deepEqual(b.onward, {cost:11, stops:5, legs:['순환','A에서 1호선','E에서 2호선']});
  assert.equal(list.find(item => item.place === stops[5]).onward.stops, 0);
  assert.deepEqual(rail([stops[1],stops[3]], {onward:place('없음', 127)}), []);
});

test('만날 지역을 정하면 거리순과 지하철순 모두 지역 안에서 세 곳을 고른다', () => {
  const stops = ['A','B','C','D','E','F','G'].map((name,i) =>
    place(name, 126 + i * .1, i < 4 ? '경기 의정부시' : '서울 도봉구'));
  const rail = buildRail(stops, [['1호선',[0,1,2,3,4,5,6]]]);
  const people = stops.slice(0,2);
  for (const list of [
    rank(people, stops, 'balanced', '서울'), rank(people, stops, 'average', '서울 도봉구'),
    rail(people, {region:'서울'})
  ]) {
    assert.deepEqual(list.map(item => item.place.name), ['E','F','G']);
  }
  assert.deepEqual(rail(people, {region:'부산'}), []);
  assert.deepEqual(rank(people, stops, 'balanced', '서울 도봉'), []);
});

test('검색을 반복해도 초성, 도로명, 별칭, 지역 접두어와 동일 점수 순서를 유지한다', () => {
  const north = place('시청역', 126.98);
  const south = place('시청역', 129.07, '부산 연제구');
  const cafe = {...place('봄·카페',127,'서울 중구','cafe'), street:'세종대로 123-1', aliases:['봄 (본점)','Spring Café']};
  const same = place('봄 (본점)',127);
  const data = [cafe, north, south, same];
  const queries = [
    ['서', []], ['세종대',[cafe]], ['시청',[north,south]], ['봄본점',[same,cafe]],
    ['ㅂㅋㅍ',[cafe]], ['서울 중구 세종대로1231',[cafe]], ['연제구 시청',[south]],
    ['spring cafe\u0301',[cafe]], ['봄카페',[cafe]], ['서울 시청역',[north]]
  ];
  for (let i=0; i<2; i++) for (const [query,expected] of queries)
    assert.deepEqual(search(data,query),expected,query);
  data.reverse();
  assert.deepEqual(search(data,'시청'),[south,north]);
  assert.deepEqual(search([south],'시청'),[south]);
});
