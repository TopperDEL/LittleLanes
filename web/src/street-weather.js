import * as T from 'three';
import { ASPHALT } from './structures.js';
import { makeModel } from './models.js';
import { leafPrint } from './leaf-print.js';
import { seasonAt, SEASON_SECONDS, snowCover } from './seasons.js';
import { refillSeconds } from './street-events.js';

// Consecutive road tiles must share their boundary. Skip empty rows and
// columns so two small streets at opposite ends of a room retain detail.
function axis(tiles, size, key) {
  const starts = [...new Set(tiles.map(tile => tile[key]))].sort((a, b) => a - b);
  const offset = new Map();
  let length = 0;
  for (const start of starts) {
    if (!offset.has(start)) length += 1;
    offset.set(start, length);
    length += size;
    offset.set(start + size, length);
  }
  length += 1;
  return {
    pixels: Math.min(1536, length * 12),
    length,
    at(value) {
      const start = Math.floor(value / size) * size;
      return (offset.get(start) + (value - start)) / length;
    },
  };
}

// A texel records when the lane will be full again, in quarter seconds
// since the season started. Zero means untouched. Only a moving brush
// writes pixels. The shader handles refilling without further uploads.
function trackMap() {
  const map = new T.DataTexture(new Uint8Array(4), 1, 1);
  map.minFilter = map.magFilter = T.LinearFilter;
  map.needsUpdate = true;
  let samples, last, x, z, scale, fullUpload = false;

  const asphalt = new T.Color(ASPHALT).toArray().map(Math.fround);
  function project(geometry) {
    const { position, normal, color } = geometry.attributes;
    const uv = new Float32Array(position.count * 2);
    for (let i = 0; i < position.count; i++) {
      // The batched bridges also contain railings, supports and road
      // markings. Include steep approaches beside wide intersections,
      // but never project onto the slab's vertical faces or underside.
      if (color && (normal.getY(i) < 0.35 || color.getX(i) !== asphalt[0] ||
          color.getY(i) !== asphalt[1] || color.getZ(i) !== asphalt[2])) {
        uv[i * 2] = -1;
        continue;
      }
      uv[i * 2] = x.at(position.getX(i));
      uv[i * 2 + 1] = z.at(position.getZ(i));
    }
    geometry.setAttribute('trackUv', new T.BufferAttribute(uv, 2));
  }

  function resize({ tiles, size }, townSize) {
    scale = townSize;
    x = axis(tiles, size, 'x');
    z = axis(tiles, size, 'z');
    const width = x.pixels, height = z.pixels;
    if (map.image.width !== width || map.image.height !== height) {
      map.dispose();
      map.image = { data: new Uint8Array(width * height * 4), width, height };
    }
    samples = null;
  }

  function stamp(point, start, full) {
    const { data, width, height } = map.image;
    const sx = width / x.length, sz = height / z.length;
    const ratio = point.size / scale;
    const cx = x.at(point.x * ratio) * width - 0.5, cz = z.at(point.z * ratio) * height - 0.5;
    if (!Number.isFinite(cx) || !Number.isFinite(cz)) return;
    const until = Math.round((point.time - start + refillSeconds) * 4);
    const radius = 0.37;
    const left = Math.max(0, Math.ceil(cx - radius * sx)), right = Math.min(width - 1, Math.floor(cx + radius * sx));
    const top = Math.max(0, Math.ceil(cz - radius * sz)), bottom = Math.min(height - 1, Math.floor(cz + radius * sz));
    if (right < left) return;
    for (let j = top; j <= bottom; j++) {
      for (let i = left; i <= right; i++) {
        if (((i - cx) / sx) ** 2 + ((j - cz) / sz) ** 2 > radius ** 2) continue;
        const p = 4 * (j * width + i);
        // Overlap at ramps, but keep the bridge and road below independent.
        if (Math.abs(point.height) < 0.6) data[p] = until;
        if (point.height > 0.15) data[p + 1] = until;
        if (point.height < -0.15) data[p + 2] = until;
      }
      if (!full) map.addUpdateRange(4 * (j * width + left), 4 * (right - left + 1));
    }
  }

  function update(tracks) {
    const full = samples !== tracks.samples;
    if (full) {
      samples = tracks.samples;
      last = -1;
      map.clearUpdateRanges();
      map.image.data.fill(0);
    }
    if (!full && (!samples.length || samples.at(-1).time === last)) return;
    // A rebuild or a switch between towns replays at most twelve seconds.
    let from = samples.length;
    while (from && samples[from - 1].time > last) from--;
    for (let i = from; i < samples.length; i++) stamp(samples[i], tracks.start, full || fullUpload);
    last = samples.at(-1)?.time ?? last;
    if (full) fullUpload = true;
    map.needsUpdate = true;
  }
  map.onUpdate = () => { fullUpload = false; };
  return { map, resize, project, update };
}

// Use the road paint itself as the stencil, including bends, junctions
// and every lane. The print stays fixed in town space across atlas seams.
export function streetWeather(world, batch) {
  const trails = trackMap(), empty = { samples: [] };
  const uniforms = {
    streetLeaves: { value: leafPrint() },
    streetTracks: { value: trails.map },
    streetClock: { value: 0 },
    streetCover: { value: 0 },
  };
  const stranded = batch(makeModel('stop', 8).getObjectByName('load'));
  stranded.name = 'breakdown';
  stranded.visible = false;
  world.add(stranded);

  function shader(program, deck) {
    Object.assign(program.uniforms, uniforms);
    const varying = 'varying vec3 streetPosition; varying vec2 trail;\n';
    program.vertexShader = 'attribute vec2 trackUv;\n' + varying + program.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nstreetPosition = position; trail = trackUv;');
    program.fragmentShader = varying + /* glsl */ `
      uniform sampler2D streetLeaves, streetTracks;
      uniform float streetClock, streetCover;
      vec3 settled(vec3 base, float asphalt) {
        if (streetCover == 0.0 || asphalt <= 0.0) return base;
        vec3 tracks = texture2D(streetTracks, trail).rgb;
        float cleared = streetPosition.y > 0.36 ? tracks.g : streetPosition.y < -0.36 ? tracks.b : tracks.r;
        float load = 1.0 - smoothstep(0.0, ${(refillSeconds - 2).toFixed(1)}, 63.75 * cleared - streetClock);
        if (streetCover > 0.0) {
          return mix(base, vec3(0.81, 0.91, 1.0), 0.87 * asphalt * streetCover * load);
        }
        vec4 leaf = texture2D(streetLeaves, mat2(0.20, 0.15, -0.15, 0.20) * streetPosition.xz);
        return mix(base, leaf.rgb, leaf.a * asphalt * -streetCover * load);
      }
    ` + program.fragmentShader;
    if (deck) program.fragmentShader = program.fragmentShader.replace('#include <color_fragment>',
      `#include <color_fragment>
      diffuseColor.rgb = settled(diffuseColor.rgb, step(0.0, trail.x));`);
  }
  const decks = new T.MeshLambertMaterial({ vertexColors: true });
  decks.onBeforeCompile = function deckWeather(program) { shader(program, true); };

  function step(elapsed, routes, stops) {
    stranded.visible = false;
    if (stops) for (const job of stops.values()) {
      if (job.variant !== 8 || !(job.amount > 0) || job.car != null) continue;
      stranded.visible = true;
      stranded.position.set(job.x, -0.07, job.z);
      stranded.rotation.y = job.yaw - Math.PI / 2;
      break;
    }
    const phase = elapsed % SEASON_SECONDS;
    const season = seasonAt(elapsed);
    const enabled = !routes || (routes.roadCrew && routes.available[6]);
    uniforms.streetCover.value = !enabled ? 0 : season === 'autumn'
      ? -Math.min(1, phase / 9, (SEASON_SECONDS - phase) / 4) : snowCover(elapsed);
    uniforms.streetClock.value = season === 'spring' ? SEASON_SECONDS : phase;
    if (enabled) trails.update(routes?.tracks ?? empty);
  }
  return { step, shader, decks, resize: trails.resize, project: trails.project };
}
