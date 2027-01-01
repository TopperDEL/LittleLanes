import * as T from 'three';

const sides = 20;
const ivory = 0xfff7df, gold = 0xffc936, ink = 0x203654, blue = 0x28bbca;

// Loft elliptical sections along the joints, carrying the cross section
// through the bends so the glove stays smooth on the backs of the fingers.
// All measurements below are millimetres relative to the pinch point.
function glove(closed) {
  const vertices = [], colors = [], indices = [];
  function loft(color, sections) {
    const paint = new T.Color(color);
    const centres = sections.map(([x, y, z]) => new T.Vector3(x, y, z));
    let axis = new T.Vector3(0, 0, 1);
    sections.forEach(([, , , width, depth = width], i) => {
      const centre = centres[i];
      const tangent = new T.Vector3().subVectors(centres[i + 1] ?? centre, centres[i - 1] ?? centre).normalize();
      axis = axis.projectOnPlane(tangent).normalize();
      const across = new T.Vector3().crossVectors(axis, tangent);
      const base = vertices.length / 3;
      for (let j = 0; j < sides; j++) {
        const a = 2 * Math.PI * j / sides;
        const p = centre.clone().addScaledVector(across, width * Math.cos(a)).addScaledVector(axis, depth * Math.sin(a));
        vertices.push(p.x * .001, p.y * .001, p.z * .001);
        colors.push(paint.r, paint.g, paint.b);
        if (!i) continue;
        const u = base + j, v = base + (j + 1) % sides;
        indices.push(u - sides, v - sides, u, v - sides, v, u);
      }
    });
  }

  function finger(joints, radius, base = 0) {
    const curve = new T.CatmullRomCurve3(joints.map(p => new T.Vector3(...p)));
    const sections = curve.getPoints(12).map((p, i) => [...p, radius * (1.1 - i * .013) + base * Math.max(0, 1 - i / 8)]);
    const tip = curve.getPoint(1), end = curve.getTangent(1), r = sections.at(-1)[3];
    for (let i = 1; i <= 5; i++) {
      const a = i * Math.PI / 10;
      sections.push([...tip.clone().addScaledVector(end, r * Math.sin(a)), r * Math.cos(a)]);
    }
    loft(ivory, sections);
  }

  // Palm, folded middle, ring and little fingers.
  loft(ivory, [
    [48, -9, 8, 0], [50, -12, 8, 17, 10], [55, -18, 8, 26, 15],
    [62, -28, 8, 30, 18], [68, -38, 8, 32, 20], [74, -48, 9, 32, 20], [80, -58, 10, 30, 19],
    [91, -73, 11, 26, 17], [97, -83, 11, 23, 16],
  ]);
  finger([[59, -31, 10], [53, -8, 12], [48, 7, 5], [48, 6, -12], [52, -12, -16]], 10.4);
  finger([[72, -33, 11], [71, -9, 12], [68, 3, 5], [67, 1, -11], [67, -13, -16]], 9.8);
  finger([[86, -38, 9], [86, -18, 10], [85, -7, 4], [84, -8, -9], [80, -19, -12]], 8.7);

  // The thumb opposes the index finger. The pads meet at the origin.
  finger(closed
    ? [[55, -35, 10], [39, -7, 11], [27, 7, 8], [14, 11, 4], [1, 8.2, 0]]
    : [[55, -35, 10], [36, -12, 10], [20, 3, 7], [8, 12, 3], [-5, 15, 0]], 9.4, 3);
  finger(closed
    ? [[80, -58, 8], [56, -52, 7], [30, -40, 2], [11, -26, 1], [0, -9.7, 0]]
    : [[80, -58, 8], [56, -56, 8], [35, -59, 4], [13, -57, 2], [-3, -48, 0]], 11.1, 7);

  // Rolled cuff with a bright trim to separate the demonstration from
  // the player's real hand, even in a dimly lit room.
  function band(color, profile) {
    loft(color, profile.map(([d, r]) => [91 + .56 * d, -73 - .83 * d, 11, r, r * .78]));
  }
  band(ink, [[-7, 0], [-7, 29], [-5, 33], [-1, 34], [18, 34], [22, 32], [23, 28], [23, 0]]);
  band(blue, [[-3, 33], [-2, 34.8], [13, 34.8], [14, 33]]);
  band(gold, [[-6, 30], [-5, 34], [-3, 35.6], [0, 35.6], [2, 34.6], [3, 32]]);

  const mesh = new T.BufferGeometry();
  mesh.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  mesh.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  mesh.setIndex(indices);
  mesh.computeVertexNormals();
  return mesh;
}

// One draw, no per-frame mesh uploads. Shade in eye space so the hand reads
// against the room and the menu even without an XR light estimate.
export function tutorialHand() {
  const group = new T.Group();
  group.name = 'tutorial-hand';
  const geometry = glove(false), closed = glove(true);
  for (const key of ['position', 'normal']) geometry.morphAttributes[key] = [closed.attributes[key]];
  const material = new T.ShaderMaterial({
    transparent: true, toneMapped: false, vertexColors: true,
    vertexShader: `
      #include <common>
      #include <morphtarget_pars_vertex>
      varying vec3 tint, n;
      void main() {
        #include <beginnormal_vertex>
        #include <morphnormal_vertex>
        #include <begin_vertex>
        #include <morphtarget_vertex>
        n = normalMatrix * objectNormal;
        tint = color;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(transformed, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 tint, n;
      void main() {
        vec3 normalView = normalize(n);
        float light = max(0.0, dot(normalView, vec3(-.32, .48, .81)));
        vec3 shade = mix(vec3(.49, .425, .415), vec3(1.16), light);
        float rim = smoothstep(.15, .66, normalView.z);
        vec3 ink = vec3(.022, .052, .09);
        gl_FragColor = vec4(mix(ink, tint * shade, .13 + .87 * rim), 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  const hand = new T.Mesh(geometry, material);
  hand.renderOrder = group.renderOrder = 97;
  group.add(hand);
  function pose(pinch = 0, side = 'right') {
    hand.scale.x = side === 'left' ? -1 : 1;
    hand.morphTargetInfluences[0] = T.MathUtils.clamp(pinch, 0, 1);
  }
  function dispose() {
    group.removeFromParent();
    geometry.dispose();
    material.dispose();
  }
  return { group, pose, dispose };
}
