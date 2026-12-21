'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {dirname,join}=require('node:path');
const {tmpdir}=require('node:os');
const {execFileSync}=require('node:child_process');
const {files}=require('../server.cjs');

test('배포본은 앱 스크립트 한 개만 요청하고 묶인 소스가 바뀌면 오프라인 캐시도 갱신한다',t=>{
  const root=fs.mkdtempSync(join(tmpdir(),'eodiseo-build-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  for(const file of [...files,'tools/cloudflare.cjs','tools/offline.cjs','service-worker.js',
    'server.cjs','room-access.cjs','turnstile-public.json']){
    fs.mkdirSync(dirname(join(root,file)),{recursive:true});
    fs.copyFileSync(join(__dirname,'..',file),join(root,file));
  }
  const build=()=>execFileSync(process.execPath,['tools/cloudflare.cjs'],{cwd:root});
  const read=file=>fs.readFileSync(join(root,'.build/public',file),'utf8');
  build();
  const scripts=Array.from(read('index.html').matchAll(/<script defer src="([^"]+)"/g),m=>m[1]);
  assert.deepEqual(scripts,['data/regions.js','data/places.js','data/timetable.js','app.js']);
  execFileSync(process.execPath,['--check','.build/public/app.js'],{cwd:root});
  const worker=read('service-worker.js');
  assert.ok(worker.includes('"/app.js"') && worker.includes('"/data/map/country.js"'));
  assert.doesNotMatch(worker,/"\/(?:ui\.js|room\.js|catalog\.json|api\/)/);
  fs.appendFileSync(join(root,'ui.js'),'\n// changed fixture\n');
  build();
  assert.match(read('app.js'),/changed fixture/);
  assert.notEqual(read('service-worker.js'),worker);
});
