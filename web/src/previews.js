import * as T from 'three';
import { makeModel } from './models.js';
import { batch } from './land.js';
import { variants } from './ui.js';

// Photograph the actual toys in one pass on the still-hidden game canvas.
// Do this before XR and depth setup, once per page, never per hand movement.
export function makePreviews(renderer) {
  const width = 216,
    height = 180,
    columns = 5;
  const atlas = document.createElement('canvas');
  const toys = Object.values(variants).flat();
  atlas.width = columns * width;
  atlas.height = Math.ceil(toys.length / columns) * height;
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(0, atlas.width, atlas.height, 0, 1, 1000);
  camera.position.z = 500;
  const sun = new T.DirectionalLight(0xffefd7, 2.4);
  sun.position.set(-5, 9, 6);
  scene.add(sun, new T.HemisphereLight(0xfffaff, 0xd1d3da, 1.96));

  const cells = new Map();
  toys.forEach((variant, i) => {
    const [type, index] = variant;
    const mesh = batch(makeModel(type, index));
    const geometry = mesh.geometry;
    geometry.rotateY(type === 'car' ? -0.91 : -0.41);
    geometry.rotateX(0.38);
    geometry.center();
    const size = geometry.boundingBox.getSize(new T.Vector3());
    mesh.scale.setScalar(0.96 * Math.min(width / size.x, height / size.y));
    const x = (i % columns) * width,
      y = Math.floor(i / columns) * height;
    mesh.position.set(x + width / 2, atlas.height - y - height / 2, 0);
    scene.add(mesh);
    cells.set(variant, [x, y]);
  });

  const previous = renderer.getSize(new T.Vector2());
  renderer.setSize(atlas.width, atlas.height, false);
  renderer.render(scene, camera);
  atlas.getContext('2d').drawImage(renderer.domElement, 0, 0, atlas.width, atlas.height);
  renderer.setSize(previous.x, previous.y, false);
  // Only the batched copies belong to this pass. The game shares the paint.
  for (const mesh of scene.children) mesh.geometry?.dispose();

  return (ctx, variant, x, y, h) => {
    const [sx, sy] = cells.get(variant);
    const w = (h * width) / height;
    ctx.drawImage(atlas, sx, sy, width, height, x - w / 2, y - h / 2, w, h);
  };
}
