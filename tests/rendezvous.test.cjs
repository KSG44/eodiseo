const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {gunzipSync}=require('node:zlib');
const Rendezvous=require('../rendezvous.js');

const source=readFileSync(require.resolve('../data/places.js'),'utf8');
const catalog=JSON.parse(gunzipSync(Buffer.from(source.split('"')[1],'base64')));
const stations=catalog.groups.station.map(([name,x,y,a])=>({
  name,kind:'station',area:catalog.areas[a],lat:(3700000+y)/100000,lon:(12700000+x)/100000
}));

test('실제 역 데이터에서 안내 지점을 식별하고 동명 역과 다른 업종을 구분한다',()=>{
  const labels=stations.filter(place=>Rendezvous.label(place));
  assert.equal(labels.length,22);
  const station=name=>stations.find(p=>p.name===name && p.area.startsWith('서울 '));
  assert.match(Rendezvous.label(station('서울역')),/2층.*트래블센터/);
  assert.match(Rendezvous.label(station('이태원역')),/1번 출구/);
  assert.match(Rendezvous.label(station('시청역')),/서울광장/);
  assert.equal(Rendezvous.label({...station('서울역'),kind:'cafe'}),'');
  for(const name of ['시청역','용산역']){
    const other=stations.find(p=>p.name===name && !p.area.startsWith('서울 '));
    assert.equal(Rendezvous.label(other),'');
  }
});

test('카카오맵 길찾기에 목적지만 넣고 장소 이름을 인코딩한다',()=>{
  const url=new URL(Rendezvous.directions({name:'마실 곳 / #1 & B',lat:37,lon:127}));
  assert.equal(url.origin,'https://map.kakao.com');
  assert.equal(decodeURIComponent(url.pathname),'/link/to/마실 곳 / #1 & B,37,127');
  assert.equal(url.search+url.hash,'');
});
