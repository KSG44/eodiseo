'use strict';

const Meet = (() => {
  const radians = Math.PI / 180;
  const letters = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
  const normalize = value => value.normalize('NFC').toLowerCase().replace(/[\s·.()\-]/g, '');
  const initials = value => value.replace(/[가-힣]/g, c => letters[Math.floor((c.charCodeAt(0) - 44032) / 588)]);

  function distance(a, b) {
    const x = Math.sin((b.lon - a.lon) * radians / 2);
    const y = Math.sin((b.lat - a.lat) * radians / 2);
    const h = y * y + Math.cos(a.lat * radians) * Math.cos(b.lat * radians) * x * x;
    return 12742 * Math.asin(Math.sqrt(h));
  }

  function describeDistance(km) {
    return km < 0.9995 ? Math.round(km * 1000) + 'm' : km.toFixed(1) + 'km';
  }

  function distancesTo(origins, place) {
    const distances = origins.map(origin => distance(origin, place));
    const average = distances.reduce((sum, d) => sum + d, 0) / origins.length;
    return { place, distances, average, max: Math.max(...distances) };
  }

  const within = (place, region) => !region || place.area === region || !!place.area?.startsWith(region + ' ');

  function rank(origins, candidates, order, region, limit = 3) {
    const center = {
      lat: origins.reduce((sum, p) => sum + p.lat, 0) / origins.length,
      lon: origins.reduce((sum, p) => sum + p.lon, 0) / origins.length
    };
    const radius = Math.max(...origins.map(p => distance(p, center))) + 12;
    const results = [];
    for (const place of candidates) {
      if (region ? !within(place, region) : distance(center, place) > radius) continue;
      results.push(distancesTo(origins, place));
    }
    results.sort(order === 'average'
      ? (a, b) => Math.round(a.average * 10) - Math.round(b.average * 10) || a.max - b.max
      : (a, b) => a.max - b.max || a.average - b.average);
    return results.slice(0, limit);
  }

  function buildRail(stations, lines) {
    const platforms = new Map();
    for (const [line, ids, oneWayEdges = 0] of lines) {
      const onLine = new Map();
      let previous;
      ids.forEach((id, i) => {
        const place = stations[id];
        if (!onLine.has(place)) {
          const stop = {line, place, adjacent: [], incoming: []};
          if (!platforms.has(place)) platforms.set(place, []);
          platforms.get(place).push(stop);
          onLine.set(place, stop);
        }
        const stop = onLine.get(place);
        if (previous) {
          previous.adjacent.push(stop);
          stop.incoming.push(previous);
          if (i > oneWayEdges) {
            stop.adjacent.push(previous);
            previous.incoming.push(stop);
          }
        }
        previous = stop;
      });
    }

    function tripsFrom(origin, reverse = false) {
      const queue = [], visited = new Map(), best = new Map();
      const improves = (a, b) => !b || a.cost < b.cost || (a.cost === b.cost && a.legs.length < b.legs.length);
      function offer(stop, stops, legs) {
        const cost = stops + 3 * (legs.length - 1);
        const trip = {cost, stops, legs};
        if (!improves(trip, visited.get(stop))) return;
        visited.set(stop, trip);
        (queue[cost] ??= []).push({stop, trip});
      }
      for (const stop of platforms.get(origin)) offer(stop, 0, [stop.line]);
      for (const bucket of queue) {
        if (!bucket) continue;
        for (const {stop, trip} of bucket) {
          if (visited.get(stop) !== trip) continue;
          if (improves(trip, best.get(stop.place))) best.set(stop.place, trip);
          for (const next of reverse ? stop.incoming : stop.adjacent) offer(next, trip.stops + 1, trip.legs);
          for (const next of platforms.get(stop.place)) {
            if (next === stop) continue;
            const at = stop.place.name + '에서 ';
            offer(next, trip.stops, reverse
              ? [next.line, at + trip.legs[0], ...trip.legs.slice(1)]
              : [...trip.legs, at + next.line]);
          }
        }
      }
      return best;
    }

    return (origins, {region, onward, all = false, limit = 3} = {}) => {
      if (!origins.every(p => platforms.has(p)) || (onward && !platforms.has(onward))) return [];
      const routes = origins.map(p => tripsFrom(p));
      // Follow the edges backwards to price every meeting station → first stop, including one-way tracks.
      const next = onward && tripsFrom(onward, true);
      const results = [];
      for (const place of routes[0].keys()) {
        if (!within(place, region) || (next && !next.has(place))) continue;
        const trips = routes.map(r => r.get(place));
        if (!trips.every(Boolean)) continue;
        results.push({
          ...distancesTo(origins, place), trips, onward: next?.get(place),
          worst: Math.max(...trips.map(t => t.cost)),
          total: trips.reduce((sum, t) => sum + t.cost, 0)
        });
      }
      if (all) return results;
      return results.sort((a, b) => a.worst - b.worst || a.total - b.total || a.max - b.max).slice(0, limit);
    };
  }

  const areaKeys = new Map();
  const synonyms = new Map([
    ['홍대', '홍대입구역'], ['홍대역', '홍대입구역'], ['건대', '건대입구역'],
    ['서울대', '서울대입구역'], ['인천공항', '인천국제공항'], ['김포공항', '김포공항역'],
    ['고터', '고속터미널역'], ['동대문ddp', '동대문역사문화공원역'], ['ddp', '동대문디자인플라자'],
    ['이대', '이대역'], ['서울시', '서울'], ['제주도', '제주시']
  ]);

  function searchKey(place) {
    if (!areaKeys.has(place.area)) {
      const parts = [place.area, ...place.area.split(' ')];
      areaKeys.set(place.area, [...new Set(parts.filter(Boolean).map(normalize))]);
    }
    const name = normalize(place.name);
    return {
      name, short: initials(name), areas: areaKeys.get(place.area),
      aliases: place.aliases?.map(normalize), street: place.street && normalize(place.street)
    };
  }

  const keys = new WeakMap();
  function search(places, input) {
    const query = normalize(input);
    if (!query) return [];
    const chosung = /^[ㄱ-ㅎ]+$/.test(query);
    const preferred = synonyms.get(query);
    const hasSpace = /\s/.test(input.trim());
    const prefixes = new Map();
    const matches = [];
    for (const place of places) {
      if (!keys.has(place)) keys.set(place, searchKey(place));
      const key = keys.get(place);
      const name = chosung ? key.short : key.name;
      const station = place.kind === 'station';
      if (!prefixes.has(key.areas)) {
        const area = key.areas.find(a => query.startsWith(a) && query.length >= a.length + (hasSpace ? 1 : 2));
        prefixes.set(key.areas, area && query.slice(area.length));
      }
      const suffix = prefixes.get(key.areas);
      let score;
      if (name === preferred || (station && (name === query || name === query + '역'))) score = 0;
      else if (name === query || (suffix && (name === suffix || station && name === suffix + '역'))) score = 1;
      else if (key.aliases?.includes(query)) score = 2;
      else if (name.startsWith(query)) score = 3;
      else if (suffix && name.startsWith(suffix)) score = 4;
      else if (name.includes(query)) score = 5;
      else if (key.aliases?.some(s => s.startsWith(query))) score = 6;
      else if (query.length >= 3 && key.street && (key.street.startsWith(query) || (suffix && key.street.startsWith(suffix)))) score = 7;
      else continue;
      const business = place.kind === 'cafe' || place.kind === 'food';
      matches.push({ place, score, length: name.length, station, business });
    }
    matches.sort((a, b) => a.score - b.score || b.station - a.station || a.business - b.business || a.length - b.length);
    return matches.slice(0, 10).map(match => match.place);
  }

  return { distance, describeDistance, distancesTo, within, rank, search, buildRail };
})();

if (typeof module !== 'undefined') module.exports = Meet;
