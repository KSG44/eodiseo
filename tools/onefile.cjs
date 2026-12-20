const fs = require('node:fs');
const path = require('node:path');

const target = process.argv[2];
if (!target || !target.endsWith('.html')) throw Error('대상 HTML 파일 경로를 지정하세요.');
const root = path.resolve(__dirname, '..');
const read = filename => fs.readFileSync(path.join(root, filename), 'utf8');
const encoded = filename => fs.readFileSync(path.join(root, filename)).toString('base64');
const font = 'assets/PretendardVariable.woff2';
const styles = read('style.css').replace(font, 'data:font/woff2;base64,' + encoded(font));
const scripts = [];
const html = read('index.html')
  .replace(/  <link rel="(?:manifest|apple-touch-icon)"[^>]+>\n/g,'')
  .replace('<link rel="stylesheet" href="style.css">', () => '<style>' + styles + '</style>')
  .replaceAll(/assets\/(friends|mark)\.svg/g, file => 'data:image/svg+xml;base64,' + encoded(file))
  .replace('href="./index.html"', 'href=""')
  .replaceAll(/<script defer src="([^"]+)"><\/script>/g, (_, src) => {
    scripts.push('<script>\n' + read(src) + '</script>');
    return '';
  });

const maps = fs.readdirSync(path.join(root, 'data/map')).sort().map(file => {
  const match = read('data/map/' + file).match(/^EodiseoMap\.register\("([\w]+)","([A-Za-z0-9+/=]+)"\);\s*$/);
  if (!match || file !== match[1] + '.js') throw Error('지도 데이터 형식 오류 ' + file);
  return `<script type="application/octet-stream" id="map-${match[1]}">${match[2]}</script>`;
});
const license = '<script type="text/plain" id="pretendard-license">\n' + read('assets/Pretendard-LICENSE.txt') + '</script>';
const bundle = html.replace('</body>', () => [license, ...maps, ...scripts, '</body>'].join('\n'));
fs.writeFileSync(target, bundle, {flag:'wx'});
