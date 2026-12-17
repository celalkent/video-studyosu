// Horizontal positions of the cast (share of the screen width) for 1-4 characters. CommonJS so the camera
// planner (engine/camera.js) and node tests share it; remotion/layout.js re-exports it for the components.
function castPositions(n, spread) {
  if (n <= 1) return [0.5];
  if (n === 2) return [0.5 - spread / 3, 0.5 + spread / 3];
  if (n === 3) return [0.5 - spread / 2, 0.5, 0.5 + spread / 2];
  const w = Math.min(0.8, spread * 1.25);
  return [0, 1, 2, 3].map((i) => 0.5 - w / 2 + (w * i) / 3);
}

module.exports = { castPositions };
