'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { files, html, catalogForRooms } = require('../server.cjs');

const {sitekey}=require('../turnstile-public.json');
if (!/^[a-zA-Z0-9_-]+$/.test(sitekey)) throw Error('Invalid public sitekey');
const root = path.resolve(__dirname, '..');
const build = path.join(root, '.build');
const output = path.join(build, 'public');
// Keep the data scripts independently cacheable and preserve the app's execution order.
const scripts = [...files].filter(file => /^[a-z-]+\.js$/.test(file));
const tags = scripts.map(file => `<script defer src="${file}"></script>`);
const block = tags.join('\n  ');
if (scripts.at(-1) !== 'app.js' || !html.includes(block)) {
  throw Error('Expected one consecutive block of app scripts ending in app.js');
}
const page = html.replace(block, tags.at(-1))
  .replace('<html lang="ko">', `<html lang="ko" data-live="true" data-turnstile-sitekey="${sitekey}">`);
const bundle = scripts.map(file => fs.readFileSync(path.join(root, file), 'utf8')).join('\n;\n');
const assets = new Set(files);
for (const file of scripts) assets.delete(file);
assets.add('app.js');

fs.rmSync(output, {recursive:true, force:true});
for (const file of assets) {
  const target = path.join(output, file);
  fs.mkdirSync(path.dirname(target), {recursive:true});
  if (file === 'index.html') {
    fs.writeFileSync(target, page);
  } else if (file === 'app.js') {
    fs.writeFileSync(target, bundle);
  } else {
    fs.copyFileSync(path.join(root, file), target);
  }
}
const offline=require('./offline.cjs')(assets,page,output);
fs.writeFileSync(path.join(output,'service-worker.js'),offline);
fs.writeFileSync(path.join(build, 'catalog.json'), JSON.stringify(catalogForRooms()));
fs.writeFileSync(path.join(output, '_headers'), `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  Content-Security-Policy: default-src 'self'; script-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'
`);
