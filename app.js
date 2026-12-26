'use strict';

const colors = [
  {pin:'#f85b45', badge:'#d43d25'}, {pin:'#4288f7', badge:'#2e6dde'},
  {pin:'#00a785', badge:'#00836a'}, {pin:'#eb5c9a', badge:'#cb3575'},
  {pin:'#c58111', badge:'#a46400'}, {pin:'#2189a9', badge:'#147391'},
  {pin:'#925cd8', badge:'#8c4dd6'}, {pin:'#6b8538', badge:'#607a2c'}
];
const categories = {
  station: ['역·터미널', 'train'], cafe: ['카페', 'cafe'], food: ['음식점', 'food'], park: ['공원', 'park']
};
const typeNames = {
  station: '역', terminal: '터미널', cafe: '카페', food: '음식점', park: '공원', site: '주요 장소',
  city: '도시', dong: '동네', gu: '지역', town: '지역', office: '관공서', university: '학교', mall: '쇼핑', hospital: '병원'
};
const legacyStorageKey = 'dulsai.bookmarks.v1';
const storageKey = 'eodiseo.bookmarks.v1';
const groups = {}, candidates = {};
let places, example, saved, byRail, rankForPurpose;
let purpose = '';
let regionNames, region = null, plan = null, planStop = null, comparing = false;
let duel = null;
let rows = [], category = 'station', order = 'balanced', ranked = [], selected = 0;
let editing = -1, matches = [], highlighted = -1, choosing = -1, locating = null, toastTimer;
const editor = $('#editor'), results = $('#results'), panel = $('.panel'), popup = $('#suggestions');
const inputAt = i => $('#fields').children[i]?.querySelector('input');
const letter = i => String.fromCharCode(65 + i);
const badge = i => `<span class="letter" style="--color:${colors[i].badge}">${letter(i)}</span>`;
const idOf = place => [place.kind, place.lon, place.lat, place.name].join('|');
const address = place => [place.area, place.street].filter(Boolean).join(' ');
const urlOf = place => `https://map.kakao.com/link/map/${encodeURIComponent(place.name)},${place.lat},${place.lon}`;
const draft = place => ({place, text: place?.name || ''});
const sampleOrigins = () => rows.length === example.length && rows.every((row,i) => row.place === example[i] && !row.arrival);

function accessInfo(place) {
  if (place.kind === 'station') return place.lines?.join(' · ');
  let nearest = 1.5, station;
  for (const stop of groups.station) {
    const km = Meet.distance(stop, place);
    if (km < nearest) {
      nearest = km;
      station = stop;
    }
  }
  return station && station.name + '에서 직선 ' + Meet.describeDistance(nearest);
}

function notify(message) {
  clearTimeout(toastTimer);
  const box = $('#toast');
  box.textContent = message;
  box.hidden = false;
  toastTimer = setTimeout(() => { box.hidden = true; }, 2900);
}

function drawMap(refit = true) {
  Reach.hide();
  $('#compare').hidden = !region || results.hidden || ranked.length < 2;
  $('#compare span').textContent = comparing ? '전체 동선 보기' : '후보 ' + ranked.length + '곳 보기';
  const origins = comparing ? ranked.map(({place}, i) => ({
    place:i === selected ? null : Planner.destination(place), letter:String(i + 1), pin:'#547266', badge:'#2c4a43', candidate:true
  })) : rows.map((row, i) => ({
    place: Travel.origin(row), mode: row.arrival?.mode, letter: letter(i), ...colors[i]
  }));
  const preview = region && !origins.some(row => row.place)
    ? [...groups.dong, ...groups.town].filter(p => Meet.within(p, region)) : [];
  function editMarker(i) {
    if (comparing) return selectResult(i);
    if (Together.reviewing()) return Together.open();
    if (editor.hidden) showEditor();
    if (rows[i].arrival) return chooseArrival(i);
    inputAt(i).focus();
    inputAt(i).select();
  }
  function openResult() {
    if (!editor.hidden) showResults();
    else {
      panel.querySelector('.selected .place-summary')?.focus();
      panel.querySelector('.selected')?.scrollIntoView({block:'nearest'});
    }
  }
  EodiseoMap.update({
    origins, recommendation:Planner.destination(ranked[selected]?.place), onEdit:editMarker, onResult:openResult,
    refit, plan:comparing ? null : plan, onPlan:choosePlan, preview
  });
}

function positionSort() {
  const host = region && !editor.hidden ? $('#typeHeading') : $('.result-title');
  const sort = $('#sortControl');
  if (sort.parentElement !== host) host.append(sort);
  const control = $('#purposeControl');
  const title = editor.hidden ? $('.result-title h2') : $('#typeHeading h2');
  if (control.previousElementSibling !== title) title.after(control);
  $('#purpose').value = purpose;
}

function refresh(refit = true, keepPlace = null) {
  selected = 0;
  const origins = rows.map(Travel.origin);
  const ready = origins.every(Boolean);
  const compareReturn = !results.hidden && rows.some(r=>r.returnTrip?.wantedMinutes || r.returnTrip?.endAt!=null);
  const limit = purpose || compareReturn ? Purpose.poolSize : 3;
  const canRoute = ready && category === 'station';
  planStop = Travel.nearestStop(plan, groups.station);
  const travel = order === 'travel' && (!plan || !!planStop);
  const metro = canRoute ? byRail(origins, {region, all:travel, limit, onward:travel ? planStop : null}) : [];
  if (ready && !metro.length && order === 'rail') order = region ? 'travel' : 'balanced';
  const hasRail = metro.length > 0 || (canRoute && travel && !!planStop && byRail(origins, {region}).length > 0);
  $('#byRail').hidden = !!region || !hasRail;
  $('#byRail').setAttribute('aria-checked', String(order === 'rail'));
  $('#order option[value=rail]').disabled = !hasRail;
  const tripOption = $('#order option[value=travel]');
  tripOption.disabled = tripOption.hidden = !region;
  $('#order').value = order;
  positionSort();
  const flights = new Set(rows.filter(r => r.arrival?.mode === '항공').map(Travel.origin));
  const available = flights.size ? {...candidates, station:[...candidates.station, ...flights]} : candidates;
  if (!ready) ranked = [];
  else if (duel) ranked = duel.map(place=>Meet.distancesTo(origins,place));
  else if (Transit.sorts.includes(order)) ranked = TimeUI.rank(available[category], limit);
  else if (order === 'rail') ranked = metro;
  else if (order === 'travel') ranked = Travel.rank({rows, candidates:available, category, region, plan, limit, metro:travel ? metro : []});
  else ranked = Meet.rank(origins, available[category], order, region, limit);
  if (!duel && purpose && ranked.length) {
    ranked = rankForPurpose(ranked, purpose, order, new Set(rows.filter(r=>r.arrival).map(Travel.origin)),compareReturn?limit:3);
  }
  if (!results.hidden) {
    TimeUI.attach(ranked);
    ranked=Homebound.rank(ranked,rows,TimeUI.date,Planner.lastStop,undefined,Planner.startAt);
    if(duel) ranked.sort((a,b)=>duel.indexOf(a.place)-duel.indexOf(b.place));
    if(ranked.length>3) {
      const keep=ranked.find(item=>item.place===keepPlace);
      ranked=ranked.slice(0,3);
      if(keep && !ranked.includes(keep)) ranked[2]=keep;
    }
    if (keepPlace) selected=Math.max(0,ranked.findIndex(item=>item.place===keepPlace));
  }
  comparing = !results.hidden && ranked.length > 1 && !!(ranked[0].hubsOnly || ranked[0].anchor);
  $('#pick').disabled = rows.length === colors.length && origins.every(Boolean);
  const empty = rows.length === 2 && !rows.some(row => row.text);
  const sample = sampleOrigins();
  const demo = empty && !region;
  const resetLabel = sample ? '예시 지우기' : demo ? '3명 예시 보기' : '초기화';
  $('#reset').innerHTML = icon(demo ? 'friends' : 'reset') + resetLabel;
  $('#exampleTrip').hidden = !!region || !(empty || sample);
  $('#region b').textContent = region || '어디든';
  $('#region').setAttribute('aria-label', '만날 지역 ' + (region || '어디든'));
  $('#itinerary').hidden = !region;
  $('#itinerary b').textContent = plan?.name || '추가';
  $('#itinerary').setAttribute('aria-label', '첫 일정 ' + (plan?.name || '추가'));
  $('#itinerary').classList.toggle('set', !!plan);
  $('#scopeLabel').hidden = !region;
  $('#scopeLabel span').textContent = region;
  $('#edit span').textContent = region ? '조건 수정' : '출발지 수정';
  $('#introText').textContent = region ? '교통편을 눌러 내릴 곳을 고르세요.' : '각자 출발할 역이나 동네를 입력하세요.';
  $('#originsTitle').textContent = region ? '출발지와 교통편' : '출발지';
  $('#submit span').textContent = region ? '약속 장소 찾기' : '중간 장소 찾기';
  drawMap(refit);
  if (!results.hidden) drawResults();
  Together.controls();
}

function changeRegion(next) {
  if (next === region) return;
  if (next?.split(' ')[0] !== region?.split(' ')[0]) {
    for (const row of rows) {
      if (row.arrival) {
        delete row.manual;
        delete row.ready;
      }
      delete row.arrival;
    }
  }
  duel = null;
  region = next;
  if (plan && (!region || !Meet.within(plan, region))) plan = null;
  order = region ? 'travel' : 'balanced';
  renderFields();
  refresh();
  if (!results.hidden) $('#results h2').focus({preventScroll:true});
}

function tripExample() {
  purpose = '';
  region = '서울';
  order = 'travel';
  plan = Travel.firstStops(groups, region).find(p => p.name === '경복궁');
  const station = name => groups.station.find(p => p.name === name);
  rows = ['부산역', '대전역', '홍대입구역'].map(name => draft(station(name)));
  for (const row of rows.slice(0,2)) row.arrival = {mode:'KTX', place:station('서울역')};
  selectCategory('station');
  showResults();
}

function renderFields() {
  closePopup();
  const fields = $('#fields');
  fields.replaceChildren();
  rows.forEach((row, i) => {
    const field = element('div', 'field');
    field.innerHTML = `${badge(i)}
      <input type="text" role="combobox" aria-label="${letter(i)} 출발지" aria-autocomplete="list"
        aria-controls="options" aria-expanded="false" autocomplete="off" spellcheck="false"
        placeholder="역, 동네, 장소 검색" maxlength="70" enterkeyhint="search">
      <button type="button" class="square" aria-label="${letter(i)} 출발지 ${rows.length > 2 ? '삭제' : '지우기'}">${icon('cross')}</button>`;
    const input = field.querySelector('input');
    const clear = field.querySelector('button');
    input.value = row.text;
    if (region && row.place) {
      const ride = element('button', 'transport');
      ride.type = 'button';
      ride.setAttribute('aria-haspopup', 'dialog');
      const text = row.arrival ? row.arrival.mode + ' → ' + row.arrival.place.name : '교통편';
      ride.setAttribute('aria-label', letter(i) + ' 교통편' + (row.arrival ? ' ' + text : ' 선택'));
      ride.classList.toggle('set', !!row.arrival);
      ride.innerHTML = '<span></span>' + icon('down');
      ride.querySelector('span').textContent = text;
      ride.onclick = () => chooseArrival(i);
      field.insertBefore(ride, clear);
    }
    clear.hidden = !row.text && rows.length === 2;
    input.addEventListener('focus', () => {
      locating = null;
      input.select();
      openPopup(i);
    });
    input.addEventListener('click', () => {
      if (editing !== i) openPopup(i);
    });
    input.addEventListener('input', () => {
      locating = null;
      row.text = input.value;
      row.place = null;
      delete row.arrival;
      delete row.manual;
      delete row.ready;
      delete row.until;
      delete row.returnTrip;
      field.querySelector('.transport')?.remove();
      clear.hidden = !row.text && rows.length === 2;
      input.removeAttribute('aria-invalid');
      refresh(false);
      openPopup(i);
    });
    input.addEventListener('keydown', e => handleSearch(e, i));
    clear.addEventListener('click', () => {
      locating = null;
      if (rows.length > 2) rows.splice(i, 1);
      else rows[i] = draft(null);
      renderFields();
      refresh();
      if (!rows[i]?.place && rows[i]) inputAt(i).focus();
    });
    fields.append(field);
  });
  $('#count').textContent = rows.length + '명';
  $('#add').hidden = rows.length === colors.length;
}

function selectPlace(i, place) {
  locating = null;
  if (i === rows.length) rows.push(draft(place));
  else rows[i] = draft(place);
  renderFields();
  refresh();
}

function positionPopup() {
  if (editing < 0) return;
  const anchor = inputAt(editing).parentElement.getBoundingClientRect();
  const view = window.visualViewport;
  const top = view?.offsetTop || 0, bottom = top + (view?.height || innerHeight);
  const below = bottom - anchor.bottom - 14;
  const above = anchor.top - top - 14;
  const down = below >= 235 || below >= above;
  const room = Math.min(340, Math.max(105, down ? below : above));
  popup.style.left = anchor.left + 'px';
  popup.style.width = anchor.width + 'px';
  popup.style.maxHeight = room + 'px';
  popup.style.top = (down ? anchor.bottom + 6 : anchor.top - popup.offsetHeight - 6) + 'px';
}

function openPopup(i) {
  if (editing !== i) closePopup();
  editing = i;
  const input = inputAt(i);
  const query = rows[i].place ? '' : rows[i].text.trim();
  input.setAttribute('aria-expanded','true');
  input.removeAttribute('aria-activedescendant');
  popup.hidden = false;
  popup.scrollTop = 0;
  const list = $('#options');
  list.replaceChildren();
  highlighted = -1;
  Library.originTools(rows[i].place);
  matches = query ? Meet.search(places, query) : Library.favorites();
  if (query && !matches.length) {
    list.append(element('p', '', '일치하는 장소가 없어요. 다른 이름으로 검색하거나 지도에서 선택해 주세요.'));
  }
  for (const [index, place] of matches.entries()) {
    const option = element('div');
    option.id = 'option-' + index;
    option.setAttribute('role', 'option');
    option.setAttribute('aria-selected', 'false');
    option.innerHTML = icon(categories[place.kind]?.[1] || 'pin');
    const detail = element('div');
    const description = place.lines?.join(' · ') || typeNames[place.kind];
    detail.append(element('b', '', place.name), element('p', '', address(place) + ' · ' + description));
    option.append(detail);
    option.addEventListener('click', () => selectPlace(i, place));
    list.append(option);
  }
  positionPopup();
}

function closePopup() {
  if (editing < 0) return;
  const input = inputAt(editing);
  input?.setAttribute('aria-expanded', 'false');
  input?.removeAttribute('aria-activedescendant');
  popup.hidden = true;
  editing = -1;
}

function handleSearch(e, i) {
  if (e.isComposing || e.keyCode === 229) return;
  if (e.key === 'Escape') {
    closePopup();
    return;
  }
  if (e.key === 'Enter' && editing === i && matches.length) {
    e.preventDefault();
    selectPlace(i, matches[Math.max(0, highlighted)]);
    const next = rows.findIndex(row => !row.place);
    if (next !== -1) inputAt(next).focus();
    else $('#submit').focus({preventScroll:true});
    return;
  }
  if (!['ArrowDown', 'ArrowUp'].includes(e.key)) return;
  e.preventDefault();
  if (editing === -1) openPopup(i);
  if (!matches.length) {
    $('#pickInstead').focus();
    return;
  }
  const options = $('#options').children;
  options[highlighted]?.setAttribute('aria-selected','false');
  highlighted = e.key === 'ArrowDown' ? (highlighted + 1) % matches.length :
    (highlighted <= 0 ? matches.length : highlighted) - 1;
  const option = options[highlighted];
  option.setAttribute('aria-selected', 'true');
  e.target.setAttribute('aria-activedescendant', option.id);
  option.scrollIntoView({block:'nearest'});
}

function selectCategory(key) {
  duel = null;
  category = key;
  for (const option of all('.categories button')) option.setAttribute('aria-pressed', String(option.dataset.key === category));
}

function displayCategories() {
  for (const container of all('.categories')) {
    for (const [key, [name, glyph]] of Object.entries(categories)) {
      const button = element('button');
      button.type = 'button';
      button.dataset.key = key;
      button.innerHTML = icon(glyph) + name;
      button.setAttribute('aria-pressed', String(key === category));
      button.onclick = () => {
        closePopup();
        selectCategory(key);
        refresh();
      };
      container.append(button);
    }
  }
}

function showEditor() {
  duel = null;
  results.hidden = true;
  editor.hidden = false;
  positionSort();
  comparing = false;
  drawMap();
  panel.scrollTop = 0;
  $('#submit').focus({preventScroll:true});
  window.scrollTo(0, 0);
}

function showResults() {
  duel = null;
  closePopup();
  locating = null;
  for (const [i, row] of rows.entries()) {
    if (row.place) continue;
    const exact = row.text.trim();
    const found = exact && Meet.search(places, exact).filter(p => p.name === exact);
    if (found?.length === 1) {
      row.place = found[0];
      continue;
    }
    const input = inputAt(i);
    input.setAttribute('aria-invalid', 'true');
    input.focus();
    openPopup(i);
    notify(letter(i) + ' 출발지를 검색 결과나 지도에서 선택해 주세요.');
    return;
  }
  if (region) renderFields();
  editor.hidden = true;
  results.hidden = false;
  refresh();
  panel.scrollTop = 0;
  Library.record(ranked.map(item=>item.place));
  $('#results h2').focus({preventScroll:true});
  window.scrollTo(0, 0);
}

function tripLength({stops, legs}) {
  const changes = legs.length === 1 ? '직통' : '환승 ' + (legs.length - 1) + '회';
  return stops ? stops + '정거장 · ' + changes : '같은 역';
}

function recommendationNote(item) {
  if (item.anchor) return item.anchor.name + '에서 직선 ' + Meet.describeDistance(item.effort) + '예요.';
  if (item.hubsOnly) {
    const count = item.place.lines?.length;
    return count ? '전철 ' + count + '개 노선이 연결돼 있어요.' : '교통편을 고르면 도착지부터 다시 계산해요.';
  }
  const arrivals = rows.filter(row => row.arrival);
  const here = arrivals.filter(row => row.arrival.place === item.place);
  if (here.length) {
    const modes = [...new Set(here.map(row => row.arrival.mode))];
    const who = modes.length === 1 ? modes[0] + ' 이용자 ' : '일행 ';
    return who + here.length + '명은 내린 곳에서 바로 합류해요.';
  }
  if (item.trips) {
    const transfers = item.trips.filter(trip => trip.legs.length > 1).length;
    if (!transfers) return '모두 지하철 환승 없이 만날 수 있어요.';
    if (transfers === rows.length) return '합류 전 모두 지하철 환승이 필요해요.';
    return (rows.length - transfers) + '명은 지하철 환승 없이 합류해요.';
  }
  if (arrivals.length) {
    const nearest = arrivals.map(row => row.arrival.place)
      .sort((a,b) => Meet.distance(a, item.place) - Meet.distance(b, item.place))[0];
    return '도착지 ' + nearest.name + '에서 직선 ' + Meet.describeDistance(Meet.distance(nearest, item.place)) + '예요.';
  }
  return '';
}

function firstLeg(item) {
  const section = element('div', 'first-leg');
  const edit = element('button');
  edit.innerHTML = icon('flag') + '첫 일정';
  edit.append(element('strong', '', plan.name));
  edit.insertAdjacentHTML('beforeend', icon('down'));
  edit.setAttribute('aria-haspopup', 'dialog');
  edit.onclick = choosePlan;
  const map = element('a');
  map.href = urlOf(plan);
  map.rel = 'noreferrer';
  map.target = '_blank';
  map.setAttribute('aria-label', plan.name + ' 카카오맵 열기');
  map.innerHTML = icon('open');
  const top = element('div');
  top.append(edit, map);
  section.append(top);
  if (item.onward) {
    if (item.onward.stops) {
      section.append(element('p', '', planStop.name + '까지 ' + tripLength(item.onward)));
      section.append(element('p', 'via', item.onward.legs.join(' → ')));
    } else if (planStop === plan) section.append(element('p', '', '약속 장소와 같은 역이에요.'));
    if (planStop !== plan) {
      const last = planStop.name + '에서 직선 ' + Meet.describeDistance(Meet.distance(planStop, plan));
      section.append(element('p', 'via', last));
    }
  } else {
    const distance = Meet.describeDistance(Meet.distance(item.place, plan));
    section.append(element('p', '', '약속 장소에서 직선 ' + distance + (order === 'travel' ? '' : ' · 정렬에서 제외')));
  }
  return section;
}

function selectResult(index) {
  selected = index;
  Library.record([ranked[index].place]);
  drawResults();
  drawMap();
  $('#ranked .selected .place-summary').focus({preventScroll:true});
  if (panel.scrollHeight > panel.clientHeight) $('#ranked .selected').scrollIntoView({block:'nearest'});
}

function drawResults() {
  const metro = !!ranked[0]?.trips;
  const travel = order === 'travel';
  const timed = !duel && Transit.sorts.includes(order);
  $('#compareTimes').hidden = !ranked.length;
  $('#duelOpen').textContent = duel ? '대결 수정' : '장소 대결';
  const returns=ranked[0]?.returns;
  $('#returnOptions').hidden=!ranked.length || (Together.reviewing() && !returns);
  $('#returnOptions').classList.toggle('set',!!returns);
  $('#rememberCrew').hidden = Together.reviewing() || !rows.some(r=>Number.isInteger(r.place?.id));
  const journey = plan ? '첫 일정까지의 ' : '합류까지의 ';
  $('#explanation').textContent = {
    fast:'모두의 예상 이동 시간을 더해 짧은 순으로 골랐어요.',
    fair:'가장 오래 걸리는 사람의 예상 시간을 줄여요.',
    changes:'전철 환승이 적은 순으로, 같으면 이동 시간순으로 골랐어요.',
    travel: journey + (metro ? '정거장 수와 환승을 비교했어요.' : '직선거리를 합산했어요.'),
    balanced: '가장 멀리 오는 사람의 거리가 짧은 순서예요.',
    average: '모두의 평균 거리가 짧은 순서예요.',
    rail: '정거장당 1점, 환승당 3점을 더해 일행 중 최고점이 낮은 순으로 추천해요.'
  }[order];
  if (ranked[0]?.hubsOnly) $('#explanation').textContent = '주요 역·터미널 중 연결된 전철 노선이 많은 순서예요.';
  if (ranked[0]?.anchor) $('#explanation').textContent = '도착지 미정 · ' + ranked[0].anchor.name + ' 주변을 먼저 찾아봤어요.';
  $('.footnote').textContent = metro
    ? '일반 열차 노선도 기준이에요. 실제 운행과 소요 시간은 카카오맵에서 확인해 주세요.'
    : '직선거리 기준이에요. 실제 경로와 영업 여부는 카카오맵에서 확인해 주세요.';
  if (rows.some(row => row.arrival)) {
    $('.footnote').textContent = '교통편을 고른 사람은 내린 곳부터 계산해요. ' +
      (metro ? '실시간 운행과 대기 시간은 반영하지 않아요.' : '직선거리 기준으로 실제 이동 경로와 달라요.');
  }
  if (ranked[0]?.hubsOnly || ranked[0]?.anchor) {
    $('.footnote').textContent = '교통편을 고르기 전이라 출발지에서 잰 직선거리를 표시해요. 도착지를 정하면 그곳부터 다시 계산해요.';
  }
  if (timed) $('.footnote').textContent='이동 시간이 있는 후보만 비교해요. 교통편을 고르면 내린 곳부터 계산해요. 실시간 운행은 반영하지 않아요.';
  if (purpose && ranked.length) {
    const match = ranked.some(item=>item.purposeNote);
    const reason = purpose==='visitors' ? '타지역 친구가 이용할 역·터미널·공항과의 거리도 고려했어요.'
      : '이동 조건이 비슷하면 ‘'+Purpose.labels[purpose]+'’에 맞는 장소가 가까운 곳을 추천해요.';
    $('#explanation').textContent = match ? reason
      : '주변 1km에 ‘'+Purpose.labels[purpose]+'’ 관련 자료가 없어 기본 순서로 보여드려요.';
    if(match) $('.footnote').textContent += ' 주변 장소는 지도에 등록된 이름과 유형을 기준으로 골랐어요. 영업 여부와 이용 조건을 확인해 주세요.';
  }
  if (timed && rows.some(r=>r.ready!=null || r.until!=null)) {
    $('#explanation').textContent += ' 가능한 시간에 맞는 후보를 우선해요.';
  }
  if(returns?.wantedMinutes) $('#explanation').textContent+=' 함께할 시간 '+TimeUI.duration(returns.wantedMinutes)+' 이상을 우선해요.';
  if(returns?.endAt!=null) $('#explanation').textContent+=' '+TimeUI.clock(returns.endAt)+'에 마칠 수 있는 후보를 우선해요.';
  if (duel) {
    $('#explanation').textContent='직접 고른 순서예요. 유형이나 정렬을 바꾸면 자동 추천으로 돌아가요.';
    $('.footnote').textContent='교통편을 고른 사람은 내린 곳부터 계산해요.';
  }
  $('#ranked').replaceChildren();
  if (!ranked.length) {
    const empty = element('div', 'empty');
    empty.innerHTML = timed ? icon('clock') + '<b>모두의 시간을 계산하기 어려워요.</b>거리순에서 장소를 고른 뒤 이동 시간 비교에서 확인한 시간을 입력해 주세요.' : icon('find') + '<b>추천할 장소가 없어요.</b>' +
      (region ? '다른 장소 유형을 선택하거나 지역을 넓혀 보세요.' : '다른 장소 유형을 선택해 보세요.');
    $('#ranked').append(empty);
  }
  for (const [index, item] of ranked.entries()) {
    const { place, distances, max, average, trips } = item;
    const current = index === selected;
    const card = element('article', current ? 'result selected' : 'result');
    const top = element('div', 'place-row');
    const summary = element('button', 'place-summary');
    summary.setAttribute('aria-pressed', String(current));
    const info = element('div');
    const measure = timed ? (order==='changes' ? '환승 합계 ' + item.time.changes+'회' :
      order==='fast' ? '합계 약 '+TimeUI.duration(item.time.total) : '최장 약 '+TimeUI.duration(item.time.worst))
      : travel && trips && !item.total ? '모두 같은 역에서 합류'
      : travel && trips ? '합류까지 최대 ' + Math.max(...trips.map(t => t.stops)) + '정거장'
      : trips ? '최대 ' + item.worst + '점'
      : (order === 'average' ? '평균 ' + Meet.describeDistance(average) : '최대 ' + Meet.describeDistance(max));
    const extra = current && order==='fair' ? address(place) : (current ? address(place) : place.area) + ' · ' + measure;
    const title = element('span','rank-title');
    title.append(element('strong','',place.name));
    if (current) title.append(element('span', 'longest', item.time ? '최장 약 '+TimeUI.duration(item.time.worst) : '시간 확인 필요'));
    info.append(title);
    const access = accessInfo(place);
    if (access && current) info.append(element('span', 'access', access));
    info.append(element('span', 'address', extra));
    if (!current) {
      info.append(element('span','rank-metrics', Purpose.metrics(item).label));
      if(item.returns) info.append(element('span',item.returns.short?'rank-metrics return-warning':'rank-metrics',Homebound.compact(item.returns)));
      if (item.purposeNote) info.append(element('span','purpose-note',item.purposeNote));
    }
    summary.append(element('span', 'rank', index + 1), info);
    summary.onclick = () => selectResult(index);
    top.append(summary, saveButton(place));
    card.append(top);
    if (current) {
      const detail = element('div', 'detail');
      const why = region && recommendationNote(item);
      if (why) {
        const reason = element('p', 'reason');
        reason.innerHTML = icon('check');
        reason.append(why);
        detail.append(reason);
      }
      detail.append(actions(place,Planner.pointFor(place)));
      const facts = element('div', 'rank-facts');
      const metrics = Purpose.metrics(item);
      const basis = rows.some(row=>row.arrival) ? ' · 교통편은 내린 곳부터' : '';
      facts.append(element('strong','',(item.time ? '예상 평균 '+metrics.mean+'분' : metrics.label)+basis));
      const comparison = Purpose.compare(item,ranked);
      if (comparison) facts.append(element('p','',comparison));
      if (item.purposeNote) facts.append(element('p','purpose-note',item.purposeNote));
      if (item.conflict) facts.append(element('p','conflict','이 후보는 출발·도착 시각 조율이 필요해요.'));
      detail.append(facts);
      if(item.returns) detail.append(Homebound.result(item,ranked));
      const list = element('div', 'distances');
      distances.forEach((d, i) => {
        const line = element('div', 'distance');
        line.innerHTML = badge(i);
        const {place:departure, arrival} = rows[i];
        const name = element('span', 'origin-name', (rows[i].nick ? rows[i].nick+' · ' : '')+departure.name);
        if (arrival) {
          line.classList.add('has-arrival');
          name.append(element('small', '', arrival.mode + ' → ' + arrival.place.name));
        }
        line.append(name);
        if (timed) {
          line.append(element('b','trip',TimeUI.duration(item.legs[i].minutes)));
          const route=element('div','journey');
          route.append(line,element('p','',TimeUI.describe(item.legs[i])));
          list.append(route);
        } else if (trips) {
          const {stops, legs} = trips[i];
          line.append(element('b', 'trip', !stops && arrival ? '바로 합류' : tripLength(trips[i])));
          const route = element('div', 'journey');
          route.append(line);
          if (stops) route.append(element('p', '', legs.join(' → ')));
          list.append(route);
        } else {
          const track = element('span', 'track');
          track.style.setProperty('--length', max ? 100 * d / max + '%' : '0%');
          track.style.setProperty('--color', colors[i].pin);
          track.append(element('i'));
          if (!arrival) line.append(track);
          line.append(element('b', '', arrival && !d ? '바로 합류' : Meet.describeDistance(d)));
          list.append(line);
        }
      });
      detail.append(list, Rendezvous.render(place,Planner.pointFor(place)));
      if (plan) detail.append(firstLeg(item));
      card.append(detail);
    }
    $('#ranked').append(card);
  }
}

function actions(place,point) {
  const destination=Rendezvous.target(place,point);
  const wrapper = element('div', 'actions');
  const map = element('a');
  map.target = '_blank';
  map.rel = 'noreferrer';
  map.href = urlOf(destination);
  map.innerHTML = '카카오맵 ' + icon('open');
  const share = element('button', 'primary');
  share.innerHTML = icon('share') + '장소 공유';
  share.onclick = () => {
    $('#shareText').value = ['여기서 만나요!', place.name+' · '+address(place), Rendezvous.label(place,point), urlOf(destination)].filter(Boolean).join('\n');
    $('#copyStatus').textContent = '';
    $('#share').showModal();
  };
  wrapper.append(map, share);
  return wrapper;
}

function loadSaved() {
  try {
    const ids = JSON.parse(localStorage.getItem(storageKey) ?? localStorage.getItem(legacyStorageKey) ?? '[]');
    if (!Array.isArray(ids) || !ids.length) return new Map();
    const wanted = new Set(ids.filter(id => typeof id === 'string'));
    const found = new Map();
    for (const list of [...Object.values(candidates), groups.airport]) {
      for (const p of list) {
        const key = idOf(p);
        if (wanted.has(key)) found.set(key, p);
      }
    }
    return new Map(ids.filter(id => found.has(id)).map(id => [id, found.get(id)]));
  } catch {
    return new Map();
  }
}

function saveButton(place) {
  const button = element('button', 'square save-place');
  const key = idOf(place);
  function mark() {
    button.setAttribute('aria-label', place.name + (saved.has(key) ? ' 저장 해제' : ' 저장'));
    button.setAttribute('aria-pressed', String(saved.has(key)));
  }
  button.innerHTML = icon('save');
  mark();
  button.onclick = () => {
    const remove = saved.has(key);
    if (remove) saved.delete(key);
    else saved.set(key, place);
    try {
      localStorage.setItem(storageKey, JSON.stringify([...saved.keys()]));
      if (!$('#bookmarks').open) notify(remove ? '저장을 해제했어요.' : '저장한 장소에 추가했어요.');
    } catch {
      notify('브라우저 저장소를 사용할 수 없어 이 화면에서만 반영돼요.');
    }
    mark();
    $('#saved').classList.toggle('has-saved', saved.size > 0);
    if ($('#bookmarks').open) {
      drawSaved();
      if (!results.hidden) drawResults();
    }
  };
  return button;
}

function drawSaved() {
  const list = $('#savedList');
  list.replaceChildren();
  if (!saved.size) {
    const empty = element('div', 'empty');
    empty.innerHTML = icon('save') + '<b>저장한 장소가 없어요.</b>추천 장소 옆의 북마크를 눌러 보세요.';
    list.append(empty);
  }
  for (const place of [...saved.values()].reverse()) {
    const item = element('div', 'bookmark');
    const top = element('div', 'place-row');
    const info = element('div', 'place-summary');
    info.append(element('strong', '', place.name), element('span', 'address', address(place)));
    top.append(info, saveButton(place));
    item.append(top, actions(place));
    list.append(item);
  }
}

function pick(i, meeting = null) {
  closePopup();
  locating = null;
  choosing = {index:i, meeting};
  if (meeting) $('.bar nav').inert = true;
  $('main').classList.add('picking');
  $('#pickTitle').textContent = meeting ? '만날 지점 선택' : letter(i) + ' 출발지 선택';
  $('#pickBar p').setAttribute('role', 'status');
  $('#pickBar p').textContent = meeting ? '약속 장소 2km 안을 누르거나 화살표로 이동하세요.' : '지도를 움직이거나 원하는 지점을 누르세요.';
  $('#pickBar').hidden = false;
  EodiseoMap.pick(true, meeting ? meeting.origin : rows[i]?.place, meeting ? '여기서 만나요' : '여기서 출발');
  window.scrollTo(0, 0);
  $('#base').focus({preventScroll:true});
}

function exitPick(point) {
  const selection = choosing;
  choosing = -1;
  if (selection.meeting) $('.bar nav').inert = false;
  $('main').classList.remove('picking');
  $('#pickBar').hidden = true;
  EodiseoMap.pick(false);
  drawMap();
  selection.meeting?.finish(point);
}

function confirmPick() {
  const {lat, lon} = EodiseoMap.center();
  if (!choosing.meeting) return usePoint(choosing.index, {lat, lon}, false);
  const pin = {lat: +lat.toFixed(6), lon: +lon.toFixed(6)};
  if (Meet.distance(choosing.meeting.place, pin) > 2) {
    $('#pickBar p').textContent = '너무 멀어요. 약속 장소 2km 안에서 다시 골라 주세요.';
    $('#base').focus({preventScroll:true});
    return;
  }
  exitPick(pin);
}

function usePoint(i, point, current) {
  let closest, nearest = Infinity;
  for (const group of [groups.station, groups.dong, groups.town, groups.city]) {
    for (const p of group) {
      const distance = Meet.distance(point, p);
      if (distance < nearest) {
        nearest = distance;
        closest = p;
      }
    }
  }
  if (nearest > 30) {
    notify('국내 지역의 위치를 선택해 주세요.');
    return;
  }
  if (choosing !== -1) exitPick();
  const name = current ? '현재 위치' : nearest < 1.5 ? closest.name + ' 근처' : '지도에서 선택한 위치';
  selectPlace(i, { name, ...point });
  $('#submit').focus({preventScroll:true});
}

function locate() {
  const i = editing;
  closePopup();
  if (!navigator.geolocation) return notify('위치를 확인할 수 없어요. 지도에서 직접 선택해 주세요.');
  const row = rows[i];
  locating = row;
  notify('현재 위치를 확인하고 있어요.');
  navigator.geolocation.getCurrentPosition(pos => {
    if (locating !== row || rows[i] !== row) return;
    clearTimeout(toastTimer);
    $('#toast').hidden = true;
    usePoint(i, { lon: pos.coords.longitude, lat: pos.coords.latitude }, true);
  }, () => {
    if (locating === row) notify('위치 권한을 확인하거나 지도에서 직접 선택해 주세요.');
  }, {timeout: 8000, maximumAge: 60000});
}

function bindControls() {
  editor.onsubmit = e => { e.preventDefault(); showResults(); };
  $('#region').onclick = $('#scopeLabel').onclick = chooseRegion;
  $('#itinerary').onclick = choosePlan;
  $('#exampleTrip').onclick = tripExample;
  $('#returnOptions').onclick=Homebound.editResult;
  $('#reset').onclick = () => {
    locating = null;
    purpose = '';
    const keepTrip = region && sampleOrigins();
    rows = !region && rows.length === 2 && !rows.some(row => row.text) ? example.map(draft) : [draft(null), draft(null)];
    if (!keepTrip) {
      region = plan = null;
      order = 'balanced';
      selectCategory('station');
    }
    renderFields();
    refresh();
  };
  $('#add').onclick = () => {
    if (rows.length >= colors.length) return;
    locating = null;
    rows.push(draft(null));
    renderFields();
    refresh(false);
    inputAt(rows.length - 1).focus();
  };
  $('#edit').onclick = () => Together.reviewing() ? Together.back() : showEditor();
  $('#compare').onclick = () => {
    comparing = !comparing;
    drawMap();
  };
  $('#byRail').onclick = () => {
    order = order === 'rail' ? (region ? 'travel' : 'balanced') : 'rail';
    refresh();
  };
  for (const [key, label] of Object.entries(Purpose.labels)) $('#purpose').add(new Option(label, key));
  $('#purpose').onchange = e => {
    duel = null;
    purpose = e.target.value;
    closePopup();
    refresh();
  };
  $('#order').onchange = e => { duel = null; order = e.target.value; refresh(); };
  $('#pick').onclick = () => {
    const i = rows.findIndex(r => !r.place);
    if (editor.hidden) showEditor();
    pick(i === -1 ? rows.length : i);
  };
  $('#pickInstead').onclick = () => pick(editing);
  $('#cancelPick').onclick = () => exitPick();
  $('#confirmPick').onclick = confirmPick;
  $('#locate').onclick = locate;
  $('#help').onclick = () => $('#info').showModal();
  window.addEventListener('storage', event => {
    if (event.key && event.key !== storageKey && event.key !== legacyStorageKey) return;
    saved = loadSaved();
    $('#saved').classList.toggle('has-saved', saved.size > 0);
    if ($('#bookmarks').open) drawSaved();
    if (!results.hidden) drawResults();
  });
  for (const dialog of all('dialog')) {
    dialog.querySelector('.close').onclick = () => dialog.close();
    dialog.addEventListener('click', e => {
      const b = dialog.getBoundingClientRect();
      if (e.target === dialog && (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom)) dialog.close();
    });
  }
  $('#nativeShare').hidden = !navigator.share;
  $('#nativeShare').onclick = async () => {
    try {
      await navigator.share({text:$('#shareText').value});
    } catch (err) {
      if (err.name !== 'AbortError') $('#copyStatus').textContent = '내용을 복사해서 공유해 주세요.';
    }
  };
  $('#copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText($('#shareText').value);
      $('#copyStatus').textContent = '약속 장소와 링크를 복사했어요.';
    } catch {
      $('#shareText').focus();
      $('#shareText').select();
      $('#copyStatus').textContent = '자동 복사가 차단됐어요. 선택된 내용을 복사해 주세요.';
    }
  };
  const dismiss = e => {
    if (editing === -1 || popup.contains(e.target) || inputAt(editing) === e.target) return;
    closePopup();
  };
  document.addEventListener('pointerdown', dismiss);
  document.addEventListener('focusin', dismiss);
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || $('dialog[open]')) return;
    if (choosing !== -1) {
      e.preventDefault();
      exitPick();
    } else closePopup();
  });
  panel.addEventListener('scroll', positionPopup);
  window.addEventListener('resize', positionPopup);
  window.addEventListener('scroll', positionPopup);
  window.visualViewport?.addEventListener('resize', positionPopup);
  window.visualViewport?.addEventListener('scroll', positionPopup);
}

async function start() {
  const [data, days] = await Promise.all([readData(placeData),readData(trainData)]);
  regionNames = Travel.regions(data.areas);
  for (const [kind, entries] of Object.entries(data.groups)) {
    groups[kind] = entries.map(([name, x, y, a, street, aliases]) => ({
      name, kind, lon: (12700000 + x) / 100000, lat: (3700000 + y) / 100000,
      area: data.areas[a], street, aliases
    }));
  }
  places = Object.values(groups).flat();
  places.forEach((p,i)=>{p.id=i;});
  groups.airport = groups.site.filter(place => Travel.airports.includes(place.name));
  for (const [line, ids] of data.lines) {
    const label = line.replace(/호선 .+지선$/, '호선');
    for (const id of ids) {
      const serving = groups.station[id].lines ??= [];
      if (!serving.includes(label)) serving.push(label);
    }
  }
  for (const station of groups.station) station.lines?.sort();
  rankForPurpose = Purpose.build(groups, Travel);
  byRail = Meet.buildRail(groups.station, data.lines);
  Reach.start();
  TimeUI.start(groups.station,data.lines,days);
  Object.assign(candidates, {
    station: [...groups.station, ...groups.terminal], cafe: groups.cafe, food: groups.food, park: groups.park
  });
  saved = loadSaved();
  $('#saved').classList.toggle('has-saved', saved.size > 0);
  example = ['홍대입구역', '청량리역', '강남역'].map(name => groups.station.find(p => p.name === name && p.area.startsWith('서울 ')));
  rows = [draft(null),draft(null)];
  EodiseoMap.setLabels(groups);
  displayCategories();
  bindControls();
  renderFields();
  refresh();
  Together.start();
  Planner.start();
  Library.start();
  Install.start();
  $('#boot').hidden = true;
  $('#submit').disabled = false;
}

start().catch(err => {
  console.error(err);
  $('#boot').textContent = '장소 데이터를 열 수 없어요. 폴더 안의 파일을 모두 갖춘 뒤 최신 브라우저에서 다시 열어 주세요.';
});
