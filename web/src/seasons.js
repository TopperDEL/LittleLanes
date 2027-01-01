// Use the service clock, which survives street edits, pauses with the game
// and is independent for each tour. Keep the original first winter at 45 s.
export const SEASON_SECONDS = 45;
// Show the winter tour with snow already settled, even during placement.
export const WINTER_TOUR_START = SEASON_SECONDS * 1.2;
const seasons = ['autumn', 'winter', 'spring', 'summer'];
export const seasonNames = { autumn: 'Herbst', winter: 'Winter', spring: 'Frühling', summer: 'Sommer' };
export const seasonAt = elapsed => seasons[Math.floor(elapsed / SEASON_SECONDS) % seasons.length];
export const seasonProgress = elapsed => elapsed % SEASON_SECONDS / SEASON_SECONDS;
export const isWinter = elapsed => seasonAt(elapsed) === 'winter';

// Snow settles over the first part of winter and thaws as spring starts.
export function snowCover(elapsed) {
  const phase = seasonProgress(elapsed);
  switch (seasonAt(elapsed)) {
    case 'winter': return Math.min(1, phase * 5);
    case 'spring': return Math.max(0, 1 - phase * 6);
    default: return 0;
  }
}
