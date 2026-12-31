import { site } from './site.js';
import { setupTour } from './tour.js';
import { setupShowroom } from './showroom.js';
export const $ = (id) => document.getElementById(id);
export function welcome() {
  if (site.preview) {
    document.title = 'Testversion · ' + document.title;
    document.querySelector('h1').textContent = 'Testversion mit eigenen Spielständen';
  }
  setupShowroom();
  setupTour();
  $('help').onclick = () => $('guide').showModal();
  $('close').onclick = () => $('guide').close();
  $('copy').onclick = async () => {
    const { url } = site;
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
