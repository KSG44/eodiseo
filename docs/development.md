[← 어디서볼까](../README.md)　·　[테스트와 기여](../CONTRIBUTING.md)　·　[추천 원리](recommendations.md)

# 개발 안내

**브라우저에서 먼저 실행해 보세요.** 검색, 추천, 이동 시간 계산, 카드 생성과 비용 정산은 브라우저에서 처리합니다. 두 사람이 같은 링크로 들어와 진행 상황을 공유할 때 모임 서버가 필요합니다.

| 목적 | 시작 방법 | 모임 상태를 두는 곳 |
| --- | --- | --- |
| 화면과 추천 로직 확인 | 저장소의 `index.html` 열기 | 파일 모드. 초대·응답 코드를 직접 교환 |
| 참여·투표·확정 개발 | `node server.cjs` | Node.js 프로세스 메모리 |
| HTML 한 파일로 전달 | [단일 파일 만들기](#단일-파일-만들기) | 파일 모드와 동일 |
| 호스팅 구조 이해 | [Cloudflare 빌드](#cloudflare-빌드) | Worker와 SQLite 기반 Durable Object |

## 로컬에서 모임 하나 열기

저장소 루트에서 실행합니다. 기본 서버와 단위 테스트에는 Node.js 외의 패키지가 필요하지 않습니다. 기본 검사에는 Node.js 26을 사용했습니다.

```sh
node server.cjs
```

1. [127.0.0.1:4173](http://127.0.0.1:4173)에서 **친구 초대**를 누릅니다. 방장 이름은 하늘, 출발지는 부산역으로 입력합니다. **선택 설정**을 열고 교통편은 KTX, 도착지는 서울역으로 설정합니다.
2. 방장 화면의 **초대 링크 복사**로 받은 주소를 같은 컴퓨터의 다른 브라우저나 별도 프로필에서 엽니다. 두 번째 참여자는 별빛, 시청역으로 입력합니다.
3. 방장 화면에서 **함께 갈 후보 고르기**를 누르고 투표할 장소를 선택해 투표를 시작합니다. 두 화면에서 투표하면 각각의 표가 집계되는지 확인합니다.
4. **시간과 일정 정하기**에서 일정을 고르고 확정합니다. 참여자도 **약속 카드 열기**로 같은 결과를 봅니다. 종료하려면 터미널에서 Ctrl+C를 누르세요. 서버가 종료되면 임시 모임도 사라집니다.

위 흐름을 자동으로 검증하는 [브라우저 테스트](../tests/together.cjs)와 [실행 방법](../CONTRIBUTING.md#브라우저-테스트)이 있습니다.

<details>
<summary><strong>같은 Wi-Fi의 다른 기기에서 확인하기</strong></summary>

신뢰하는 사설망에서만 사용하세요. 각 기기의 `127.0.0.1`은 그 기기 자신을 가리키므로 서버 터미널에 출력된 사설망 주소로 먼저 접속해 링크를 생성하세요.

```sh
node server.cjs --lan
```

사설 IPv4 주소 하나에만 연결합니다. 사설망이 여러 개면 `EODISEO_HOST`로 주소를 지정하고 `PORT`로 포트를 선택할 수 있습니다. 로컬 HTTP 서버를 인터넷에 직접 공개하지 마세요.

별도의 HTTPS 프록시를 사용하는 경우 `EODISEO_ORIGIN`에 경로가 없는 외부 HTTPS 원점을 지정하세요. 프록시가 원래 호스트와 Origin을 그대로 전달해야 합니다.

</details>

## 코드에서 길 찾기

[첫 화면](../index.html)의 지연 로딩 스크립트는 문서에 적힌 순서대로 실행됩니다. [app.js](../app.js)가 출발지와 검색 결과를 화면에 연결합니다.

| 바꾸고 싶은 부분 | 먼저 볼 파일 |
| --- | --- |
| 입력, 장소 검색, 지도 표시 | [app.js](../app.js) · [chooser.js](../chooser.js) · [map.js](../map.js) · [style.css](../style.css) |
| 거리와 지역, 약속 목적 | [meet.js](../meet.js) · [travel.js](../travel.js) · [purpose.js](../purpose.js) |
| 전철과 시간 비교, 날짜별 가능 시간 | [transit.js](../transit.js) · [timing.js](../timing.js) · [schedule.js](../schedule.js) · [dates.js](../dates.js) |
| 초대, 역할, 투표, 확정 | [together.js](../together.js) · [room.js](../room.js) · [room-access.cjs](../room-access.cjs) |
| 일정 편집, 자동 코스, 중간 합류 | [planner.js](../planner.js) · [itinerary.js](../itinerary.js) · [course.js](../course.js) · [timeline.js](../timeline.js) |
| 만남 지점, 출발과 귀가 | [rendezvous.js](../rendezvous.js) · [departure.js](../departure.js) · [homebound.js](../homebound.js) |
| 카드, 보관함, 캘린더, 정산 | [card.js](../card.js) · [library.js](../library.js) · [calendar.js](../calendar.js) · [settlement.js](../settlement.js) |
| 설치와 오프라인 지도 | [install.js](../install.js) · [service-worker.js](../service-worker.js) · [tools/offline.cjs](../tools/offline.cjs) |
| HTTP 처리와 저장 | [server.cjs](../server.cjs) · [worker.mjs](../worker.mjs) · [protection.mjs](../protection.mjs) |

### 투표 한 표가 반영되는 과정

1. [together.js](../together.js)가 선택한 후보와 투표 회차를 모아 링크 모임이면 `POST /api/room`으로 보냅니다. 이미 선택한 후보를 다시 누르면 전송을 생략합니다.
2. [server.cjs](../server.cjs)와 [worker.mjs](../worker.mjs)는 공통으로 [room.js](../room.js)의 규칙을 사용합니다. `Rooms.act`가 현재 단계, 참여자, 회차와 후보를 확인합니다.
3. `Rooms.view`가 요청자에게 보여 줄 데이터만 만듭니다. 방장과 참여자의 응답은 다릅니다. 확정 전에 참여자가 정보를 변경하거나 나가면 후보와 표를 비우고 다시 모집합니다. 확정 뒤 준비물이 있는 모임에서 나가면 그 사람의 담당만 해제하고 약속은 유지합니다.
4. 브라우저는 응답으로 화면을 갱신합니다. 코드 모임에서는 방장이 응답을 직접 반영하므로 자동 조회가 없습니다.

기본 참여 식별자는 탭의 세션 저장소에 있습니다. 다시 참여하기를 선택하면 모임별로 만료되는 HttpOnly 쿠키를 추가합니다. 초대 링크에 관리자 권한이나 개인 입력값을 넣지 않습니다. 예제·이슈에 실제 모임 링크나 응답 코드를 첨부하지 마세요.

## 단일 파일 만들기

아직 존재하지 않는 출력 경로를 사용하세요. 아래 명령은 저장소 바깥에 파일을 만듭니다.

```sh
node tools/onefile.cjs ../eodiseo-demo.html
```

[tools/onefile.cjs](../tools/onefile.cjs)가 스타일, 스크립트, 지도, 글꼴과 글꼴 라이선스를 HTML에 포함합니다. 파일을 열어 **서울 여행 예시**, 장소 비교, 코드 초대와 카드 저장을 시험할 수 있습니다.

## Cloudflare 빌드

운영 저장소의 `main`은 Cloudflare Workers Builds와 연결되어 있습니다. 문서와 화면 확인에는 로컬 빌드만으로 충분합니다.

```sh
node tools/cloudflare.cjs
```

- [wrangler.jsonc](../wrangler.jsonc)가 [빌드 스크립트](../tools/cloudflare.cjs)를 실행합니다. 빌드할 때마다 `.build/public/`을 다시 만들므로 이 폴더를 직접 수정하지 마세요.
- 브라우저용 앱 스크립트를 실행 순서대로 `app.js`에 묶습니다. 장소, 지역, 시간표와 지도 데이터는 따로 두고 배포 파일을 기준으로 오프라인 캐시 버전을 계산합니다. [회귀 테스트](../tests/cloudflare.test.cjs)
- 서버에서 장소를 검증하는 `.build/catalog.json`은 공개 폴더 밖에 둡니다. 모임 API는 오프라인 캐시에 넣지 않습니다.
- 기존 프로젝트에서는 Wrangler 4.173.1로 `wrangler dev --local`을 확인했습니다. Worker는 Turnstile 검증 설정이 없으면 링크 모임 생성을 거부합니다. 초대와 투표를 로컬에서 시험할 때는 Node.js 서버를 사용하면 됩니다.

**운영 설정**　공개 사이트 키는 `turnstile-public.json`에, 비밀 값은 Cloudflare의 `TURNSTILE_SECRET`에 따로 둡니다. 다른 도메인에서 운영하려면 해당 운영자가 관리하는 설정을 사용해야 합니다. 비밀 값은 소스나 문서에 넣지 마세요.

현재 Worker는 하나의 Durable Object에 최대 200개 모임을 보관합니다. 생성 24시간 뒤 접근을 차단하고 알람으로 만료 데이터를 정리합니다. 방장이 종료하면 해당 모임을 삭제합니다. [설정 파일](../wrangler.jsonc)의 요청 제한은 IP별 60초에 모임 API 240회, 그중 생성 시도 6회입니다. [생성 검증](../protection.mjs)은 링크 모임을 만들 때만 수행합니다.

## 링크 모임 자동 조회

모임 창이 보이고 인터넷에 연결되어 있을 때만 변경 사항을 자동으로 확인합니다. 정산 탭을 보거나 보관함 저장 창과 귀가 시간 조정 창이 모임을 가리는 동안에는 조회를 멈춥니다. 마지막 응답을 받은 지 3초 안에 모임 창을 다시 열면 남은 시간만 기다렸다가 확인합니다. 바로 확인하려면 **새로고침**을 누르세요.

| 단계 | 기본 조회 간격 | 3분 이상 조작과 변경이 없을 때 |
|---|---|---|
| 참여자 모집 | 3초 → 6초 → 12초 → 24초 → 30초 | 최대 60초 |
| 장소 투표 | 3초 → 6초 → 12초 → 15초 | 최대 30초 |
| 약속 확정 | 60초 | 최대 120초 |
| 당일 이동 상태를 공유할 수 있는 참여자 | 3초부터 두 배씩 늘려 최대 60초 | 최대 60초 유지 |

모임 창을 다시 사용하면 기본 간격으로 돌아갑니다. 새 참여나 투표, 당일 이동 상태 변경을 감지하면 3초부터 다시 확인합니다.

미완료 물품이 있는 준비물 탭을 열면 다음 조회까지 최대 8초를 기다립니다. 준비물만 변경되면 준비물 탭에서 8초, 일반 모임 창에서 60초부터 다시 확인합니다. 변화가 없으면 조회 간격을 두 배씩 늘립니다. 준비가 모두 끝나고 3분간 조작이 없는 미래 모임의 상한은 180초입니다.

자동 조회에서 보낸 `known`의 버전, 참여 순번, 브라우저 복원 여부가 유효한 현재 참여자와 일치하면 서버는 `{"unchanged":true}`만 반환합니다. API 호출 수는 동일하며 응답 본문 크기가 줄어듭니다. 수동 새로고침, 충돌 복구, 참여 정보 변경 시에는 전체 응답을 받습니다.

조회 제한에 걸리면 1분 후에 다시 시도합니다. 이미 선택한 후보를 다시 누르거나 참여 정보를 그대로 저장하면 서버에 변경 요청을 보내지 않습니다.

[자동 조회 테스트](../tests/polling.cjs)는 조작 후 복귀, 모임 창을 가린 상태, 빠른 재진입과 요청 제한 후 복구를 확인합니다.

## 공용 준비물 검증

[준비물 규칙](../prep.js)은 브라우저 미리보기와 서버에서 함께 사용합니다. [모임 상태](../room.js)의 선택 필드 `prep`은 첫 변경 때 생성합니다. 서버는 기존 참여 키로 담당자를 찾고, 클라이언트에는 해당 버전의 참여자 순번만 보냅니다. 확정 또는 당일 모임의 참여자에게만 `state.prep`을 반환합니다. 코드 모임에는 공유 저장소가 없습니다.

- 기존 `POST /api/room`의 `view`에 목록이 포함됩니다. 새 폴링 타이머는 없습니다. `op: "prep"`은 현재 `revision`, 본인 순번 `seat`, `change`를 보냅니다. 방장은 add, edit, delete, assign, distribute, split, import, batch를 할 수 있습니다. 참여자는 claim, release, status로 자기 담당을 관리합니다. 방장은 다른 사람의 담당도 관리합니다. 인계는 담당자의 offer와 cancel, 수신자의 accept와 decline만 허용합니다.
- 서버가 권한과 버전을 검사한 뒤 변경 전체를 한 번에 적용합니다. 단일 항목은 마지막 변경 시점(`changedAt`)과 구성원 변경 시점(`rosterAt`) 이후의 버전이면 허용합니다. 목록 추가, 일괄 작업, 수량 분할과 자동 배분에는 최신 모임 버전이 필요합니다. 동일한 저장은 버전과 DB를 그대로 둡니다. Node는 단일 프로세스 메모리에서, Worker는 같은 Durable Object의 동기 SQLite 조회와 갱신 사이에 비동기 대기 없이 처리합니다. 충돌(409) 후 재조회하며 변경은 자동 재전송하지 않습니다. 잘못된 입력은 400, 권한 없음은 403, 만료는 404입니다. 기존 8 KiB 제한은 최대 50개를 처리하는 import와 batch에만 32 KiB로 늘립니다.
- 공용 목록의 만료 시각은 모임 생성 후 24시간으로 고정합니다. 만료 시점부터 읽기와 변경을 거부합니다. Node는 1분 간격 또는 생성 시 정리하고 Worker는 알람 또는 생성 시 만료 행을 삭제합니다. 운영 로그와 백업 보존 기간, 요청량과 무료 한도는 출시 전 별도로 점검하세요.
- [기기 저장](../prep-local.js)은 기존 약속 카드와 별도 키를 사용합니다. 저장한 목록에는 물품명, 수량, 단위, 부담, 무게와 선택한 템플릿 이름을 남깁니다. 운반 한도는 배분 시에만 쓰며, 정산 금액과 개인 체크리스트는 서버에 보내지 않습니다. 이전 버전은 추가 필드를 무시합니다. 롤백 중에는 공유 편집을 중단하고 복귀 후 새로고침하세요. 테이블 변경은 없습니다.

[브라우저 테스트 준비](../CONTRIBUTING.md#브라우저-테스트) 후 다음 명령으로 검증합니다. 테스트는 임시 로컬 서버와 가상 참여자를 사용합니다.

```sh
node --test tests/prep*.test.cjs
node tests/prep-traffic.cjs
node tests/polling.cjs
node tests/prep-browser.cjs chromium
node tests/prep-browser.cjs webkit
node tests/prep-browser.cjs firefox
```
