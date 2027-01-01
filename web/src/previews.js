import * as T from 'three';
import { previewModel } from './models.js';
import { batch } from './land.js';

// Cache one geometry per toy. A selected model may appear twice at once.
export function makePreviews() {
  const cache = new Map();
  const material = new T.MeshLambertMaterial({ vertexColors: true, transparent: true });
  function model(variant, height, season) {
    const [type, index] = variant;
    const key = type === 'winter' ? season + '/' + index : variant;
    if (!cache.has(key)) {
      const { geometry } = batch(previewModel(type, index, season));
      geometry.rotateY(type === 'car' || type === 'airfield' ? -0.91 : -0.41);
      geometry.rotateX(0.38);
      geometry.center();
      cache.set(key, geometry);
    }
    const geometry = cache.get(key);
    const size = geometry.boundingBox.getSize(new T.Vector3());
    const mesh = new T.Mesh(geometry, material);
    mesh.scale.setScalar((0.86 * height) / Math.max(size.y, size.x / 1.2));
    // Shallow relief keeps the silhouette inside its button at oblique angles.
    mesh.scale.z *= 0.4;
    mesh.position.z = 0.029 + (size.z * mesh.scale.x) / 2;
    mesh.renderOrder = 94;
    return mesh;
  }
  return {
    model,
    dispose() {
      for (const geometry of cache.values()) geometry.dispose();
      material.dispose();
    },
  };
}
