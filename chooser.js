'use strict';

function chooseTripPart({title, hint, reset, current, modes, options, apply}) {
  closePopup();
  locating = null;
  const dialog = $('#chooser'), search = $('#choiceInput'), list = $('#choices');
  const tabs = $('#modes'), clear = $('#clearChoice'), note = $('#choiceNote');
  let mode = current?.mode || modes?.[0], source;
  $('#choiceTitle').textContent = title;
  $('#choiceHelp').textContent = hint;
  clear.hidden = !current;
  clear.textContent = reset;
  clear.onclick = () => confirm(null);
  tabs.hidden = !modes;
  tabs.replaceChildren();
  for (const name of modes || []) {
    const button = element('button', '', name);
    button.onclick = () => { mode = name; load(); };
    tabs.append(button);
  }

  function confirm(value) {
    dialog.close();
    apply(value && modes ? {mode, place:value} : value);
  }

  function render() {
    const query = search.value.trim();
    const items = query ? source.search(query) : source.quick;
    $('#choiceLabel').textContent = query ? '검색 결과' : source.label;
    list.replaceChildren();
    list.className = source.area ? 'region-grid' : 'place-grid';
    if (!items.length) {
      list.append(element('p', 'no-choices', query ? '일치하는 곳이 없어요. 다른 이름으로 검색해 보세요.' : source.empty));
    }
    for (const item of items) {
      const button = element('button');
      const chosen = modes ? mode === current?.mode && item === current.place : item === current;
      button.setAttribute('aria-pressed', String(chosen));
      if (source.area) {
        button.textContent = item;
        if (item.includes(' ')) button.className = 'district';
      } else {
        button.innerHTML = icon(source.glyph || categories[item.kind]?.[1] || 'pin');
        const info = element('span');
        info.append(element('b', '', item.name), element('small', '', address(item) + ' · ' + typeNames[item.kind]));
        button.append(info);
      }
      button.onclick = () => confirm(item);
      list.append(button);
    }
    list.scrollTop = 0;
  }

  function load() {
    for (const button of tabs.children) button.setAttribute('aria-pressed', String(button.textContent === mode));
    source = options(mode);
    search.value = '';
    search.placeholder = source.placeholder;
    search.setAttribute('aria-label', source.placeholder);
    note.textContent = source.note || '';
    if (source.link) {
      const a = element('a', '', source.link[0]);
      a.href = source.link[1];
      a.target = '_blank';
      a.rel = 'noreferrer';
      note.append(' ', a);
    }
    render();
  }

  search.oninput = render;
  dialog.onkeydown = event => {
    if (event.isComposing || event.keyCode === 229) return;
    if (event.target === search && event.key === 'Enter') {
      event.preventDefault();
      if (search.value.trim()) list.querySelector('button')?.click();
    }
    if (!['ArrowUp','ArrowDown'].includes(event.key)) return;
    if (event.target !== search && !list.contains(event.target)) return;
    const buttons = [...list.querySelectorAll('button')];
    if (!buttons.length) return;
    event.preventDefault();
    const next = buttons.indexOf(event.target) + (event.key === 'ArrowDown' ? 1 : -1);
    if (next === -1) search.focus();
    else (buttons[next] || buttons.at(-1)).focus();
  };
  load();
  dialog.showModal();
  dialog.scrollTop = 0;
  if (innerWidth > 760 && !modes) search.focus({preventScroll:true});
}

function chooseRegion() {
  chooseTripPart({
    title:'어느 지역에서 만날까요?', current:region, reset:'지역 제한 없애기',
    hint:'시·도를 누르거나 시·군·구를 검색해 주세요.',
    options:() => ({
      area:true, label:'시·도', placeholder:'서울, 수원, 해운대구 등',
      quick:Object.keys(Travel.provinces), search:q => Travel.findRegions(regionNames, q),
      note:region ? '시·도를 바꾸면 교통편과 첫 일정이 초기화돼요.' : '지역을 정하면 각자 내릴 역과 함께 갈 곳도 고를 수 있어요.'
    }),
    apply:changeRegion
  });
}

function choosePlan() {
  const local = places.filter(p => Meet.within(p, region));
  chooseTripPart({
    title:'만나서 어디로 갈까요?', current:plan, reset:'첫 일정 빼기',
    hint:region + '에서 함께 갈 첫 장소를 골라주세요.',
    options:() => ({
      label:'바로 선택', placeholder:'관광지, 공원, 역, 가게 이름 검색',
      quick:Travel.firstStops(groups, region), empty:'장소 이름을 입력해 보세요.',
      search:q => Meet.search(local, q).sort((a,b) => Number(b.name === q) - Number(a.name === q)),
      note:'여행 추천순에 만나서 함께 이동할 구간을 반영해요.'
    }),
    apply:place => {
      plan = place;
      order = 'travel';
      refresh();
      if (editor.hidden) $('#results h2').focus({preventScroll:true});
    }
  });
}

function chooseArrival(index) {
  const row = rows[index];
  chooseTripPart({
    title:letter(index) + ' 교통편', current:row.arrival, reset:'교통편 빼고 출발지부터 계산',
    hint:row.place.name + '에서 출발해 어디에서 내리나요?',
    modes:Rooms.modes,
    options:mode => {
      const bus = mode === '버스', plane = mode === '항공';
      const noun = bus ? '터미널' : plane ? '공항' : '역';
      const list = bus ? groups.terminal : plane ? groups.airport : groups.station;
      return {
        label:bus || plane ? '도착 ' + noun + ' 선택' : '도착역 선택', glyph:bus ? 'bus' : plane ? 'plane' : 'train',
        placeholder:'전국 ' + noun + ' 이름 검색', empty:'도착할 ' + noun + ' 이름을 검색해 주세요.',
        quick:Travel.arrivals(list, mode, region, row.place),
        search:q => Travel.searchArrival(list,mode,q),
        note:'운행 여부는 반영하지 않아요. 예매한 표의 도착지를 골라주세요.',
        link:bus || plane ? null : mode === 'SRT'
          ? ['SR 운행구간', 'https://etk.srail.kr/cms/archive.do?pageId=KR0405000000']
          : ['코레일 승차권', 'https://www.korail.com/ticket/main']
      };
    },
    apply:arrival => {
      if (row.arrival?.place !== arrival?.place || row.arrival?.mode !== arrival?.mode) {
        delete row.ready;
        delete row.manual;
      }
      row.arrival = arrival;
      order = 'travel';
      renderFields();
      refresh();
      $('#fields').children[index].querySelector('.transport').focus({preventScroll:true});
    }
  });
}
