'use strict';

async function readData(base64) {
  const text = atob(base64);
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).json();
}

const EodiseoMap = (() => {
  const canvas = document.querySelector('#base');
  const ctx = canvas.getContext('2d');
  const safe = document.querySelector('#safe');
  const lines = document.querySelector('#connections');
  const pins = document.querySelector('#pins');
  const scale = document.querySelector('#scale');
  const compare = document.querySelector('#compare');
  const compact = matchMedia('(max-width: 920px), (max-height: 570px)');
  const km = 111.195;
  const minZoom = () => Math.min(available / 1300, safe.clientHeight / 1250);
  const maxZoom = 480;
  const zoomIn = document.querySelector('#plus'), zoomOut = document.querySelector('#minus');
  const clamp = (n, min, max) => Math.max(min, Math.min(n, max));
  const cos = lat => Math.cos(lat * Math.PI / 180);
  const camera = { lon: 126.99, lat: 37.54, zoom: 48 };
  const tiles = new Map();
  const fingers = new Map();
  let reachDots = [], visibleDots = [], selectDot;
  let labels = [], markers = [], target, areaPreview = [], picking = false, itinerary = false, frame, touchStart;
  let width, height, ratio, focusX, focusY, available;

  function project(point) {
    return {
      x: focusX + (point.lon - camera.lon) * km * cos(camera.lat) * camera.zoom,
      y: focusY + (camera.lat - point.lat) * km * camera.zoom
    };
  }

  function unproject(x, y) {
    return {
      lon: camera.lon + (x - focusX) / (km * cos(camera.lat) * camera.zoom),
      lat: camera.lat - (y - focusY) / (km * camera.zoom)
    };
  }

  function render() {
    if (!frame) frame = requestAnimationFrame(paint);
  }

  function error() {
    document.querySelector('#mapError').hidden = false;
  }

  async function register(key, encoded) {
    try {
      const layers = await readData(encoded);
      tiles.set(key, layers);
      render();
    } catch {
      error();
    }
  }

  function load(key) {
    if (tiles.has(key)) return tiles.get(key);
    tiles.set(key, null);
    const inline = document.getElementById('map-' + key);
    if (inline) {
      register(key, inline.textContent);
      return;
    }
    const script = document.createElement('script');
    script.src = 'data/map/' + key + '.js';
    script.onerror = error;
    script.onload = () => script.remove();
    document.head.append(script);
  }

  function paintMap() {
    const z = camera.zoom;
    zoomOut.disabled = z <= minZoom();
    zoomIn.disabled = z >= maxZoom;
    const near = z > 11;
    const sw = unproject(0, height), ne = unproject(width, 0);
    const west = (sw.lon - 124) * 1e4, east = (ne.lon - 124) * 1e4;
    const south = (sw.lat - 33) * 1e4, north = (ne.lat - 33) * 1e4;
    const inside = (l, b, r, t) => l < east && r > west && b < north && t > south;
    const layers = near ? mapRegions.filter(([id, l, b, r, t]) => id === 'wide' || inside(l, b, r, t))
      .map(region => load(region[0])).filter(Boolean) : [load('country')].filter(Boolean);
    const water = '#a6d9fa';
    ctx.fillStyle = layers.some(item => item.land) ? water : '#eff1f4';
    ctx.fillRect(0, 0, width, height);
    const step = km * z / 10000;
    const left = project({ lon: 124, lat: 33 });
    ctx.save();
    ctx.translate(left.x, left.y);
    ctx.scale(step * cos(camera.lat), -step);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    function layer(name, color, stroke = 0) {
      ctx.fillStyle = ctx.strokeStyle = color;
      if (stroke) ctx.lineWidth = stroke / step;
      for (const tile of layers) {
        for (const chunk of tile[name] || []) {
          if (!inside(chunk[0], chunk[1], chunk[2], chunk[3])) continue;
          if (typeof chunk[4] === 'string') chunk[4] = new Path2D(chunk[4]);
          if (stroke) ctx.stroke(chunk[4]);
          else ctx.fill(chunk[4], 'evenodd');
        }
      }
    }
    layer('land', '#f0f1f4');
    layer('forest', '#ccebd5');
    layer('park', '#bce7c9');
    layer('river', water, clamp(z * .043, .65, 8));
    layer('water', water);
    const w = clamp(Math.pow(z / 53, .62), .22, 2.4);
    if (z > 19) layer('street', '#fff', 1.85 * w);
    layer('minor', '#fff', 3.45 * w);
    layer('medium', '#fff', 4.95 * w);
    layer('main', '#fff', 7.4 * w);
    layer('express', '#fff', 8.65 * w);
    layer('main', '#fff2cc', 4.15 * w);
    layer('express', '#ffe6af', 5.7 * w);
    ctx.restore();
    const unit = [200,100,50,20,10,5,2,1,.5,.2,.1,.05].find(length => length * z < (compact.matches ? 70 : 100)) || .05;
    scale.textContent = Meet.describeDistance(unit).replace('.0km', ' km');
    scale.style.width = unit * z + 'px';
  }

  const sights = new Set(['경복궁', '남산서울타워', '국립중앙박물관', '롯데월드타워', '국립서울현충원', '창덕궁',
    '여의도공원', '반포한강공원', '서울숲', '뚝섬한강공원', '용산공원', '선유도공원', '어린이대공원', '올림픽공원', '월드컵공원']);
  const hubs = new Set(['서울역', '용산역', '고속터미널역', '여의도역', '왕십리역', '신촌역', '사당역', '청량리역', '잠실역', '신도림역', '강남역', '건대입구역', '홍대입구역']);
  const labelStyles = {
    city: [19, '#747b90', 0, 34], gu: [16, '#858b9d', 16, 138],
    town: [13, '#787f92', 7, 75], dong: [12, '#969dad', 44, Infinity],
    station: [12, '#657990', 22, Infinity], park: [12, '#529774', 28, Infinity],
    site: [12, '#8c78ac', 30, Infinity], river: [15, '#508ac2', 23, 115]
  };

  function setLabels(groups) {
    labels = [
      ...groups.city, ...groups.gu, ...groups.town,
      { kind: 'river', name: '한  강', lon: 126.954, lat: 37.5207 },
      { kind: 'river', name: '한  강', lon: 127.061, lat: 37.5235 },
      ...groups.park.filter(p => sights.has(p.name)), ...groups.site.filter(p => sights.has(p.name)),
      ...groups.station.filter(p => hubs.has(p.name)),
      ...groups.dong, ...groups.station, ...groups.park
    ];
  }

  function badge(x, y, kind, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'white';
    if (kind === 'park') {
      ctx.beginPath();
      ctx.arc(x, y - 1.5, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(x - .85, y, 1.7, 5);
    } else if (kind === 'station') {
      ctx.beginPath();
      ctx.roundRect(x - 4, y - 5, 8, 9, 2);
      ctx.fill();
      ctx.fillRect(x - 3, y + 3, 1.4, 2);
      ctx.fillRect(x + 1.6, y + 3, 1.4, 2);
      ctx.fillStyle = color;
      ctx.fillRect(x - 2.7, y - 3, 5.4, 3);
      ctx.fillRect(x - 2.7, y + 1, 1.4, 1.4);
      ctx.fillRect(x + 1.3, y + 1, 1.4, 1.4);
    } else {
      ctx.beginPath();
      ctx.moveTo(x, y - 5);
      ctx.lineTo(x + 5, y - 1);
      ctx.lineTo(x - 5, y - 1);
      ctx.fill();
      ctx.fillRect(x - 4.5, y + 3, 9, 1.2);
      for (let i = -1; i <= 1; i++) ctx.fillRect(x + i * 3 - .7, y, 1.4, 3);
    }
  }

  function paintLabels(occupied) {
    const z = camera.zoom;
    const used = new Set();
    occupied.push({x: safe.offsetLeft + 62, y: height - 29, w: 65, h: 11});
    occupied.push({x: width - 75, y: height - 15, w: 76, h: 16});
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    for (const p of labels) {
      const [size, color, min, max] = labelStyles[p.kind];
      if (z < min || z > max || p.name.length > 14 || used.has(p)) continue;
      const {x, y} = project(p);
      if (x < -12 || x > width + 12 || y < -5 || y > height + 5) continue;
      const major = p.kind === 'gu' || p.kind === 'city';
      const withIcon = p.kind === 'park' || p.kind === 'station' || p.kind === 'site';
      if (p.kind === 'station' && !hubs.has(p.name) && z < 58) continue;
      if (p.kind === 'park' && !sights.has(p.name) && z < 82) continue;
      const fontSize = compact.matches ? size - 2 : size;
      ctx.font = (major ? 680 : 570) + ' ' + fontSize + 'px Pretendard, sans-serif';
      const half = ctx.measureText(p.name).width / 2;
      const spacing = compact.matches ? 11 : 21;
      const w = half + spacing + (withIcon ? 10 : 0);
      const h = fontSize + (major ? 15 : 9);
      if (occupied.some(rect => Math.abs(x - rect.x) < rect.w + w && Math.abs(y - rect.y) < rect.h + h)) continue;
      occupied.push({ x, y, w, h });
      used.add(p);
      ctx.lineWidth = major ? 4 : 3;
      ctx.strokeStyle = p.kind === 'river' ? '#d4edffcb' : '#ffffffdf';
      ctx.strokeText(p.name, withIcon ? x + 9 : x, y);
      ctx.fillStyle = color;
      ctx.fillText(p.name, withIcon ? x + 9 : x, y);
      if (withIcon) badge(x - half - 2, y, p.kind, color);
    }
    ctx.restore();
  }

  function marker(point, color, letter, onClick) {
    const button = document.createElement(onClick ? 'button' : 'div');
    const isTarget = !letter;
    button.className = 'map-pin' + (isTarget ? ' destination' : '');
    button.style.setProperty('--color', color);
    button.innerHTML = `<span class="pin-text"><span></span>${isTarget && onClick ? '<svg class="icon"><use href="#i-right"/></svg>' : ''}</span>
      <span class="pin-shape"><svg viewBox="0 0 50 58" aria-hidden="true">
        <path d="M25 55C22 55 2.3 36.3 2.3 25a22.7 22.7 0 0 1 45.4 0C47.7 36.3 28 55 25 55Z" fill="currentColor" stroke="white" stroke-width="3"/>
        ${isTarget ? '<path d="m25 11.8 4.3 8.2 9.2 1.6-6.5 6.7 1.3 9.2-8.3-4.1-8.3 4.1 1.3-9.2-6.5-6.7 9.2-1.6Z" fill="white" stroke="white" stroke-width="1.6" stroke-linejoin="round"/>' : ''}
      </svg><strong></strong></span>`;
    button.querySelector('.pin-text span').textContent = point.name;
    button.querySelector('strong').textContent = letter;
    if (onClick) {
      button.setAttribute('aria-label', (isTarget ? '추천 장소 ' : letter + ' 출발지 ') + point.name);
      button.addEventListener('click', onClick);
    }
    pins.append(button);
    return { point, color, button };
  }

  function overlay() {
    const small = compact.matches;
    const occupied = [];
    if (!compare.hidden && !itinerary) {
      const w = compare.offsetWidth / 2, h = compare.offsetHeight / 2;
      occupied.push({x:compare.offsetLeft + w, y:compare.offsetTop + h, w:w + 5, h:h + 5});
    }
    if (small && !picking) {
      occupied.push({x:width - 30, y:30, w:20, h:20});
      occupied.push({x:width - 30, y:height - 102, w:20, h:60});
    }
    const center = target && project(picking ? camera : target.point);
    const dots = markers.map(item => project(item.point));
    const collisions = (point, x, y) => Math.hypot(point.x - x, point.y - y) < (small ? 24 : 39)
      || (point === center && Math.abs(point.x - x) < (small ? 27 : 43) && y < point.y && y > point.y - (small ? 54 : 83));
    let drawing = '';
    const r = small ? 32 : 62;
    function move(item, x, y) {
      item.button.style.left = x + 'px';
      item.button.style.top = y + 'px';
    }
    if (center) {
      const {x, y} = center;
      move(target, x, y);
      const side = y < (small ? 87 : 134) || dots.some(dot => !collisions(center, dot.x, dot.y) &&
        Math.abs(dot.x - x) < (small ? 53 : 78) && dot.y < y && dot.y > y - (small ? 91 : 135));
      target.button.classList.toggle('side', side);
      const right = x < focusX;
      target.button.classList.toggle('flipped', side && right);
      if (side) {
        const w = target.button.querySelector('.pin-text').offsetWidth / 2;
        occupied.push({x, y:y - (small ? 25 : 39), w:small ? 23 : 35, h:small ? 26 : 40});
        occupied.push({x:x + (right ? 1 : -1) * (w + (small ? 25 : 38)), y:y - (small ? 29 : 44), w, h:small ? 17 : 24});
      } else occupied.push({x, y: y - (small ? 42 : 65), w: small ? 47 : 68, h: small ? 44 : 70});
      drawing = `<g fill="var(--brand)"><circle cx="${x}" cy="${y}" r="${r * 1.38}" opacity=".08" stroke="var(--deep)"/><circle cx="${x}" cy="${y}" r="${r * .86}" opacity=".13"/><circle cx="${x}" cy="${y}" r="${r * .4}" opacity=".17"/></g>`;
    }
    const stacked = new Map();
    markers.forEach((item, i) => {
      const { x, y } = dots[i];
      const anchor = [center, ...dots.slice(0, i)].find(p => p && collisions(p, x, y));
      const hh = small ? 31 : 48;
      const hw = small ? 40 : 60;
      const dxText = hw + (small ? 16 : 24);
      const labelY = y - (small ? 17 : 29);
      const positions = [
        { x, y: y - hh, w: hw, h: hh },
        { x: x - dxText, y: labelY, w: hw, h: small ? 12 : 18 },
        { x: x + dxText, y: labelY, w: hw, h: small ? 12 : 18 }
      ];
      const position = positions.findIndex(rect => rect.x - rect.w >= safe.offsetLeft &&
        rect.x + rect.w <= width && rect.y >= rect.h &&
        occupied.every(p => Math.abs(rect.x - p.x) >= p.w + rect.w || Math.abs(rect.y - p.y) >= p.h + rect.h));
      item.button.classList.toggle('quiet', position < 0 && !anchor);
      item.button.classList.toggle('side', position > 0 && !anchor);
      item.button.classList.toggle('flipped', position === 2 && !anchor);
      item.button.classList.toggle('merged', !!anchor);
      if (anchor) {
        if (!stacked.has(anchor)) stacked.set(anchor, []);
        stacked.get(anchor).push(item);
      } else {
        move(item, x, y);
        if (position >= 0) occupied.push(positions[position]);
        if (position !== 0) occupied.push({x, y:labelY, w:small ? 16 : 24, h:hh/2});
      }
      if (!center || picking || (!itinerary && anchor === center) || item.candidate) return;
      const previous = itinerary && i ? dots[i-1] : center;
      const dx = previous.x - x, dy = previous.y - y;
      const bend = Math.min(.16, 60 / (Math.hypot(dx, dy) || 1)) * (i % 2 === 0 ? 1 : -1);
      const d = itinerary ? `M${previous.x} ${previous.y}L${x} ${y}` :
        `M${x} ${y}Q${x + dx/2 + dy*bend} ${y + dy/2 - dx*bend} ${center.x} ${center.y}`;
      drawing += `<path d="${d}" stroke="#ffffff" stroke-opacity=".72" stroke-width="${small ? 3.8 : 5.8}"/><path d="${d}" stroke="${item.color}" stroke-width="${small ? 2.1 : 3.2}"/>`;
    });
    for (const [anchor, group] of stacked) {
      const step = small ? 26 : 30;
      const columns = Math.min(group.length, 4);
      const start = clamp(anchor.x - (columns - 1) * step / 2, safe.offsetLeft + step / 2, width - (columns - .5) * step);
      group.forEach((item,i) => {
        const y = anchor.y + (Math.floor(i / columns) + .5) * step;
        move(item, start + (i % columns) * step, y);
      });
      occupied.push({x:anchor.x, y:anchor.y + step/2, w:columns * step/2, h:step});
    }
    lines.innerHTML = `<g fill="none" stroke-linecap="round" stroke-dasharray="${small ? '5 6' : '8 9'}">${drawing}</g>`;
    return occupied;
  }

  function paint() {
    frame = 0;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    paintMap();
    if(reachDots.length){
      ctx.save();
      ctx.strokeStyle='#fff';
      ctx.lineWidth=1;
      const cells=new Set();
      visibleDots=[];
      for(const [index,dot] of reachDots.entries()){
        const {x,y}=project(dot.place);
        if(x<0 || x>width || y<0 || y>height) continue;
        const cell=Math.floor(x/10)*10000+Math.floor(y/10);
        if(cells.has(cell)) continue;
        cells.add(cell);
        visibleDots.push({x,y,index});
        ctx.fillStyle=dot.color;
        ctx.beginPath();
        ctx.arc(x,y,dot.over?4:5,0,Math.PI*2);
        ctx.fill();ctx.stroke();
      }
      ctx.restore();
    }
    paintLabels(overlay());
  }

  function measure() {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    available = safe.clientWidth;
    focusX = safe.offsetLeft + available / 2;
    focusY = safe.clientHeight / 2;
  }

  function fit() {
    if (picking) return;
    const points = markers.map(m => m.point);
    if (target) points.push(target.point);
    if (reachDots.length) points.push(...areaPreview);
    if (!points.length) points.push(...areaPreview);
    if (!points.length) {
      Object.assign(camera, { lon: 126.99, lat: 37.54, zoom: Math.min(50, available / 16) });
    } else {
      const xs = points.map(p => p.lon), ys = points.map(p => p.lat);
      const midLat = (Math.min(...ys) + Math.max(...ys)) / 2;
      const rangeX = (Math.max(...xs) - Math.min(...xs)) * km * cos(midLat);
      const rangeY = (Math.max(...ys) - Math.min(...ys)) * km;
      const small = compact.matches;
      const samePlace = markers.filter(item => markers.some(other => other !== item && other.point === item.point) ||
        target?.point === item.point).length;
      const roomForBadges = small && samePlace ? (samePlace > 4 ? 52 : 26) : 0;
      const roomX = Math.min(available * (small ? .69 : .72), available - (small ? 112 : 199));
      const roomY = Math.min(safe.clientHeight * .64, safe.clientHeight - (small ? 102 : 275)) - roomForBadges;
      const limit = itinerary || markers.some(m => m.candidate) ? maxZoom : 240;
      camera.zoom = clamp(Math.min(Math.max(85,roomX) / rangeX, Math.max(50,roomY) / rangeY), .24, !rangeX && !rangeY ? 90 : limit);
      camera.lon = (Math.min(...xs) + Math.max(...xs)) / 2 + (small ? 10 : 0) / (camera.zoom * km * cos(midLat));
      camera.lat = midLat + (small ? 25 - roomForBadges / 2 : 40) / (camera.zoom * km);
    }
    render();
  }

  function update({origins, recommendation, onEdit, onResult, refit, plan, onPlan, preview, dots=[], itinerary:route=false}) {
    reachDots=dots;
    visibleDots=[];
    selectDot=dots.length?onEdit:null;
    if (itinerary !== route) {
      itinerary = route;
      measure();
    }
    pins.replaceChildren();
    markers = [];
    areaPreview = preview;
    origins.forEach(({place, pin, badge, letter, mode, candidate}, i) => {
      if (!place) return;
      const item = marker(place, pin, letter, () => onEdit(i));
      if (itinerary) item.button.setAttribute('aria-label', letter + '번째 일정 ' + place.name);
      if (mode) item.button.setAttribute('aria-label', letter + ' ' + mode + ' 도착지 ' + place.name);
      if (candidate) {
        item.candidate = true;
        item.button.classList.add('candidate');
        item.button.setAttribute('aria-label', letter + '순위 후보 ' + place.name);
      }
      item.button.style.setProperty('--badge', badge);
      markers.push(item);
    });
    if (plan) {
      const item = marker(plan, '#f49c23', '첫 일정', onPlan);
      item.button.classList.add('plan-pin');
      item.button.style.setProperty('--badge', '#d47b00');
      item.button.setAttribute('aria-label', '첫 일정 ' + plan.name);
      item.button.querySelector('.pin-text span').textContent = '첫 일정 · ' + plan.name;
      item.button.querySelector('strong').innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-flag"/></svg>';
      markers.push(item);
    }
    target = recommendation ? marker(recommendation, 'var(--brand)', '', onResult) : null;
    if (target && itinerary) target.button.setAttribute('aria-label', '약속 장소 ' + recommendation.name);
    if (refit) fit();
    else render();
  }

  function pick(active, origin, caption) {
    reachDots=[];
    picking = active;
    pins.replaceChildren();
    markers = [];
    target = active ? marker({ name: caption }, 'var(--brand)', '') : null;
    if (active && origin) Object.assign(camera, { lat: origin.lat, lon: origin.lon, zoom: 132 });
    measure();
    render();
  }

  function setCenter(point) {
    camera.lon = clamp(point.lon, 124.4, 131.95);
    camera.lat = clamp(point.lat, 33.1, 38.62);
    render();
  }

  function zoomBy(factor, x = focusX, y = focusY) {
    const before = unproject(x, y);
    camera.zoom = clamp(camera.zoom * factor, minZoom(), maxZoom);
    const after = unproject(x, y);
    setCenter({ lon: camera.lon + before.lon - after.lon, lat: camera.lat + before.lat - after.lat });
  }

  function gesture() {
    const [a, b = a] = fingers.values();
    return { x: (a.x+b.x)/2, y: (a.y+b.y)/2, length: Math.hypot(a.x-b.x, a.y-b.y) };
  }

  canvas.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add('drag');
    fingers.set(e.pointerId, {x:e.offsetX,y:e.offsetY});
    touchStart = fingers.size === 1 ? { x:e.offsetX, y:e.offsetY } : null;
  });
  canvas.addEventListener('pointermove', e => {
    if (!fingers.has(e.pointerId)) return;
    const a = gesture();
    fingers.set(e.pointerId, {x:e.offsetX,y:e.offsetY});
    const b = gesture();
    if (touchStart && Math.hypot(e.offsetX - touchStart.x, e.offsetY - touchStart.y) > 4) touchStart = null;
    setCenter(unproject(focusX+a.x-b.x, focusY+a.y-b.y));
    if (a.length > 0 && b.length > 0) zoomBy(b.length / a.length, b.x, b.y);
  });
  function release(e) {
    if (!fingers.delete(e.pointerId)) return;
    if (picking && touchStart && e.type === 'pointerup') setCenter(unproject(e.offsetX, e.offsetY));
    if (!fingers.size) canvas.classList.remove('drag');
    if(reachDots.length && touchStart && e.type==='pointerup'){
      let chosen, distance=13;
      for(const dot of visibleDots){
        const d=Math.hypot(e.offsetX-dot.x,e.offsetY-dot.y);
        if(d<distance){distance=d;chosen=dot.index;}
      }
      if(chosen!=null) selectDot(chosen);
    }
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(type, release);
  canvas.addEventListener('wheel', e => {
    if (!e.ctrlKey && innerWidth <= 760) return;
    e.preventDefault();
    zoomBy(Math.exp(-clamp(e.deltaY * (e.ctrlKey ? .012 : .0025), -1, 1)), e.offsetX, e.offsetY);
  }, {passive:false});
  canvas.addEventListener('dblclick', e => zoomBy(1.85, e.offsetX, e.offsetY));
  canvas.addEventListener('keydown', e => {
    const key = e.key;
    if (key === '+' || key === '=') zoomBy(1.5);
    else if (key === '-') zoomBy(1/1.5);
    else if (key.startsWith('Arrow')) setCenter(unproject(focusX + (key === 'ArrowLeft' ? -60 : key === 'ArrowRight' ? 60 : 0),
      focusY + (key === 'ArrowUp' ? -60 : key === 'ArrowDown' ? 60 : 0)));
    else return;
    e.preventDefault();
  });
  zoomIn.onclick = () => zoomBy(1.5);
  zoomOut.onclick = () => zoomBy(1/1.5);
  document.querySelector('#fit').onclick = fit;
  new ResizeObserver(() => {
    measure();
    if (picking) render();
    else fit();
  }).observe(canvas);
  document.fonts.ready.then(render);
  measure();
  return { register, setLabels, update, pick, fit, center: () => ({lat:camera.lat, lon:camera.lon}) };
})();
