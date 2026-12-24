// Işın izlemeli 3B sahne: 1-4 gerçek model (glTF) gerçek bir ortam ışığında (HDRI) bir yüzeyde durur (layout.js), kamera plana göre gezer.
// Sayfada çalışır (src/realThree.js paketler ve chrome-headless-shell içinde açar): window.kur(ayar) → window.kare(0..1) → PNG (base64)
import * as THREE from 'three/webgpu';
import { WebGPUPathTracer, OIDNDenoiser } from 'three-gpu-pathtracer/webgpu';
import { PhysicalCamera } from 'three-gpu-pathtracer';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { initUNetFromURL } from 'oidn-webgpu';
import { place } from './layout.js';

const { PI } = Math, ease = (x) => x * x * (3 - 2 * x), mix = (a, b, k) => a + (b - a) * k;
let R, PT, scene, cam, ana, hedef, first = true;
const tex = async (u, srgb, rep) => { const t = await new THREE.TextureLoader().loadAsync(u); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
const hdr = async (u) => { const t = await new HDRLoader().loadAsync(u); t.mapping = THREE.EquirectangularReflectionMapping; return t; };

// Khronos'un araç modelinde lastik, plaka ve direksiyondaki logolar kaldırılır
function plainCar(root) {
  const seen = new Set(); root.traverse((m) => { const a = m.isMesh && m.material; if (!a || seen.has(a)) return; seen.add(a); if (a.name === 'Tireside') { a.map = null; a.normalMap = null; a.color.set(0x141414); a.roughness = 0.62; } if (a.name === 'License') { a.map = null; a.color.set(0x060606); } if (a.name === 'Hardware') { a.emissiveMap = null; a.emissive.set(0); } });
}
const loader = (o) => new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath(o.draco)).setMeshoptDecoder(MeshoptDecoder);
// Nesnenin en işlenmiş yeri (kadran, düğme, kabartma): köşe noktalarının en sık olduğu bölgenin ortası. Detay planı buraya bakar.
function busy(root, b) {
  const V = [], N = 9, s = b.getSize(new THREE.Vector3()), H = new Map(); root.traverse((m) => { const p = m.isMesh && m.geometry.attributes.position; if (!p) return; const step = Math.max(1, Math.floor(p.count / 6000)); for (let i = 0; i < p.count; i += step) V.push(new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld)); });
  const at = (v) => ['x', 'y', 'z'].map((k) => Math.min(N - 1, Math.max(0, Math.floor(((v[k] - b.min[k]) / (s[k] || 1)) * N)))); for (const v of V) { const [x, y, z] = at(v); for (let dx = -1; dx < 2; dx++) for (let dy = -1; dy < 2; dy++) for (let dz = -1; dz < 2; dz++) { const k = `${x + dx},${y + dy},${z + dz}`; H.set(k, (H.get(k) || 0) + 1); } }
  const [k] = [...H].reduce((a, c) => (c[1] > a[1] ? c : a), ['4,4,4', 0]), q = k.split(',').map(Number), near = V.filter((v) => at(v).every((n, i) => Math.abs(n - q[i]) < 2)), mid = b.getCenter(new THREE.Vector3()); return near.length ? near.reduce((a, v) => a.add(v), new THREE.Vector3()).divideScalar(near.length).lerp(mid, 0.25) : mid;
}
// Modeli yükler, çevirir, tabanını yere ve ortasını merkeze getirir
async function load(L, n) {
  const g = (await L.loadAsync(n.dosya)).scene; if (n.araba) plainCar(g); const off = []; g.traverse((m) => { if (m.isLight || m.isCamera || m.isPoints || m.isLine || m.isSprite) off.push(m); }); off.forEach((m) => m.removeFromParent());
  const don = new THREE.Group(); don.add(g); don.rotation.y = n.aci; don.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(don, true), s = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3()), out = new THREE.Group(); don.position.set(-c.x, -b.min.y, -c.z); out.add(don); return { grup: out, boyut: [s.x, s.y, s.z], odak: busy(don, b).sub(new THREE.Vector3(c.x, b.min.y, c.z)) };
}
window.kur = async (o) => {
  const ad = await navigator.gpu.requestAdapter(), l = ad.limits;
  R = new THREE.WebGPURenderer({ antialias: false, requiredLimits: { maxStorageBufferBindingSize: l.maxStorageBufferBindingSize, maxBufferSize: l.maxBufferSize, maxStorageBuffersPerShaderStage: l.maxStorageBuffersPerShaderStage, maxTextureDimension2D: l.maxTextureDimension2D } });
  R.setPixelRatio(1); R.setSize(o.w, o.h); R.toneMapping = THREE.AgXToneMapping; document.body.appendChild(R.domElement); await R.init();
  scene = new THREE.Scene(); cam = new PhysicalCamera(28, o.w / o.h, 0.01, 200); scene.add(cam);
  scene.environment = await hdr(o.isik); scene.background = await hdr(o.arka); // arka plan küçük boy: gerçek mercekteki gibi yumuşak görünür
  // Yön ortama bağlıdır: aynı ortamdaki bütün sahneler aynı ışığı ve arka planı alır
  scene.environmentRotation.set(0, o.don, 0); scene.backgroundRotation.copy(scene.environmentRotation);
  const L = loader(o), M = await Promise.all(o.nesneler.map((n) => load(L, n))), P = place(M.map((m, k) => ({ boyut: m.boyut, boy: o.nesneler[k].boy, yer: o.nesneler[k].yer })), { dikey: o.h > o.w });
  M.forEach(({ grup }, k) => { const q = P.ogeler[k]; grup.scale.setScalar(q.olcek); grup.position.set(q.x, 0, q.z); scene.add(grup); }); [ana] = P.ogeler; ana.odak = M[0].odak.multiplyScalar(ana.olcek); hedef = P.hedef;
  const z = o.zemin, u = z.tekrar, m = new THREE.MeshPhysicalMaterial({ map: await tex(z.renk, true, u), normalMap: await tex(z.normal, false, u), roughnessMap: await tex(z.puruz, false, u) }), p = new THREE.Mesh(new THREE.CircleGeometry(12, 96), m); p.rotation.x = -PI / 2; scene.add(p);
  PT = new WebGPUPathTracer(R); PT.renderToCanvas = false; PT.dynamicLowRes = false; PT.renderDelay = 0; PT.fadeDuration = 0; PT.adaptiveFrameBudget = false; PT.frameBudget = 2e6; PT.maxBounces = 6; PT.clampIndirect = 5; PT.maxSamples = o.ornek;
  const dn = new OIDNDenoiser({ initUNetFromURL, auxWeightsUrl: o.agirlik }); dn.addEventListener('error', (e) => console.error('gürültü giderici', e.error?.message)); PT.setDenoiser(dn); window.ayar = o;
};
function pose(u) {
  const o = window.ayar, e = mix(u, ease(u), 0.5), tall = cam.aspect < 1, H = { yorunge: [tall ? -0.28 : -0.36, tall ? 0.28 : 0.36, 1.02, 0.97, 0.2, 0.17], yaklas: [-0.1, 0.1, 1.18, 0.86, 0.22, 0.14], yuksel: [0.16, -0.16, 0.98, 1.04, 0.08, 0.4] }[o.hareket];
  const yakin = o.plan === 'yakin', detay = o.plan === 'detay', T = o.plan === 'genis' ? hedef : ana, sig = detay ? 0.5 : yakin ? 0.8 : 1, half = Math.tan((cam.fov * PI) / 360), yatik = Math.max(0, 1 - ana.h / Math.min(ana.w, ana.d) / 0.3); // yatık nesneye yukarıdan bakılır
  const don = Math.max(Math.abs(H[0]), Math.abs(H[1])), en = Math.min(T.w * Math.cos(don) + T.d * Math.sin(don), Math.hypot(T.w, T.d)); // kamera dönerken nesnenin en geniş görünüşü
  const D = Math.max((en * 0.5) / (half * cam.aspect * (tall ? 0.92 : 0.66)), (T.h * 0.5) / (half * (tall ? 0.46 : 0.7))) * sig + ana.d * 0.5, gez = detay ? 0.6 : 1, d = D * mix(H[2], H[3], e), a = mix(H[0], H[1], e) * gez, y = Math.min(1.1, mix(H[4], H[5], e) * (tall ? 0.8 : 1) + yatik * 0.42 + (detay ? 0.2 : 0));
  const orta = T.h * 0.5, bak = detay ? ana.odak : new THREE.Vector3(0, orta, 0); cam.position.set(bak.x + Math.sin(a) * Math.cos(y) * d, Math.max(0.05, bak.y + Math.sin(y) * d), bak.z + Math.cos(a) * Math.cos(y) * d);
  cam.lookAt(bak.x, bak.y + (tall && !detay ? -0.03 * D * half : 0), bak.z); cam.fStop = 1; cam.focusDistance = Math.max(0.1, detay ? d : cam.position.distanceTo(new THREE.Vector3(0, ana.h * 0.5, 0)) - Math.min(ana.w, ana.d) * 0.36);
  cam.bokehSize = d * (detay ? 11 : 9); cam.updateProjectionMatrix(); cam.updateMatrixWorld(true); // bokehSize sahne ölçeğine göre: ana nesne net, önü ve arkası yumuşak
}
async function trace() { while (!PT.complete) { PT.renderSample(); await new Promise((r) => setTimeout(r)); } PT.renderToCanvas = true; PT.renderSample(); PT.renderToCanvas = false; return new Promise((r) => R.domElement.toBlob(r, 'image/png')); }
// Ortadaki bölgenin ortalama parlaklığı: pozlama çekimin başında, ortasında ve sonunda buna göre ölçülür; ortalaması çekim boyunca sabit kalır
async function meter(blob) { const im = await createImageBitmap(blob), c = new OffscreenCanvas(64, 64), x = c.getContext('2d'); x.drawImage(im, im.width * 0.15, im.height * 0.2, im.width * 0.7, im.height * 0.6, 0, 0, 64, 64); const d = x.getImageData(0, 0, 64, 64).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; return s / (64 * 64 * 255); }
window.kare = async (u) => {
  pose(u); if (first) { first = false; await PT.setScene(scene, cam); if (window.ayar.poz) R.toneMappingExposure = window.ayar.poz; const n = PT.maxSamples; PT.maxSamples = 8; if (!window.ayar.poz) { let k = 0; const at = [0, 0.5, 1]; for (const x of at) { pose(x); PT.updateCamera(); for (let i = 0; i < (x ? 2 : 3); i++) { const l = await meter(await trace()); R.toneMappingExposure = Math.min(12, Math.max(0.05, R.toneMappingExposure * (window.ayar.hedef / Math.max(0.01, l)) ** 1.5)); PT.reset(); } k += Math.log(R.toneMappingExposure) / at.length; } R.toneMappingExposure = Math.exp(k); pose(u); PT.updateCamera(); } PT.maxSamples = n; PT.reset(); } else PT.updateCamera();
  const a = new Uint8Array(await (await trace()).arrayBuffer()); let s = ''; for (let i = 0; i < a.length; i += 32768) s += String.fromCharCode.apply(null, a.subarray(i, i + 32768)); return btoa(s);
};
window.poz = () => R.toneMappingExposure;
window.hazir = true;
