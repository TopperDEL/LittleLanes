import { setupTour } from './tour.js';
import { setupShowroom } from './showroom.js';
export const $ = (id) => document.getElementById(id);
export function welcome() {
  setupShowroom();
  setupTour();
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
