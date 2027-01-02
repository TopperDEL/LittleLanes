import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3, Group, Raycaster, Vector3 } from 'three';
import { bridgeGuide } from '../src/bridge-guide.js';
import { roadEdit, connections } from '../src/connections.js';
import { batch } from '../src/land.js';
import { addPath, blank, MAX_BRIDGE, MIN_STRUCTURE, point as p, roadStroke, roadWidth } from '../src/map.js';
import { structureJoins } from '../src/road-joins.js';
import { structureGrade, STRUCTURE_HEIGHT } from '../src/structures.js';
import { resized } from '../src/scale.js';
import { CityStore } from '../src/city-store.js';

const close = (x, y, tolerance = 1e-5) => assert.ok(Math.abs(x - y) < tolerance, `${x} ≠ ${y}`);

test('the bridge follows the snapped junction, ramp grade, lane width and free cap without editing the town', () => {
  const town = blank(), world = new Group(), guide = bridgeGuide(world, batch);
  addPath(town, [p(0, -10), p(0, 10)], { lanes: 2 });
  const before = structuredClone(town);
  const path = roadStroke(town, [p(0.7, 0), p(16, 12)]);
  const drawing = { lanes: 3, direction: 'reverse' };
  guide.show(town, path, drawing);
  const [mesh] = world.children;
  assert.equal(mesh.material, guide.materials[0]);
  close(new Box3().setFromBufferAttribute(mesh.geometry.attributes.position).max.x, roadWidth(drawing) / 2);
  const end = mesh.localToWorld(new Vector3(0, 0, 20));
  close(end.x, 16);
  close(end.z, 12);
  assert.deepEqual(town, before);
  assert.equal(roadEdit(town, path, 'bridge', drawing), '');
  const [[edge, join]] = structureJoins(town);
  assert.ok(join.start.inset && !join.end.inset);
  const height = s => new Raycaster(new Vector3(0.8 * s, 5, 0.6 * s), new Vector3(0, -1, 0))
    .intersectObject(mesh)[0]?.point.y;
  assert.equal(height(-0.4), undefined);
  close(height(20.4), 0);
  close(height(10), STRUCTURE_HEIGHT, 0.03);
  for (const s of [0.2, 2.8, 3.5, 4.1, 17.7, 19.2])
    close(height(s), structureGrade(edge, 20, s / 20, join).height, 0.04);
});

test('the whole bridge turns red exactly when placing the stroke would fail, including a blocked ramp', () => {
  const town = blank(), world = new Group(), guide = bridgeGuide(world, batch);
  const [ready, blocked] = guide.materials;
  assert.ok(blocked.color.r > blocked.color.g && blocked.color.r > blocked.color.b);
  for (const length of [0.2, MIN_STRUCTURE - 0.01, MIN_STRUCTURE, MAX_BRIDGE, MAX_BRIDGE + 0.01, 200]) {
    const path = [p(0, 0), p(0, length)];
    guide.show(town, path);
    const [mesh] = world.children;
    const valid = length >= MIN_STRUCTURE && length <= MAX_BRIDGE;
    assert.equal(mesh.material, valid ? ready : blocked);
    assert.equal(!roadEdit(blank(), path, 'bridge'), valid);
    const bounds = new Box3().setFromObject(mesh);
    close(bounds.min.x, -roadWidth() / 2);
    close(bounds.max.z + bounds.min.z, length);
    assert.ok(bounds.max.y > STRUCTURE_HEIGHT);
    assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite));
  }
  addPath(town, [p(-10, 3), p(10, 3)]);
  const path = [p(0, 0), p(0, 20)];
  guide.show(town, path);
  assert.equal(world.children[0].material, blocked);
  assert.match(roadEdit(town, path, 'bridge'), /Rampen/);
  assert.equal(town.edges.length, 1);
});

test('a steady pointer reuses its preview and moving, reconfiguring or cancelling leaves no stray meshes', () => {
  const world = new Group(), town = blank(), guide = bridgeGuide(world, batch);
  const path = [p(0, 0), p(0, 20)];
  guide.show(town, path);
  const [mesh] = world.children;
  let disposed = 0;
  mesh.geometry.addEventListener('dispose', () => disposed++);
  guide.show(town, structuredClone(path));
  guide.show(town, [path[0], p(20.01, 0)]);
  assert.equal(world.children[0], mesh);
  close(mesh.localToWorld(new Vector3(0, 0, 20)).x, 20.01);
  guide.show(town, path, { lanes: 2 });
  assert.equal(disposed, 1);
  assert.equal(world.children.length, 1);
  world.children[0].geometry.addEventListener('dispose', () => disposed++);
  guide.hide();
  guide.hide();
  assert.equal(disposed, 2);
  assert.equal(world.children.length, 0);
});

test('the upper limit only affects new bridge strokes and their snap targets', () => {
  const town = blank(), end = p(MAX_BRIDGE + 1, 0);
  addPath(town, [end, p(end.x + 10, 0)]);
  const { markers } = connections(town, 'road', 'bridge');
  assert.equal(markers(end, [p(0, 0)]).active, null);
  assert.ok(markers(end, [p(1, 0)]).active);
  assert.equal(roadEdit(blank(), [p(0, 0), end], 'tunnel'), '');
  assert.equal(roadEdit(town, [p(1, 0), end], 'bridge'), '');
  const larger = resized(town, -1);
  const store = new CityStore({ length: 0, setItem(_, value) { this.data = value; }, getItem() { return this.data; } });
  assert.deepEqual(store.read(store.save('Lange Brücke', larger).id), larger);
});
