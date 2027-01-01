// Previews on the production origin must never overwrite a player's autosave
// or offer their live cities for replacement. Keep the headset link in sync.
export function siteFor(location) {
  const preview = location?.pathname.match(/^\/test\/(pr-\d+)\//)?.[1];
  const packTest = !!preview || ['localhost', '127.0.0.1', '[::1]'].includes(location?.hostname);
  const storage = preview ? 'littlelanes-' + preview : 'littlelanes';
  const url = preview || location?.hostname === 'topperdel.github.io'
    ? new URL('.', location.href).href : 'https://little-lanes.com/';
  return { preview, packTest, url, autosave: storage + '-xr-v1', cities: storage + '-city-v1:' };
}

export const site = siteFor(globalThis.location);
