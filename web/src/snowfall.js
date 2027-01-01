import * as T from 'three';
import { isWinter, SEASON_SECONDS, snowCover } from './seasons.js';

// The terrain and the static toy batch both have town-space vertices.
// Blend snow onto upward-facing surfaces without rebaking those meshes.
export function snowfall(world) {
  const cover = { value: 0 };
  const surface = new T.MeshLambertMaterial({ vertexColors: true });
  surface.onBeforeCompile = function snowOnTop(shader) {
    shader.uniforms.snowCover = cover;
    shader.vertexShader = 'uniform float snowCover;\n' + shader.vertexShader.replace(
      '#include <color_vertex>',
      `#include <color_vertex>
      // High ledges gather snow first and thaw last. Leave vertical walls bare.
      float altitude = smoothstep(1.5, 3.0, position.y);
      float settled = min(1.0, snowCover * (1.0 + 0.55 * altitude));
      float dusting = smoothstep(0.35, 0.72, normal.y + 0.31 * altitude) * smoothstep(0.02, 0.46, position.y);
      vColor.rgb = mix(vColor.rgb, vec3(0.81, 0.92, 1.0), settled * dusting * 0.96);`,
    );
  };

  // A low-discrepancy sequence keeps small towns evenly covered, too.
  // Stable phases keep snow moving smoothly through edits and pauses.
  const limit = 1024;
  const flakes = new T.InstancedMesh(new T.IcosahedronGeometry(0.5, 0),
    new T.MeshBasicMaterial({ color: 0xf6fdff }), limit);
  flakes.name = 'snowfall';
  flakes.visible = flakes.frustumCulled = false;
  flakes.instanceMatrix.setUsage(T.DynamicDrawUsage);
  flakes.count = 0;
  world.add(flakes);
  const matrix = new T.Matrix4();
  let width, depth, height;

  function sync(bounds, hills) {
    flakes.position.copy(bounds.position);
    width = bounds.scale.x;
    depth = bounds.scale.z;
    height = 6 + (hills ?? []).reduce((high, h) => Math.max(high, h.h), 0);
    flakes.count = bounds.visible ? Math.min(limit, Math.ceil(width * depth * 0.68)) : 0;
  }

  function step(elapsed) {
    cover.value = snowCover(elapsed);
    flakes.visible = flakes.count > 0 && isWinter(elapsed);
    if (!flakes.visible) return;
    const time = elapsed % SEASON_SECONDS;
    const strength = Math.min(1, (time + 0.4) / 2, (SEASON_SECONDS - time) / 2);
    for (let i = 0; i < flakes.count; i++) {
      const phase = (i * 0.618034 + time * (0.95 + (i % 7) * 0.11) / height) % 1;
      const wind = time * 1.3 + i * 2.4;
      const x = ((i * 0.754877666 + 0.5) % 1 - 0.5) * width + Math.sin(wind) * 0.19 + phase * 0.67;
      const z = ((i * 0.569840296 + 0.5) % 1 - 0.5) * depth + Math.cos(wind * 0.73) * 0.23;
      const size = (0.075 + (i % 5) * 0.018) * strength * Math.min(1, phase * 9, (1 - phase) * 13);
      matrix.makeScale(size, size, size).setPosition(x, (1 - phase) * height, z);
      flakes.setMatrixAt(i, matrix);
    }
    flakes.instanceMatrix.clearUpdateRanges();
    flakes.instanceMatrix.addUpdateRange(0, flakes.count * 16);
    flakes.instanceMatrix.needsUpdate = true;
  }
  return { sync, step, surface, materials: [surface, flakes.material] };
}
