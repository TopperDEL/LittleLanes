import { categories } from './packs.js';
import { groups } from './pack-filter.js';
import { packGuide } from './pack-guide.js';
import { site } from './site.js';
import { setupTour } from './tour.js';
import { setupShowroom } from './showroom.js';
export const $ = (id) => document.getElementById(id);
export function welcome() {
  if (site.preview) {
    document.title = 'Testversion · ' + document.title;
    document.querySelector('h1').textContent = 'Testversion mit eigenen Spielständen';
  }
  if (site.packTest) setupPackGuide();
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

// A read-only companion to the XR sign. Use the same texts on phones and desktops.
function setupPackGuide() {
  const button = $('show-packs'), dialog = $('pack-info');
  function append(parent, tag, text) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    parent.append(node);
    return node;
  }
  for (const [tool, ids] of Object.entries(groups)) {
    append(dialog, 'h3', categories[tool]);
    for (const id of ids) {
      const { title, content, how } = packGuide[id];
      const details = append(dialog, 'details');
      append(details, 'summary', title);
      append(details, 'p', content);
      append(details, 'b', 'So geht’s');
      append(details, 'p', how);
    }
  }
  button.hidden = false;
  button.onclick = () => dialog.showModal();
  dialog.querySelector('button').onclick = () => dialog.close();
  if (location.hash === '#packs') dialog.showModal();
}
