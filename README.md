<h1 align="center">
  <a href="https://eodiseo.gongongon.workers.dev/"><img src="docs/images/cover.png" width="100%" alt="어디서볼까 · 다 같이 만나기 좋은 곳을 찾아요"></a>
</h1>

<p align="center">
  <strong><a href="https://eodiseo.gongongon.workers.dev/">바로 쓰기 ↗</a></strong> · <a href="docs/guide.md">사용법</a> · <a href="CONTRIBUTING.md">기여하기</a> · <a href="README.en.md">English</a>
</p>

**어디서볼까**는 2~8명의 출발지와 교통편을 비교해 만나기 좋은 장소를 찾는 웹 앱입니다. 혼자 후보를 찾아도 되고, 친구들이 링크로 들어와 날짜를 고르고 장소에 투표해도 됩니다. 회원가입은 필요 없어요.

## 경복궁에 가는 세 친구

부산과 대전에서 KTX를 탄 두 친구는 **서울역**에 내립니다. 홍대입구역에 있는 친구도 공항철도로 두 정거장이면 도착해요. 여기서 만나면 두 명은 추가로 이동할 필요가 없어요.

[![서울역에서 두 KTX 이용자와 홍대입구역 출발자가 합류해 경복궁으로 가는 추천 지도](docs/images/seoul.png)](https://eodiseo.gongongon.workers.dev/)

[첫 화면](https://eodiseo.gongongon.workers.dev/)에서 **서울 여행 예시 → 장소 대결**을 눌러 보세요. 세 사람의 이동 시간 합계는 서울역 **8분**, 공덕역 **21분**, 시청역 **23분**으로 추정됩니다. [계산 과정 보기](docs/recommendations.md#서울역이-먼저-나오는-이유)

## 장소를 고른 뒤에도 함께

<p align="center">
  <a href="docs/images/compare.png"><img src="docs/images/compare.png" width="32%" alt="장소 대결에서 서울역, 공덕역, 시청역의 이동 시간 비교"></a>
  <a href="docs/images/course.png"><img src="docs/images/course.png" width="32%" alt="경복궁 다음에 들를 식당과 카페 등 자동 코스 미리보기"></a>
  <a href="docs/images/plan.png"><img src="docs/images/plan.png" width="32%" alt="약속 카드에서 방문 순서와 도착 및 종료 시각 확인"></a>
</p>

| 할 일 | 이렇게 해 보세요 |
| --- | --- |
| **날짜 정하기** | 친구를 초대하고 날짜 후보를 최대 3개 제안하세요. 참석 가능 시간과 교통편을 날짜별로 비교할 수 있어요. |
| **이동 한도와 투표** | 각자 갈 수 있는 곳을 지도에서 찾고, 최대 3곳에 한 곳 투표나 스마트 투표로 의견을 모으세요. |
| **[단골 모임](docs/guide.md#단골-모임)** | 자주 만나는 친구들의 이동 기록을 이 기기에 저장하고, 다음엔 누구와 가까운 곳이 좋을지 비교해요. |
| **하루 계획** | 출구나 만남 지점을 표시하고 귀가편에 맞춰 코스를 짜세요. 완성한 [약속 카드](docs/images/card.png)를 단체방에 공유하세요. |
| **[모임 준비](docs/guide.md#모임-준비)** | 채팅에서 목록을 붙여넣고 수량을 나누거나 무게에 맞춰 배분해요. 담당 인계, 출발 전 점검, 정산까지 이어져요. |
| **[당일 일정과 플랜 B](docs/guide.md#플랜-b)** | 현재 순서와 다음 길을 확인하고 비, 휴무, 지연, 귀가 시간에 맞춰 일정을 조정해요. |
| **[비용 정산](docs/guide.md#비용-정산)** | 예산과 지출, 남은 송금액을 확인하고 정산표를 이미지로 공유해요. |

> **친구를 초대할 때**　모임 링크와 [한 장짜리 참여 안내](docs/images/friends-guide.png)를 함께 보내세요. 링크는 만든 뒤 최대 24시간 동안 유효해요. 다음 주 약속이라면 **내 보관함에 저장**을 눌러 두고 [당일 새 모임을 열 수 있어요](docs/guide.md#당일-합류).

## 내 컴퓨터에서 실행하기

HTML, CSS, JavaScript로 만들었어요. 검색과 추천은 브라우저에서 처리해요. 링크 모임까지 써 보려면 Node.js만 준비하면 돼요. 별도 패키지나 지도 API 키는 필요 없어요.

```sh
git clone https://github.com/KSG44/eodiseo.git
cd eodiseo
node server.cjs
```

[http://127.0.0.1:4173](http://127.0.0.1:4173)에서 여세요. 같은 컴퓨터의 다른 브라우저로 링크 참여를 시험할 수 있습니다. 서버 없이 둘러보려면 내려받은 폴더의 `index.html`을 여세요. 이때 친구 초대는 코드로 진행합니다.

## 더 알아보기

| 문서 | 살펴볼 내용 |
| --- | --- |
| [사용 설명서](docs/guide.md) | 혼자 검색하기, 방장과 참여자, 귀가편, 약속 당일, 정산 |
| [추천 원리](docs/recommendations.md) | 이동 시간 합계와 최장 시간의 차이, 환승 점수, 시간표가 없는 구간 |
| [개발 안내](docs/development.md) | 파일별 역할, 로컬 서버, 단일 HTML, Cloudflare 빌드와 자동 조회 |
| [기여 안내](CONTRIBUTING.md) | 문제 제보, 브라우저 테스트, 변경 사항 확인 |
| [데이터와 이용 조건](docs/data.md) | 지도·시간표의 출처와 기준일, Pretendard, 코드 라이선스 현황 |

지도 데이터 © [OpenStreetMap 기여자](https://www.openstreetmap.org/copyright) · [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). 이동 시간은 추정치입니다. 실제 운행과 영업 여부는 방문 전에 확인해 주세요.
