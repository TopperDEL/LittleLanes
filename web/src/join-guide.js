import * as T from 'three';

const colors = { road: 0x375681, rail: 0xad4531, river: 0x047da7 };
const same = (a, b) => b && Math.abs(a.x - b.x) < 1e-5 && Math.abs(a.z - b.z) < 1e-5;

// One camera-facing quad per endpoint, with a round, antialiased badge.
// Offset in eye space so even a grazing view of the floor shows a legible
// plus. Keep its centre fixed on the attachment point in both eyes.
const vertexShader = `
  attribute vec4 marker;
  varying vec2 p;
  varying float state;
  void main() {
    state = marker.w;
    p = position.xy;
    float radius = state == 0.0 ? 0.6 : state == 1.0 ? 0.92 : 0.72;
    vec4 center = modelViewMatrix * vec4(marker.xyz, 1.0);
    center.xy += p * radius * length(modelViewMatrix[0].xyz);
    gl_Position = projectionMatrix * center;
  }
`;

const fragmentShader = `
  uniform vec3 ink, paper, gold, green, accent;
  varying vec2 p;
  varying float state;
  float stroke(vec2 a, vec2 b) {
    vec2 v = b - a;
    return length(p - a - v * clamp(dot(p - a, v) / dot(v, v), 0.0, 1.0));
  }
  void main() {
    float r = length(p);
    float aa = max(0.001, 0.55 * fwidth(r));
    bool hover = state > 0.5 && state < 1.5;
    bool chosen = state > 1.5;
    vec3 fill = hover ? gold : chosen ? green : accent;
    vec3 face = mix(fill, paper, smoothstep(0.74 - aa, 0.74 + aa, r));
    face = mix(face, ink, smoothstep(0.89 - aa, 0.89 + aa, r));
    float glyph = chosen
      ? min(stroke(vec2(-0.41, -0.01), vec2(-0.12, -0.28)), stroke(vec2(-0.12, -0.28), vec2(0.42, 0.28)))
      : min(stroke(vec2(-0.43, 0.0), vec2(0.43, 0.0)), stroke(vec2(0.0, -0.43), vec2(0.0, 0.43)));
    vec3 color = mix(hover ? ink : paper, face, smoothstep(0.135 - aa, 0.135 + aa, glyph));
    gl_FragColor = vec4(color, 1.0 - smoothstep(1.0 - aa, 1.0 + aa, r));
    #include <colorspace_fragment>
  }
`;

export function joinGuide(world) {
  const material = new T.ShaderMaterial({
    vertexShader, fragmentShader, transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
    uniforms: {
      ink: { value: new T.Color(0x203654) }, paper: { value: new T.Color(0xfff9ec) },
      gold: { value: new T.Color(0xffcf38) }, green: { value: new T.Color(0x008661) },
      accent: { value: new T.Color() },
    },
  });
  // Even 500 isolated road segments fit in this single draw, plus two
  // markers for a starting point and a snap in the middle of a street.
  const markers = new T.InstancedBufferAttribute(new Float32Array(1002 * 4), 4).setUsage(T.DynamicDrawUsage);
  const geometry = new T.InstancedBufferGeometry();
  geometry.setAttribute('marker', markers);
  geometry.setAttribute('position', new T.Float32BufferAttribute([
    -1.1, -1.1, 0, 1.1, -1.1, 0, 1.1, 1.1, 0, -1.1, 1.1, 0,
  ], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const mesh = new T.Mesh(geometry, material);
  mesh.name = 'join-guide';
  mesh.renderOrder = 20;
  mesh.visible = mesh.frustumCulled = false;
  world.add(mesh);

  function hide() {
    geometry.instanceCount = 0;
    mesh.visible = false;
  }
  function show(kind, ends, active, start) {
    material.uniforms.accent.value.setHex(colors[kind]);
    let n = 0;
    for (const p of ends) {
      if (!same(p, active) && !same(p, start)) markers.setXYZW(n++, p.x, 0.1, p.z, 0);
    }
    // Draw the highlighted targets last so they stay readable in a cluster.
    if (start) markers.setXYZW(n++, start.x, 0.1, start.z, 2);
    if (active && !same(active, start)) markers.setXYZW(n++, active.x, 0.1, active.z, 1);
    if (!n) return hide();
    markers.clearUpdateRanges();
    markers.addUpdateRange(0, n * 4);
    markers.needsUpdate = true;
    geometry.instanceCount = n;
    mesh.visible = true;
  }
  return { show, hide };
}
