const assert = require('node:assert/strict');
const { mkdtempSync, mkdirSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const engines = require('playwright');

const start = process.env.EODISEO_URL || pathToFileURL(resolve(__dirname, '../index.html')).href;

async function verifyTravel({page, click, get, top, layout, choose, open}) {
  const shortcut = text => get('#choices button').filter({hasText:text}).first().click();
  const mode = text => get('#modes button').filter({hasText:text}).click();
  const enterChoice = async query => {
    await get('#choiceInput').fill(query);
    await get('#choiceInput').press('Enter');
  };
  const regionOnly = async prefix => {
    const addresses = await get('#ranked .address').allTextContents();
    assert.ok(addresses.length && addresses.every(t => t.startsWith(prefix)), JSON.stringify(addresses));
  };
  await click('#exampleTrip');
  await layout();
  assert.equal(await get('.selected .actions').evaluate(el => {
    const box = el.getBoundingClientRect();
    const panel = el.closest('.panel').getBoundingClientRect();
    return box.top >= panel.top && box.bottom <= Math.min(innerHeight, panel.bottom);
  }), true, '추천 장소의 지도와 공유 버튼이 첫 화면 안에 있어야 함');
  assert.equal(await top(), '서울역');
  assert.equal(await get('#order').inputValue(), 'travel');
  assert.equal(await get('#scopeLabel span').textContent(), '서울');
  assert.deepEqual(await get('.trip').allTextContents(), ['바로 합류','바로 합류','2정거장 · 직통']);
  assert.match(await get('.reason').textContent(), /KTX 이용자 2명/);
  assert.match(await get('.first-leg').textContent(), /경복궁역까지 5정거장 · 환승 1회/);
  assert.equal(await get('.plan-pin .pin-text').textContent(), '첫 일정 · 경복궁');
  assert.equal(await get('.map-pin[aria-label*="KTX 도착지 서울역"]').count(), 2);
  const second = await get('.place-summary strong').nth(1).textContent();
  await click('#compare');
  assert.equal(await get('.candidate').count(), 2);
  await page.waitForFunction(() => !!document.querySelector('.candidate')?.style.left);
  assert.equal(await get('#connections path').count(), 0);
  await click('.candidate[aria-label^="2순위"]');
  assert.equal(await top(), second);
  assert.equal(await get('.destination .pin-text').textContent(), second);
  await click('.candidate[aria-label^="1순위"]');
  await click('#compare');
  assert.equal(await get('.plan-pin').count(), 1);
  await click('.selected .actions .primary');
  const text = await get('#shareText').inputValue();
  assert.match(text, /서울역/);
  assert.doesNotMatch(text, /부산|대전|홍대|경복궁|KTX/);
  await click('#share .close');
  await get('.place-summary').nth(1).click();
  assert.equal(await get('.destination .pin-text').textContent(), await top());
  await click('.first-leg button');
  await enterChoice('서울숲');
  assert.equal(await get('.first-leg strong').textContent(), '서울숲');
  await get('#order').selectOption('balanced');
  assert.match(await get('.first-leg').textContent(), /정렬에서 제외/);
  await click('#edit');
  assert.equal(await get('#typeHeading #order').inputValue(), 'balanced');
  await click('#itinerary');
  await click('#clearChoice');
  assert.equal(await get('.plan-pin').count(), 0);
  await click('#region');
  await enterChoice('서울특별시 종로구');
  assert.equal(await get('#region b').textContent(), '서울 종로구');
  assert.equal(await get('.transport.set').count(), 2);
  await click('#submit');
  for (const sort of ['travel','balanced','average','rail']) {
    await get('#order').selectOption(sort);
    await regionOnly('서울 종로구');
  }
  for (const kind of ['cafe','food','park','station']) {
    await click('#results [data-key=' + kind + ']');
    await regionOnly('서울 종로구');
  }
  await click('#scopeLabel');
  await shortcut('부산');
  await regionOnly('부산');
  await click('#edit');
  assert.equal(await get('.transport.set').count(), 0);
  await click('#reset');
  assert.equal(await get('#region b').textContent(), '어디든');
  await choose('A','부산역','부산역');
  await choose('B','동대구역','동대구역');
  assert.equal(await get('#exampleTrip').isVisible(), false);
  await click('#region');
  await shortcut('서울');
  await click('#submit');
  await regionOnly('서울');
  assert.match(await get('#explanation').textContent(), /연결된 전철/);
  assert.equal(await get('.candidate').count(), 2);
  await click('#compare');
  assert.equal(await get('.candidate').count(), 0);
  await click('#edit');
  await click('#itinerary');
  await shortcut('경복궁');
  await click('#submit');
  assert.equal(await top(), '경복궁역');
  await click('#edit');
  await click('#itinerary');
  await click('#clearChoice');
  const ride = i => get('.transport').nth(i).click();
  for (const [transport, place] of [['KTX','서울역'],['SRT','수서역'],['버스','서울고속버스터미널']]) {
    for (const index of [0,1]) {
      await ride(index);
      await mode(transport);
      await shortcut(place);
    }
    await click('#submit');
    assert.equal(await top(), place);
    assert.equal(await get('.distance').count(), 2);
    await layout();
    await click('#edit');
  }
  await ride(0);
  await get('#choiceInput').fill('__proto__');
  assert.equal(await get('#choices button').count(), 0);
  await mode('일반열차');
  await enterChoice('영등포역');
  assert.match(await get('.transport').first().textContent(), /일반열차 → 영등포역/);
  await choose('A','전주역','전주역');
  assert.equal(await get('.transport.set').count(), 1);
  await ride(0);
  assert.equal(await get('#choices b').first().textContent(), '용산역');
  await page.keyboard.press('Escape');
  await ride(1);
  await click('#clearChoice');
  assert.equal(await get('.transport.set').count(), 0);
  await click('#region');
  await shortcut('제주');
  for (const index of [0,1]) {
    await ride(index);
    await mode('항공');
    await enterChoice('제주공항');
  }
  await click('#submit');
  assert.equal(await top(), '제주국제공항');
  await click('.selected .save-place');
  await open();
  await click('#saved');
  assert.equal(await get('#savedList strong').textContent(), '제주국제공항');
  await click('#savedList .save-place');
  await click('#bookmarks .close');
  await click('#reset');
  await click('#region');
  await enterChoice('서울시');
  await click('#itinerary');
  await enterChoice('광화문광장');
  assert.match(await get('#reset').textContent(), /예시 지우기/);
  await click('#reset');
  assert.equal(await get('#region b').textContent(), '서울');
  assert.equal(await get('#itinerary b').textContent(), '광화문광장');
  assert.deepEqual(await get('#fields input').evaluateAll(items => items.map(i => i.value)), ['','']);
  await choose('A','부산역','부산역');
  await ride(0);
  await shortcut('서울역');
  await choose('B','홍대','홍대입구역');
  await click('#submit');
  assert.equal(await top(), '서울역');
  await click('#edit');
  await click('#region');
  await enterChoice('부산 영도구');
  assert.equal(await get('#itinerary b').textContent(), '추가');
  assert.equal(await get('.transport.set').count(), 0);
  await click('#submit');
  await get('#ranked .empty').waitFor();
  await click('#results [data-key=cafe]');
  await regionOnly('부산 영도구');
  await click('#scopeLabel');
  await click('#clearChoice');
  assert.equal(await get('#order').inputValue(), 'balanced');
  assert.equal(await get('#scopeLabel').isVisible(),false);
  assert.equal(await get('#compare').isVisible(),false);
  await layout();
}

async function verify(engine, width, height) {
  const home = mkdtempSync(resolve(tmpdir(), 'eodiseo-browser-'));
  mkdirSync(resolve(home, 'Library/Application Support/Firefox'), {recursive:true});
  const browser = await engines[engine].launch({
    env: {...process.env, HOME:home, CFFIXED_USER_HOME:home, TMPDIR:home}
  });
  try {
    const context = await browser.newContext({
      viewport: {width, height}, locale: 'ko-KR', hasTouch: width < 760, reducedMotion: 'reduce'
    });
    const page = await context.newPage();
    const issues = [];
    page.setDefaultTimeout(4500);
    page.on('pageerror', e => issues.push(e.message));
    page.on('requestfailed', req => issues.push(req.failure().errorText + ' ' + req.url().slice(0, 65)));
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      return url.origin === new URL(start).origin || ['blob:', 'data:'].includes(url.protocol)
        ? route.continue() : route.abort();
    });
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {value:{
        writeText: async text => {
          if (window.denyCopy) throw Error('Denied');
          window.clip = text;
        }
      }});
      Object.defineProperty(navigator, 'geolocation', {value:{
        getCurrentPosition(ok, fail) {
          if (window.denyGeo) fail({code:1});
          else ok({coords:{latitude:37.49798,longitude:127.0278}});
        }
      }});
    });
    const get = selector => page.locator(selector);
    const click = selector => get(selector).click();
    const open = async () => {
      await page.goto(start);
      await get('#submit:enabled').waitFor();
      await page.waitForLoadState('networkidle');
      assert.equal(await get('#mapError').isVisible(), false);
    };
    const origin = letter => page.getByRole('combobox', {name:letter + ' 출발지'});
    const choose = async (letter, query, expected) => {
      await origin(letter).fill(query);
      await get('#options [role=option]').first().click();
      assert.equal(await origin(letter).inputValue(), expected);
    };
    const top = () => get('.selected .place-summary strong').textContent();
    const layout = async () => {
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, '가로 넘침');
      assert.equal(await page.evaluate(() => {
        const panel = document.querySelector('.panel');
        return panel.scrollWidth <= panel.clientWidth + 1;
      }), true, '패널 가로 넘침');
    };
    await open();
    await layout();
    const mapReady = canvas => {
      const colors = new Set();
      const ctx = canvas.getContext('2d');
      for (let x=0; x<canvas.width; x+=17) for (let y=0; y<canvas.height; y+=17)
        colors.add(ctx.getImageData(x,y,1,1).data.slice(0,3).join(','));
      return colors.size > 35 && colors.has('166,217,250');
    };
    assert.equal(await get('#base').evaluate(mapReady), true, '지도와 한강');
    if (width < 760) {
      await page.setViewportSize({width:360, height:640});
      assert.ok(await page.evaluate(()=>{
        const buttons=['pick','fit','plus','minus'].map(id=>document.getElementById(id).getBoundingClientRect());
        return buttons.every((r,i)=>r.width>=44 && r.height>=44 && buttons.slice(i+1).every(b=>
          r.bottom<=b.top || b.bottom<=r.top || r.right<=b.left || b.right<=r.left));
      }),'지도 조작 버튼이 겹치지 않고 각 44px 이상이어야 함');
      const visibleWithoutScrolling = async selector => {
        assert.ok(await get(selector).evaluate(el => {
          const box = el.getBoundingClientRect();
          const hit = document.elementFromPoint(box.left+box.width/2,box.top+box.height/2);
          return scrollY===0 && box.top>=0 && box.bottom<=innerHeight && el.contains(hit);
        }), selector+' must fit the first screen');
      };
      for (const selector of ['#reset','#exampleTrip','#fields input[aria-label="A 출발지"]','#add','#editor [data-key=station]','#submit'])
        await visibleWithoutScrolling(selector);
      await click('#exampleTrip');
      assert.equal(await top(),'서울역');
      assert.match(await get('.selected .longest').textContent(),/최장 약/);
      for (const selector of ['#explanation','.selected .rank','.selected .place-summary strong','.selected .longest','.reason','.selected .actions a','#openPlanner'])
        await visibleWithoutScrolling(selector);
      await layout();
      await open();
      await page.setViewportSize({width:375, height:667});
      assert.equal(await get('#submit').evaluate(el => {
        const box = el.getBoundingClientRect();
        const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
        return box.bottom <= innerHeight && el.contains(hit);
      }), true, '짧은 화면에서도 검색 버튼을 바로 누를 수 있어야 함');
      await page.setViewportSize({width,height});
      await page.waitForFunction(mapReady, await get('#base').elementHandle());
    }
    assert.deepEqual(await get('#fields input').evaluateAll(inputs => inputs.map(i => i.value)), ['', '']);
    assert.equal(await get('.map-pin').count(), 0);
    await click('#reset');
    assert.deepEqual(await get('#fields input').evaluateAll(inputs => inputs.map(i => i.value)), ['홍대입구역', '청량리역', '강남역']);
    assert.equal(await get('.destination .pin-text').textContent(), '이태원역');
    assert.equal(await get('.map-pin').count(), 4);
    await click('#help');
    await get('#info[open]').waitFor();
    await page.keyboard.press('Escape');
    await click('#byRail');
    assert.equal(await get('.destination .pin-text').textContent(), '옥수역');
    await click('#submit');
    assert.equal(await top(), '옥수역');
    assert.match(await get('.selected .address').textContent(), /최대 8점/);
    assert.deepEqual(await get('.trip').allTextContents(), ['8정거장 · 직통','3정거장 · 직통','5정거장 · 환승 1회']);
    assert.match(await get('.journey p').last().textContent(), /신사역에서 3호선/);
    await get('#order').selectOption('average');
    assert.equal(await top(), '버티고개역');
    await get('#order').selectOption('balanced');
    assert.equal(await top(), '이태원역');
    assert.deepEqual(await get('.distance b').allTextContents(), ['6.7km', '6.7km', '5.0km']);
    await get('.place-summary').nth(1).click();
    assert.equal(await top(), '한강진역');
    assert.equal(await get('.destination .pin-text').textContent(), await top());
    await layout();
    for (const [kind, expected] of Object.entries({
      food:'키이츠', cafe:'Conte de Tuleur', park:'은행나무뜰', station:'이태원역'
    })) {
      await click('#results [data-key=' + kind + ']');
      assert.equal(await get('.result').count(), 3);
      assert.equal(await top(), expected);
      assert.equal(await get('.destination .pin-text').textContent(), await top());
    }
    const placeUrl = await get('.selected a').getAttribute('href');
    assert.equal(decodeURI(placeUrl), 'https://map.kakao.com/link/map/이태원역,37.5345,126.99437');
    await click('.selected .primary');
    await click('#copy');
    const shared = await page.evaluate(() => window.clip);
    assert.ok(shared.includes(placeUrl));
    assert.doesNotMatch(shared, /홍대|청량리|강남|37\.498/);
    await page.evaluate(() => { window.denyCopy = true; });
    await click('#copy');
    await get('#copyStatus').filter({hasText:'차단'}).waitFor();
    await click('#share .close');
    await click('.selected .save-place');
    await page.evaluate(() => {
      localStorage.setItem('dulsai.bookmarks.v1', localStorage.getItem('eodiseo.bookmarks.v1'));
      localStorage.removeItem('eodiseo.bookmarks.v1');
    });
    await open();
    await click('#reset');
    assert.equal(await get('.brand').textContent(), '어디서볼까');
    await click('#saved');
    assert.equal(await get('#savedList strong').textContent(), '이태원역');
    await click('#savedList .save-place');
    await get('#savedList .empty').waitFor();
    await click('#bookmarks .close');
    await click('#reset');
    assert.equal(await get('.map-pin').count(), 0);
    await click('#submit');
    assert.equal(await origin('A').getAttribute('aria-invalid'), 'true');
    await origin('A').fill('<img onerror=alert()>');
    assert.equal(await get('#options img').count(), 0);
    assert.match(await get('#options').textContent(), /일치하는 장소가 없어요/);
    await choose('A','부산역','부산역');
    await origin('B').fill('해운대');
    await origin('B').press('ArrowDown');
    await origin('B').press('Enter');
    assert.equal(await origin('B').inputValue(), '해운대역');
    await click('#submit');
    assert.equal(await top(), '경성대·부경대역');
    await get('#order').selectOption('rail');
    assert.equal(await top(), '교대역');
    assert.match(await get('.selected .address').textContent(), /부산/);
    await click('#edit');
    await click('#add');
    await choose('C', '서울역', '서울역');
    assert.equal(await get('#byRail').isVisible(), false);
    await click('#submit');
    assert.equal(await get('.distance').count(), 3);
    await page.waitForLoadState('networkidle');
    assert.equal(await get('#mapError').isVisible(), false);
    await click('#edit');
    await click('#reset');
    await choose('A', 'ㄱㄴㅇ', '강남역');
    await choose('B', '강남', '강남역');
    await click('#submit');
    assert.deepEqual(await get('.distance b').allTextContents(), ['0m', '0m']);
    await click('#edit');
    await click('#reset');
    await origin('A').focus();
    await click('#pickInstead');
    await click('#cancelPick');
    assert.equal(await origin('A').inputValue(), '');
    await click('#pick');
    await get('#base').click({position:{x:width / 2 + 30, y:height / 2 - 42}});
    await click('#confirmPick');
    assert.ok(await origin('A').inputValue());
    await page.evaluate(() => { window.denyGeo = true; });
    await origin('B').focus();
    await click('#locate');
    assert.match(await get('#toast').textContent(), /위치 권한/);
    assert.equal(await origin('B').inputValue(), '');
    await page.evaluate(() => { window.denyGeo = false; });
    await origin('B').focus();
    await click('#locate');
    assert.equal(await origin('B').inputValue(), '현재 위치');
    await click('#submit');
    assert.equal(await get('.distance').count(), 2);
    await click('#edit');
    await click('#reset');
    await click('#reset');
    await page.waitForFunction(() => !!document.querySelector('.destination')?.style.left);
    const before = await get('.destination').getAttribute('style');
    await click('#plus');
    await page.waitForFunction(style => document.querySelector('.destination').getAttribute('style') !== style, before);
    await click('#fit');
    await page.waitForFunction(style => document.querySelector('.destination').getAttribute('style') === style, before);
    await get('.destination').click();
    await click('#edit');
    for (const [i, name] of ['사당역', '신촌역', '왕십리역', '선릉역', '서울역'].entries()) {
      await click('#add');
      await choose('DEFGH'[i], name, name);
    }
    assert.equal(await get('#add').isVisible(), false);
    await click('#submit');
    assert.equal(await get('.distance').count(), 8);
    await layout();
    await click('#edit');
    await click('[aria-label="D 출발지 삭제"]');
    assert.equal(await get('.field').count(), 7);
    assert.equal(await origin('D').inputValue(), '신촌역');
    await page.evaluate(() => localStorage.setItem('eodiseo.bookmarks.v1', '{'));
    await open();
    await click('#saved');
    await get('#savedList .empty').waitFor();
    await click('#bookmarks .close');
    await verifyTravel({page, click, get, top, layout, choose, open});
    assert.deepEqual(issues, []);
    console.log('PASS', engine, width, height);
  } finally {
    await browser.close();
  }
}

(async () => {
  for (const profile of [['chromium',1440,900], ['webkit',390,844], ['firefox',1024,768]]) {
    if (process.argv[2] && profile[0] !== process.argv[2]) continue;
    await verify(...profile);
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
