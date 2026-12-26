[← 어디서볼까](README.md)　·　[개발 안내](docs/development.md)　·　[데이터와 이용 조건](docs/data.md)

# 기여 안내

검색이 어려운 역, 이해하기 힘든 설명, 휴대폰에서 가려지는 버튼을 알려 주셔도 좋습니다. 코드 라이선스는 아직 정해지지 않았습니다. 지도와 글꼴처럼 별도의 조건이 있는 자료는 [데이터 문서](docs/data.md)에서 확인해 주세요.

## 처음 방문했다면

| 궁금한 점 | 살펴볼 곳 |
| --- | --- |
| 예시와 다른 장소가 추천돼요 | [추천 기준](docs/recommendations.md) · [문제 제보 양식](.github/ISSUE_TEMPLATE/bug_report.md) |
| 친구가 모임에 들어오기 어려워해요 | [링크와 코드 참여 방법](docs/guide.md) · [개선 제안 양식](.github/ISSUE_TEMPLATE/feature_request.md) |
| 코드를 어디서부터 읽을까요? | [파일별 역할](docs/development.md#코드에서-길-찾기) · [서울 여행 예시 테스트](tests/browser.cjs) |

문제를 제보할 때는 **화면에서 누른 순서, 기대한 결과, 실제 결과**를 적어 주세요. 역 이름이 여러 지역에 있다면 시·군·구도 알려 주세요. 실제 초대 링크, 참여·응답 코드, 쿠키, 개인 주소와 승차권은 빼고 공개된 역이나 앱의 예시를 이용해 주세요.

## 로컬에서 확인하기

저장소 루트에서 아래 명령을 실행합니다. 기본 검사는 내장 SQLite가 있는 Node.js 26에서 확인했습니다. HTTP 검사는 임시 로컬 서버를 직접 열고 닫습니다.

```sh
node --test tests/*.test.cjs
node tests/rooms-http.cjs
```

**한 가지 동작을 먼저 확인하려면** 관련 테스트 파일만 선택할 수 있습니다.

| 변경 영역 | 실행 예시 |
| --- | --- |
| 지도와 데이터 | `node --test tests/data.test.cjs` |
| 장소 비교와 이동 공평성 | `node --test tests/meet.test.cjs tests/balance.test.cjs` |
| 시간표와 도착 시각 | `node --test tests/transit.test.cjs tests/schedule.test.cjs` |
| 날짜, 제안, 투표 | `node --test tests/dates.test.cjs tests/suggestion.test.cjs tests/room.test.cjs` |
| 코스와 중간 합류 | `node --test tests/course.test.cjs tests/timeline.test.cjs` |
| 출발 일정과 정산 | `node --test tests/departure.test.cjs tests/settlement.test.cjs` |
| 당일 일정과 정산 인원 | `node --test tests/backup-clock.test.cjs tests/stability.test.cjs` |
| Worker 모임 조회와 만료 | `node --test tests/worker-store.test.cjs` |
| 배포 파일과 오프라인 캐시 | `node --test tests/cloudflare.test.cjs` |

## 브라우저 테스트

브라우저 검사에만 Playwright가 필요합니다. 이미 사용할 수 있다면 설치 단계는 건너뛰세요. 아래는 저장소의 패키지 목록이나 잠금 파일을 바꾸지 않고 로컬에 준비하는 예시입니다.

```sh
npm install --no-save --package-lock=false playwright
npx playwright install chromium webkit firefox
```

```sh
node tests/browser.cjs
node tests/together.cjs chromium
node tests/polling.cjs
```

첫 검사는 Chromium, WebKit, Firefox에서 추천 화면을 엽니다. 두 번째는 초대부터 일정 확정까지 서로 다른 두 세션으로 확인합니다. 마지막은 자동 조회, 가려진 창, 재접속과 요청 제한 뒤 복구를 검사합니다.

<details>
<summary><strong>기능별 브라우저 검사 전체 보기</strong></summary>

```sh
node tests/purpose-browser.cjs
node tests/reunion.cjs
node tests/library.cjs
node tests/today.cjs chromium
node tests/homebound.cjs chromium
node tests/dates.cjs chromium
node tests/group-trips.cjs chromium
node tests/span.cjs chromium
node tests/timeline.cjs chromium
node tests/tickets.cjs chromium
node tests/spot.cjs chromium
node tests/late.cjs chromium
node tests/suggestion.cjs chromium
node tests/departure.cjs chromium
node tests/course.cjs chromium
node tests/settlement.cjs chromium
node tests/outings.cjs chromium
node tests/stability.cjs chromium
node tests/together.cjs webkit
node tests/together.cjs firefox
```

기본 브라우저 검사는 로컬 파일이나 임시 서버를 사용합니다. [단일 HTML](docs/development.md#단일-파일-만들기)을 검사하려면 `EODISEO_URL`을 지원하는 테스트에 로컬 파일 URL을 지정하세요. 실제 사용자 모임의 주소를 넣지 마세요.

</details>

## 검색과 일정 표시 속도 비교

`node tools/cloudflare.cjs`로 로컬 빌드를 만든 뒤 `node tests/performance.cjs`를 실행하세요. Chromium에서 첫 검색과 약속 20개 표시를 각각 5회 측정합니다. 결과는 밀리초 단위의 최솟값, 중앙값, 최댓값 순서입니다. `Frame`이 붙은 값은 다음 애니메이션 프레임까지의 시간입니다.

이전 빌드가 있으면 `node tests/performance.cjs ../before/.build/public .build/public`처럼 두 폴더를 지정하세요. 검색 결과 순서와 약속 상태가 일치하는지 확인하면서 두 버전을 번갈아 실행합니다.

## 변경 사항을 설명할 때

- 한 가지 문제와 해결 방법을 중심으로 설명하고, 동작이 달라졌다면 같은 상황을 확인하는 테스트를 추가해 주세요.
- 화면 변경은 좁은 휴대폰 화면과 PC에서 확인하세요. 키보드로 이동·선택·닫기가 가능한지도 확인하면 좋습니다.
- 모임 변경은 방장과 참여자의 화면을 각각 열어 개인 입력값이 다른 참여자에게 보이지 않는지 확인해 주세요.
- [변경 설명 양식](.github/PULL_REQUEST_TEMPLATE.md)에 실행한 검사와 확인하지 못한 부분을 구분해 적어 주세요. 문서만 바꿨다면 링크와 이미지, 예시의 버튼 이름을 확인하면 됩니다.
