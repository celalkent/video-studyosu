// Pinhole projection shared by every depth layer, the perspective ground and the 3D props.
//
// World: the camera looks straight ahead. Every layer lives at a depth d (in the same units as ZC, the depth of
// the characters). Layers are authored as they appear with the camera at rest (z = 0); at rest a layer at depth d
// shows its content at its own size. When the camera moves by (x, y, z):
//     scale(d)  = d / (d - z)            nearer layers grow faster on a push-in (dolly parallax)
//     offset(d) = -(x, y) * ZC / (d - z)  nearer layers slide further on a pan (parallax)
// both around the principal point (cx, hy): the screen centre at eye height (the horizon).
// x and y are in pixels at the character plane. Everything here is pure math, so frames are reproducible.

const ZC = 2.4; // depth of the character plane
const MIN_DZ = 0.08;

// Stage geometry for a layout (remotion/layout.js): horizon at about adult eye height.
function stageGeometry(layout) {
  const { width: W, height: H, floor, castH } = layout;
  return { W, H, cx: W / 2, hy: floor - castH * 0.75, floor, zc: ZC, u: layout.u };
}

// Spreads (separation > 1) or compresses (< 1) depths around the character plane.
function remapDepth(d, separation = 1) {
  if (!Number.isFinite(d)) return d;
  return ZC * Math.pow(d / ZC, separation);
}

function layerTransform(d, cam) {
  const dz = Math.max(MIN_DZ, d - cam.z);
  return { s: d / dz, tx: (-cam.x * ZC) / dz, ty: (-cam.y * ZC) / dz };
}

// Rest-pose (authoring) helpers for a layer at depth d
const groundY = (d, g) => g.hy + ((g.floor - g.hy) * ZC) / d; // where the ground at depth d meets the screen
const depthScale = (d) => ZC / d; // size of a character-plane pixel at depth d
// World X (character-plane pixels) → rest screen x at depth d
const worldX = (X, d, g) => g.cx + ((X - g.cx) * ZC) / d;

// Screen position of a point on the ground (world X, depth z) under the camera.
function groundPoint(X, z, cam, g) {
  const k = ZC / Math.max(MIN_DZ, z - cam.z);
  return [g.cx + (X - g.cx - cam.x) * k, g.hy + (g.floor - g.hy - cam.y) * k];
}
// Screen y of the ground at depth z under the camera
function groundLine(z, cam, g) {
  return g.hy + ((g.floor - g.hy - cam.y) * ZC) / Math.max(MIN_DZ, z - cam.z);
}

// A point authored at rest in a layer of depth dFrom, re-expressed in the rest coordinates of a layer of depth
// dTo, so that drawn in that layer it lands where it belongs under the current camera. Used by 3D props: the
// back face of a box at depth d + dz is drawn inside the box's own layer at depth d.
function relayer(x, y, dFrom, dTo, cam, g) {
  const a = layerTransform(dFrom, cam);
  const b = layerTransform(dTo, cam);
  const sx = g.cx + (x - g.cx) * a.s + a.tx;
  const sy = g.hy + (y - g.hy) * a.s + a.ty;
  return [g.cx + (sx - g.cx - b.tx) / b.s, g.hy + (sy - g.hy - b.ty) / b.s];
}

// Rest position at depth d + dz of a point authored at depth d (scales toward the principal point).
function restAtDepth(x, y, d, dz, g) {
  const k = d / (d + dz);
  return [g.cx + (x - g.cx) * k, g.hy + (y - g.hy) * k];
}

// Depth-of-field blur (px) of a layer: 0 at the focus depth, growing with the difference of inverse depths.
function dofBlur(d, focus, preset, boost = 1) {
  if (!preset) return 0;
  const diff = ZC / d - ZC / focus;
  const b = diff > 0 ? diff * preset.fgBlur : -diff * preset.bgBlur * boost;
  return Math.min(8, Math.max(0, b));
}

module.exports = { ZC, stageGeometry, remapDepth, layerTransform, groundY, depthScale, worldX, groundPoint, groundLine, relayer, restAtDepth, dofBlur };
