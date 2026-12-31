export const $ = (id) => document.getElementById(id);
export const variants = {
  car: [
    ['car', 0, 'Flitzer'],
    ['car', 1, 'Sportler'],
    ['car', 2, 'Bus'],
    ['car', 3, 'Polizei'],
    ['car', 4, 'Mini'],
  ],
  house: [
    ['house', 0, 'Rot'],
    ['house', 1, 'Blau'],
    ['house', 2, 'Gelb'],
    ['house', 3, 'Grün'],
    ['shop', 0, 'Eisdiele'],
    ['barn', 0, 'Hof'],
    ['windmill', 0, 'Mühle'],
  ],
  tree: [
    ['tree', 0, 'Eiche'],
    ['tree', 1, 'Tanne'],
    ['tree', 2, 'Linde'],
    ['tree', 3, 'Herbst'],
    ['tree', 4, 'Fichte'],
  ],
};

export function welcome() {
  $('help').onclick = () => $('guide').showModal();
  $('close').onclick = () => $('guide').close();
  $('copy').onclick = async () => {
    const url = location.hostname === 'topperdel.github.io'
      ? new URL('.', location.href).href
      : 'https://little-lanes.com/';
    try {
      await navigator.clipboard.writeText(url);
      $('status').textContent = 'Link kopiert. Öffne ihn im Browser deines XR-Geräts.';
    } catch {
      $('status').textContent = url;
    }
  };
}
export function unsupported() {
  $('xr').hidden = true;
  $('copy').hidden = false;
  $('status').textContent = 'Öffne den Link auf einem XR-Gerät mit Passthrough in einem Browser mit WebXR-Unterstützung.';
}
