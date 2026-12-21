'use strict';
const {createHash}=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');

module.exports=function offlineWorker(files,index,publicRoot=path.join(__dirname,'..')) {
  const runtime=fs.readFileSync(path.join(__dirname,'..','service-worker.js'));
  const hash=createHash('sha256').update(runtime);
  const routes=[];
  for(const file of files){
    hash.update(file).update(file==='index.html'?index:fs.readFileSync(path.join(publicRoot,file)));
    routes.push(file==='index.html'?'/':'/'+file);
  }
  return 'const version='+JSON.stringify(hash.digest('hex'))+', routes='+JSON.stringify(routes)+';\n'+runtime;
};
