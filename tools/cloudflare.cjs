'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { files, html, catalogForRooms } = require('../server.cjs');

const {sitekey}=require('../turnstile-public.json');
if (!/^[a-zA-Z0-9_-]+$/.test(sitekey)) throw Error('Invalid public sitekey');
const root = path.resolve(__dirname, '..');
const build = path.join(root, '.build');
const output = path.join(build, 'public');
fs.rmSync(output, {recursive:true, force:true});
for (const file of files) {
  const target = path.join(output, file);
  fs.mkdirSync(path.dirname(target), {recursive:true});
  if (file === 'index.html') {
    fs.writeFileSync(target, html.replace('<html lang="ko">', `<html lang="ko" data-live="true" data-turnstile-sitekey="${sitekey}">`));
  } else {
    fs.copyFileSync(path.join(root, file), target);
  }
}
const offline=require('./offline.cjs')(files,fs.readFileSync(path.join(output,'index.html')));
fs.writeFileSync(path.join(output,'service-worker.js'),offline);
fs.writeFileSync(path.join(build, 'catalog.json'), JSON.stringify(catalogForRooms()));
fs.writeFileSync(path.join(output, '_headers'), `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  Content-Security-Policy: default-src 'self'; script-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'
`);
