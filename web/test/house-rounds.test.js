import test from 'node:test';
import assert from 'node:assert/strict';
import { blank, addPath, point } from '../src/map.js';
import { Neighbourhood } from '../src/needs.js';
import { Services } from '../src/services.js';
import { Traffic } from '../src/traffic.js';

function street(count) {
  const town = blank();
  addPath(town, [point(0, 0), point(10 + count * 3, 0)]);
  for (let i = 0; i < count; i++)
    town.items.push({ type: 'house', variant: i % 4, x: 3 + 2.7 * i, z: 2.6 });
  return town;
}

const serves = (car, kind) => car === 11 + kind;

for (const count of [1, 3, 24]) test('every address gets both services with ' + count + ' residential plots', () => {
  for (const staffed of [false, true]) {
    const town = street(count), saved = structuredClone(town);
    const cars = staffed ? [{ variant: 14 }, { variant: 15 }] : [];
    const needs = new Neighbourhood(() => 0), active = new Map(), services = new Map([[3, []], [4, []]]);
    needs.sync(town);
    const ordinary = new Set();
    for (let t = 0; t < 300 * count && services.get(4).length + services.get(3).length < 4 * count + 1; t++) {
      for (const [id, job] of active) if (t >= job.until) active.delete(id);
      const next = needs.step(1, active, cars, serves);
      if (!next) continue;
      const { variant, place } = next;
      assert.ok(!active.has(place.id));
      const round = services.get(variant);
      if (round) {
        assert.ok(!place.curb);
        assert.equal(place.house, town.items[round.length % count]);
        assert.ok(![...active.values()].some(p => p.variant === variant));
        if (variant === 4) {
          assert.equal(typeof place.parcel, 'boolean');
          if (round.length >= count) assert.notEqual(place.parcel, round[round.length - count].parcel);
        }
        round.push(place);
      } else ordinary.add(variant);
      active.set(place.id, { ...place, need: true, variant, until: t + (staffed && round ? 12 : 34) });
      assert.ok(active.size <= 3);
    }
    for (const visits of services.values()) assert.ok(visits.length >= 2 * count, 'a household was starved');
    assert.ok(ordinary.size);
    assert.deepEqual(town, saved);
  }
});

test('the next address survives reordered scenery, dropped homes, added homes and pack filtering', () => {
  const town = street(4), [a, b, c, d] = town.items;
  const needs = new Neighbourhood(() => .99);
  const postOnly = Array.from({ length: 10 }, (_, k) => k === 4);
  const step = () => needs.step(40, new Map(), [], serves);
  needs.sync(town, postOnly);
  assert.equal(step().place.house, a);
  const e = { type: 'house', variant: 1, x: 14, z: -2.6 };
  town.items = [e, d, b, a];
  needs.sync(town, postOnly);
  assert.equal(step().place.house, b);
  assert.equal(step().place.house, d);
  assert.equal(step().place.house, a);
  assert.equal(step().place.house, e);
  assert.ok(!needs.places.some(p => p.house === c));
  needs.sync(town, []);
  assert.equal(step(), undefined);
  town.items = [];
  needs.sync(town, postOnly);
  assert.equal(step(), undefined);
});

test('a single house with both depots gets repeat visits from both real crews among ordinary requests', () => {
  const town = blank(), house = { type: 'house', variant: 0, x: 8, z: 2.4 };
  addPath(town, [point(0, 0), point(18, 0)]);
  town.items.push(house);
  for (const variant of [3, 4]) town.items.push({
    type: 'depot', id: town.serial++, variant, x: variant === 3 ? 1 : 5, z: 2.5, yaw: Math.PI,
  });
  const traffic = new Traffic(town), routes = new Services({ random: () => 0, roadCrew: false });
  routes.sync(town, traffic);
  const served = new Set(), mail = new Set();
  for (let i = 0; i < 1800; i++) {
    traffic.update(.1);
    routes.step(.1, traffic);
    for (const job of routes.stops.values()) {
      if (!job.served) continue;
      assert.equal(job.house, house);
      if (job.variant === 4) mail.add(job.parcel);
      served.add(job);
    }
  }
  for (const variant of [3, 4]) assert.ok([...served].filter(job => job.variant === variant).length >= 2);
  assert.deepEqual(mail, new Set([true, false]));
});

test('a permanent building project nearby cannot block a whole route', () => {
  const town = street(3), routes = new Neighbourhood(() => 0);
  routes.sync(town, Array.from({ length: 10 }, (_, k) => k === 4));
  const project = { need: true, site: {}, x: 3, z: 2.6, at: point(3, 0) };
  const stops = new Map([['building', project]]);
  for (const home of town.items) assert.equal(routes.step(12, stops, [], serves).place.house, home);
});
