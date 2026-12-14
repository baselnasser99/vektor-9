// Look west along the boulevard at the Relay. Bounds use the haze box in metres:
// [centre X, centre Z, half width, half depth]. Fall back to the map when no blocks are open.
export function openingCamera(bounds, mapHalf, width, height) {
  const extent = bounds ? Math.max(bounds[2], bounds[3]) : mapHalf;
  // Keep the 262 m tower in frame in a young city and leave more room for roofs in portrait.
  const distance = Math.max(465, extent * 1.36) * (width < height ? 1.15 : 1);
  return { camera: [distance, 145 + distance * 0.1, 0], target: [0, 118, 0] };
}
