<p align="center">
  <a href="https://eodiseo.gongongon.workers.dev/"><img src="docs/images/cover.png" width="100%" alt="Eodiseo · Where should we meet?"></a>
</p>

<p align="center">
  <strong><a href="https://eodiseo.gongongon.workers.dev/">Try the app ↗</a></strong> · <a href="README.md">한국어</a> · <a href="docs/guide.md">Guide (KO)</a> · <a href="CONTRIBUTING.md">Contribute (KO)</a>
</p>

# Eodiseo · Where should we meet?

**Eodiseo** helps 2–8 people choose a meeting place in South Korea. Compare travel times, vote on places, and share an itinerary. No account required. The interface is in Korean.

## Try a trip to Seoul

Open the [demo](https://eodiseo.gongongon.workers.dev/) and select **서울 여행 예시** (Seoul trip example). Two friends arrive at Seoul Station by KTX from Busan and Daejeon. The third is two stops away at Hongik University Station. All three are heading to Gyeongbokgung Palace together.

[![The map recommends meeting at Seoul Station before heading to the palace](docs/images/seoul.png)](docs/images/seoul.png)

Select **장소 대결** (compare places). Two friends can meet at the station as soon as they arrive. The app measures their onward travel from the arrival station, excluding the intercity ride. You can prioritize the shortest group total, the shortest maximum travel time, or fewer transfers.

| On the screen | What you can do |
| --- | --- |
| **친구 초대** · Invite | Create a room, propose up to three dates, and share the invite link privately. |
| **우리 모임** · Our group | Compare travel limits on the map and pick one place or rate each candidate. The host can adjust the itinerary and share progress on the day. |
| **주변과 일정** · Itinerary | Pick a meeting point and add up to six stops. Check the latest departure for your return train. |
| **약속 카드** · Meeting card | Share the [plan](docs/images/card.png), export a calendar event, or split expenses with the people who joined each activity. |
| **보관함** · Saved plans | Save the plan in this browser. If the link expires, open a new room from the saved plan on the day of the meetup. |

**Room links last up to 24 hours from creation.** Only you and the host can see your starting point, availability, travel details and place suggestion. Anyone with the link can see names, published choices, vote counts and the confirmed plan. Group history and expense records are saved only when you choose to keep them in this browser. Expense reports include names and amounts and leave out personal budgets.

## Run locally

Open `index.html` directly for search, comparisons and code-based invitations. To try shared rooms on one computer, run the included Node.js server. No package installation or map API key is needed.

```sh
git clone https://github.com/KSG44/eodiseo.git
cd eodiseo
node server.cjs
```

Visit [127.0.0.1:4173](http://127.0.0.1:4173). Try the invite link in a second browser on the same computer. Stop the server with Ctrl+C. Local rooms are kept in memory.

```sh
node --test tests/*.test.cjs
node tests/rooms-http.cjs
```

See [how recommendations work](docs/recommendations.md), [development notes](docs/development.md) and [contribution guidelines](CONTRIBUTING.md) in Korean.

## Data and reuse

Travel times are estimates. Check live service and opening hours separately. Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).

The project has not selected a license for its own code and documentation yet. See [data sources and terms](docs/data.md) for the separate terms covering maps, timetables and fonts.
