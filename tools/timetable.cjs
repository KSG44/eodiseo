'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {gunzipSync, gzipSync} = require('node:zlib');
const root = path.join(__dirname, '..', 'data');
const catalog = JSON.parse(gunzipSync(Buffer.from(fs.readFileSync(path.join(root, 'places.js'), 'utf8').split('"')[1], 'base64')));
const names = new Map(), pairs = new Set();
for (const [line, ids, oneWay = 0] of catalog.lines) {
  if (!/^[1-9]호선/.test(line) || !ids.some(id => catalog.areas[catalog.groups.station[id][3]].startsWith('서울 '))) continue;
  ids.forEach((id, i) => {
    const name = catalog.groups.station[id][0];
    names.set(line[0] + name, id);
    if (i) pairs.add([line[0], ids[i-1], id].join());
    if (i > oneWay) pairs.add([line[0], id, ids[i-1]].join());
  });
}
const seconds = v => v ? v.split(':').reduce((n,t) => 60*n + Number(t), 0) : null;
const grouped = new Map();
const days = {DAY:[], SAT:[], END:[]};
for (const row of fs.readFileSync(process.argv[2], 'utf8').trim().split(/\r?\n/).slice(1)) {
  const fields = row.replaceAll('"','').split(',');
  if (fields.length !== 12) throw Error('시간표 열 수 확인');
  const [,line,,station,day,dir,express,train,arrival,departure] = fields;
  if (!Object.hasOwn(days,day) || express !== '0') continue;
  const name = station === '총신대입구' ? '이수' : station;
  const id = names.get(line + name + '역') ?? names.get(line + name);
  const key = [day,line,dir,train].join('|');
  if (!grouped.has(key)) grouped.set(key, []);
  const a = seconds(arrival) || seconds(departure), d = seconds(departure) || seconds(arrival);
  if (!a && !d) continue;
  if (a == null || a > d || d > 27*3600 || !Number.isInteger(d)) throw Error('시각 확인 ' + fields[0]);
  grouped.get(key).push({id,a,d});
}
const samples = new Map();
let badPairs = 0;
for (const [key, stops] of grouped) {
  const [day, line] = key.split('|');
  stops.sort((a,b) => a.a-b.a);
  let run;
  for (let i=1; i<stops.length; i++) {
    const from = stops[i-1], to = stops[i], sec = to.a-from.d;
    const pair = [line,from.id,to.id].join();
    if (!pairs.has(pair) || sec < 25 || sec > 900) {
      run = null;
      if (from.id != null && to.id != null) badPairs++;
      continue;
    }
    if (!run) {
      run = [Number(line),from.id,from.d];
      days[day].push(run);
    }
    run.push(to.id,to.a,to.d);
    if (!samples.has(pair)) samples.set(pair,[]);
    samples.get(pair).push(sec);
  }
}
const typical = {};
for (const [pair, values] of samples) {
  values.sort((a,b) => a-b);
  typical[pair] = values[Math.floor(values.length/2)];
}
for (const [day,runs] of Object.entries(days)) {
  if (runs.length < 1000) throw Error('시간표 누락 ' + day);
  console.log(day, runs.length, 'runs', runs.reduce((sum,r)=>sum+r.length/3-1,0), 'edges');
}
console.log(samples.size,'of', pairs.size,'scheduled directions', badPairs,'non-adjacent or out-of-range segments skipped');
const encoded = gzipSync(JSON.stringify(days), {level:9}).toString('base64');
fs.writeFileSync(process.argv[3] || path.join(root,'timetable.js'),
  'const typicalSeconds = ' + JSON.stringify(typical) + ';\nconst trainData = "' + encoded + '";\n');
