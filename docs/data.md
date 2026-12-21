[← 어디서볼까](../README.md)　·　[추천 원리](recommendations.md)　·　[개발 안내](development.md)

# 데이터와 이용 조건

**프로젝트 자체 코드와 문서의 라이선스는 아직 정하지 않았습니다.** 아래 출처와 이용 조건은 각각 해당 자료에 적용됩니다.

## 지도와 장소

지도와 장소 데이터 © [OpenStreetMap 기여자](https://www.openstreetmap.org/copyright) · [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/)

| 자료 | 출처 | 저장소에서 쓰는 방식 |
| --- | --- | --- |
| 국내 지도·장소·노선 | [Geofabrik 대한민국 추출본](https://download.geofabrik.de/asia/south-korea.html) · 2026년 12월 19일 | 지도 도형을 단순화하고 검색용 이름을 추려 가까운 동명 역을 정리했습니다. |
| 주변 육지 윤곽 | [Natural Earth 1:10m Land](https://www.naturalearthdata.com/downloads/10m-physical-vectors/10m-land/) | 국내 지도 주변의 해안선을 표현합니다. |
| 앱 글꼴 | [Pretendard Variable 1.3.9](https://github.com/orioncactus/pretendard) | [SIL Open Font License 1.1 전문](../assets/Pretendard-LICENSE.txt)을 함께 제공합니다. |

원본 추출 파일명은 `south-korea-261219.osm.pbf`입니다. OSM을 가공한 지도와 장소 데이터베이스는 ODbL 1.0으로 제공합니다. [장소 목록](../data/places.js)과 [지역별 지도](../data/map/)는 gzip으로 압축한 JSON을 Base64로 담고 있습니다. [데이터 테스트](../tests/data.test.cjs)는 압축을 풀어 좌표, 노선, 지도 도형을 검사합니다.

앱에는 국내 모든 주소와 영업장이 들어 있지 않습니다. 가게가 검색되지 않으면 **가까운 역이나 동네**를 선택하거나 개인 검색에서 지도를 눌러 출발지를 직접 지정하세요. 오류를 제보할 때는 집 주소 대신 공개된 역·시설 이름을 사용해 주세요.

## 전철 시간표

| 노선 | 자료 기준일 | 적용 방식 |
| --- | --- | --- |
| [서울 열린데이터광장 지하철 시각표](https://data.seoul.go.kr/dataList/OA-22522/F/1/datasetView.do) | 2025년 9월 30일 | 지원되는 서울 1~9호선 일반열차의 평일·토요일·일요일 자료를 사용합니다. |
| [공항철도 일반열차 시각표](https://www.airportrailroad.com/train/normal/info/030/0) | 2025년 12월 29일 | [transit.js](../transit.js)에 대표 구간 시간을 담았습니다. |

두 자료 모두 실시간 운행 정보가 아닙니다. KTX와 SRT의 운행편, 승차권 유효 여부를 앱에서 조회하지 않습니다. 출발 전 [코레일](https://www.korail.com/ticket/main)이나 [SR](https://etk.srail.kr/cms/archive.do?pageId=KR0405000000)에서 실제 이용할 열차를 확인하세요.

### 시간표를 다시 만들 때

프로젝트 루트에서 UTF-8 CSV와 **별도의 출력 경로**를 지정합니다. 아래의 `timetable.csv`는 직접 준비한 원본의 예시 이름입니다.

```sh
node tools/timetable.cjs timetable.csv timetable-preview.js
```

[변환 도구](../tools/timetable.cjs)는 시간 순서가 맞고 노선도에서 연결되는 구간을 추립니다. 출력 경로를 생략하면 현재 [시간표 파일](../data/timetable.js)을 덮어쓰므로 비교용 파일을 먼저 만드세요. 실제 데이터를 교체했다면 아래 검사를 실행하세요.

```sh
node --test tests/data.test.cjs tests/transit.test.cjs
```

자료를 바꿀 때는 이 문서와 [앱 이용 방법](../index.html)의 기준일·출처도 함께 확인해 주세요.
