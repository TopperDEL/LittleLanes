import * as T from 'three';
import { batch } from './land.js';
import { previewModel } from './models.js';
import { categories, packs, wayToys } from './packs.js';

// Draw only when the toy, angle or size changes. The XR scene and its
// renderer stay independent of this short-lived desktop/mobile preview.
function turntable(canvas, renderer) {
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 30);
  const sun = new T.DirectionalLight(0xfff1de, 2.16);
  sun.position.set(-3, 6, 4);
  sun.castShadow = true;
  sun.shadow.normalBias = 0.008;
  sun.shadow.bias = -0.0003;
  Object.assign(sun.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2 });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const disk = new T.CylinderGeometry(1, 1, 0.065, 64);
  const top = new T.Mesh(disk, new T.MeshLambertMaterial({ color: 0xfff7dc }));
  const rim = new T.Mesh(disk, new T.MeshLambertMaterial({ color: 0xffb12c }));
  top.position.y = -0.033;
  rim.position.y = -0.098;
  top.receiveShadow = true;
  scene.add(top, rim, sun, new T.HemisphereLight(0xfffcff, 0xc3cef1, 1.89));
  const toyPaint = new T.MeshLambertMaterial({ vertexColors: true });
  let toy, height, pitch;
  function draw() {
    if (toy && canvas.clientWidth) renderer.render(scene, camera);
  }
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h || !toy) return;
    renderer.setSize(w, h, false);
    // Include the pedestal across the full rotation, even on narrow screens.
    const half = Math.max(1.09 * h / w, 0.55 * (height + 0.13) * Math.cos(pitch) + 1.1 * Math.sin(pitch));
    camera.right = half * w / h;
    camera.left = -camera.right;
    camera.top = half;
    camera.bottom = -half;
    const y = (height - 0.13) / 2;
    camera.position.set(0, y + 8 * Math.sin(pitch), 8 * Math.cos(pitch));
    camera.lookAt(0, y, 0);
    camera.updateProjectionMatrix();
    draw();
  }
  function show([type, variant, label]) {
    if (toy) {
      scene.remove(toy);
      toy.geometry.dispose();
    }
    // Batch owns a fresh geometry. The source models and paint are shared.
    toy = batch(previewModel(type, variant));
    toy.material = toyPaint;
    const geo = toy.geometry;
    geo.center();
    const size = geo.boundingBox.getSize(new T.Vector3());
    geo.translate(0, size.y / 2, 0);
    const scale = 1.78 / Math.max(Math.hypot(size.x, size.z), size.y);
    toy.scale.setScalar(scale);
    height = size.y * scale;
    pitch = type === 'airfield' ? 0.48 : 0.38;
    toy.rotation.y = type === 'car' || type === 'airfield' ? -0.91 : -0.52;
    scene.add(toy);
    canvas.setAttribute('aria-label', label + ' drehen');
    resize();
  }
  function rotate(angle) {
    toy.rotation.y += angle;
    draw();
  }
  let start;
  canvas.onpointerdown = (event) => {
    if (!event.isPrimary) return;
    canvas.setPointerCapture(event.pointerId);
    start = event.clientX;
  };
  canvas.onpointermove = (event) => {
    if (!event.isPrimary || !canvas.hasPointerCapture(event.pointerId)) return;
    rotate((event.clientX - start) * 2 * Math.PI / canvas.clientWidth);
    start = event.clientX;
  };
  canvas.onkeydown = (event) => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      rotate(event.key === 'ArrowLeft' ? -Math.PI / 8 : Math.PI / 8);
    }
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  function dispose() {
    observer.disconnect();
    toy?.geometry.dispose();
    toyPaint.dispose();
    disk.dispose();
    top.material.dispose();
    rim.material.dispose();
    sun.shadow.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }
  return { show, rotate, dispose };
}

export function setupShowroom() {
  const dialog = document.getElementById('showroom');
  const groups = Object.entries(packs).map(([tool, tabs]) => [categories[tool], tabs]);
  groups.push(['Wege', [{ title: 'Gleis und Gewässer', toys: Object.values(wayToys) }]]);
  // The builder has one runway tool. Here both aircraft can be inspected.
  const tabs = groups.flatMap(([, group]) => group).map(tab => tab.id === 'aviation' ? {
    ...tab, toys: [['airfield', 0, 'Doppeldecker'], ['airfield', 1, 'Jet'], ...tab.toys.slice(1)],
  } : tab);
  let selected = 0, index = 0;
  document.getElementById('show-toys').onclick = () => {
    dialog.innerHTML = `
      <div class="toy-heading">
        <h2>Spielzeugkiste</h2>
        <button aria-label="Schließen" autofocus>×</button>
      </div>
      <label>Pack auswählen<select></select></label>
      <div class="toy-stage">
        <canvas tabindex="0" aria-describedby="toy-tip"></canvas>
        <button aria-label="Nach links drehen">↶</button>
        <button aria-label="Nach rechts drehen">↷</button>
        <p id="toy-tip">Zum Drehen ziehen oder Pfeiltasten nutzen</p>
      </div>
      <div class="toy-list" role="group" aria-label="Spielzeug auswählen"></div>`;
    const select = dialog.querySelector('select');
    let offset = 0;
    for (const [name, group] of groups) {
      const section = document.createElement('optgroup');
      section.label = name;
      for (const tab of group) section.append(new Option(tab.title, offset++));
      select.append(section);
    }
    select.selectedIndex = selected;
    const list = dialog.querySelector('.toy-list');
    const canvas = dialog.querySelector('canvas');
    const [close, left, right] = dialog.querySelectorAll('button');
    close.onclick = () => dialog.close();
    dialog.showModal();
    let renderer, viewer;
    try {
      renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
    } catch {
      dialog.querySelector('.toy-stage').textContent = 'Für die 3D-Ansicht braucht dein Browser WebGL 2.';
    }
    if (renderer) {
      viewer = turntable(canvas, renderer);
      left.onclick = () => viewer.rotate(-Math.PI / 6);
      right.onclick = () => viewer.rotate(Math.PI / 6);
    }
    function choose(i) {
      index = i;
      Array.from(list.children).forEach((button, j) => button.setAttribute('aria-pressed', i === j));
      viewer?.show(tabs[selected].toys[i]);
    }
    function fill() {
      list.replaceChildren();
      tabs[selected].toys.forEach(([, , label], i) => {
        const button = document.createElement('button');
        button.textContent = label;
        button.onclick = () => choose(i);
        list.append(button);
      });
      choose(index);
    }
    select.onchange = () => {
      selected = select.selectedIndex;
      index = 0;
      fill();
    };
    dialog.onclose = () => {
      viewer?.dispose();
      dialog.replaceChildren();
      dialog.onclose = null;
    };
    fill();
  };
}
