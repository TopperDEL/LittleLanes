import * as T from 'three';

// One jittered leaf per quarter-unit square. Wrap each silhouette at the
// tile edges so the same four-unit print works across the entire town.
export function leafPrint() {
  const size = 256, data = new Uint8Array(size * size * 4);
  const colors = [[255, 197, 50], [246, 93, 34], [225, 65, 36], [255, 146, 32], [255, 218, 91]];
  let seed = 43;
  const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  // Warm transparent pixels avoid dark outlines in the smaller mip levels.
  const background = [233, 137, 40, 0];
  for (let i = 0; i < data.length; i += 4) data.set(background, i);
  for (let z = 0; z < size; z += 16) for (let x = 0; x < size; x += 16) {
    const cx = x + 1 + 14 * random(), cz = z + 1 + 14 * random();
    const angle = random() * 2 * Math.PI, r = 4.5 + 2.5 * random();
    const cos = Math.cos(angle) / r, sin = Math.sin(angle) / r;
    const color = colors[Math.floor(random() * colors.length)], lobed = random() < 0.5;
    const reach = 1.35 * r;
    for (let j = Math.ceil(cz - reach); j <= cz + reach; j++) for (let i = Math.ceil(cx - reach); i <= cx + reach; i++) {
      const u = (i - cx) * cos + (j - cz) * sin, v = (j - cz) * cos - (i - cx) * sin;
      const width = (1 - u * u) * (lobed ? 0.65 + 0.13 * Math.cos(10 * u) : 0.56);
      const vein = Math.abs(v) < 0.075 && u > -1.35 && u < 0.66;
      if (!vein && Math.abs(v) > width) continue;
      const offset = 4 * (((j + size) % size) * size + (i + size) % size);
      const shade = vein ? 0.63 : v < 0 ? 0.87 : 1;
      for (let k = 0; k < 3; k++) data[offset + k] = color[k] * shade;
      data[offset + 3] = 255;
    }
  }
  const map = new T.DataTexture(data, size, size);
  map.colorSpace = T.SRGBColorSpace;
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}
