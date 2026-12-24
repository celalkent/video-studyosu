// Işın izlemeli tek nesne çekimi: gerçek bir modeli (glTF) gerçek bir ortam ışığında (HDRI) bir yüzeye koyar, kamera çevresinde gezer.
// Sayfada çalışır (src/realThree.js paketler ve chrome-headless-shell içinde açar): window.kur(ayar) → window.kare(0..1) → PNG (base64)
import * as THREE from 'three/webgpu';
import { WebGPUPathTracer, OIDNDenoiser } from 'three-gpu-pathtracer/webgpu';
import { PhysicalCamera } from 'three-gpu-pathtracer';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { initUNetFromURL } from 'oidn-webgpu';

const { PI } = Math, ease = (x) => x * x * (3 - 2 * x), mix = (a, b, k) => a + (b - a) * k;
let R, PT, scene, cam, O, boy, first = true;
const tex = async (u, srgb, rep) => { const t = await new THREE.TextureLoader().loadAsync(u); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
const hdr = async (u) => { const t = await new HDRLoader().loadAsync(u); t.mapping = THREE.EquirectangularReflectionMapping; return t; };

// Khronos'un araç modelinde lastik, plaka ve direksiyondaki logolar kaldırılır
function plainCar(root) {
  const seen = new Set(); root.traverse((m) => { const a = m.isMesh && m.material; if (!a || seen.has(a)) return; seen.add(a); if (a.name === 'Tireside') { a.map = null; a.normalMap = null; a.color.set(0x141414); a.roughness = 0.62; } if (a.name === 'License') { a.map = null; a.color.set(0x060606); } if (a.name === 'Hardware') { a.emissiveMap = null; a.emissive.set(0); } });
}
window.kur = async (o) => {
  const ad = await navigator.gpu.requestAdapter(), l = ad.limits;
  R = new THREE.WebGPURenderer({ antialias: false, requiredLimits: { maxStorageBufferBindingSize: l.maxStorageBufferBindingSize, maxBufferSize: l.maxBufferSize, maxStorageBuffersPerShaderStage: l.maxStorageBuffersPerShaderStage, maxTextureDimension2D: l.maxTextureDimension2D } });
  R.setPixelRatio(1); R.setSize(o.w, o.h); R.toneMapping = THREE.AgXToneMapping; document.body.appendChild(R.domElement); await R.init();
  scene = new THREE.Scene(); cam = new PhysicalCamera(28, o.w / o.h, 0.01, 200); scene.add(cam);
  scene.environment = await hdr(o.isik); scene.background = await hdr(o.arka); // arka plan küçük boy: gerçek mercekteki gibi yumuşak görünür
  scene.environmentRotation.set(0, o.don || 0, 0); scene.backgroundRotation.copy(scene.environmentRotation);
  const g = (await new GLTFLoader().loadAsync(o.model)).scene; if (o.araba) plainCar(g);
  g.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(g, true), s = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3()), k = 1 / Math.max(s.x, s.y, s.z); O = new THREE.Group(); O.add(g); g.position.sub(new THREE.Vector3(c.x, b.min.y, c.z)); O.scale.setScalar(k); scene.add(O); boy = s.multiplyScalar(k);
  const z = o.zemin, u = z.tekrar, m = new THREE.MeshPhysicalMaterial({ map: await tex(z.renk, true, u), normalMap: await tex(z.normal, false, u), roughnessMap: await tex(z.puruz, false, u) }), p = new THREE.Mesh(new THREE.CircleGeometry(12, 96), m); p.rotation.x = -PI / 2; scene.add(p);
  PT = new WebGPUPathTracer(R); PT.renderToCanvas = false; PT.dynamicLowRes = false; PT.renderDelay = 0; PT.fadeDuration = 0; PT.adaptiveFrameBudget = false; PT.frameBudget = 2e6; PT.maxBounces = 6; PT.clampIndirect = 5; PT.maxSamples = o.ornek;
  const dn = new OIDNDenoiser({ initUNetFromURL, auxWeightsUrl: o.agirlik }); dn.addEventListener('error', (e) => console.error('gürültü giderici', e.error?.message)); PT.setDenoiser(dn); window.ayar = o;
};
function pose(u) {
  const o = window.ayar, e = mix(u, ease(u), 0.5), tall = cam.aspect < 1, H = { yorunge: [o.aci - 0.38, o.aci + 0.38, 1.02, 0.97, 0.2, 0.17], yaklas: [o.aci - 0.1, o.aci + 0.1, 1.18, 0.84, 0.22, 0.13], yuksel: [o.aci + 0.16, o.aci - 0.16, 0.98, 1.04, 0.07, 0.4] }[o.hareket];
  const half = Math.tan((cam.fov * PI) / 360), across = Math.hypot(boy.x, boy.z), D = Math.max((across * 0.5) / (half * cam.aspect * (tall ? 1.18 : 0.72)), (boy.y * 0.5) / (half * (tall ? 0.5 : 0.74))) + across * 0.12, d = D * mix(H[2], H[3], e), a = mix(H[0], H[1], e), y = mix(H[4], H[5], e) * (tall ? 0.7 : 1), mid = boy.y * 0.5;
  cam.position.set(Math.sin(a) * Math.cos(y) * d, Math.max(0.05, mid + Math.sin(y) * d), Math.cos(a) * Math.cos(y) * d); cam.lookAt(0, mid + (tall ? -0.03 : 0) * D * half, 0); cam.fStop = 1; cam.focusDistance = Math.max(0.1, cam.position.distanceTo(new THREE.Vector3(0, mid, 0)) - Math.min(boy.x, boy.z) * 0.3);
  cam.bokehSize = d * 9; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true); // bokehSize sahne ölçeğine göre: nesne net, arkası yumuşak
}
async function trace() { while (!PT.complete) { PT.renderSample(); await new Promise((r) => setTimeout(r)); } PT.renderToCanvas = true; PT.renderSample(); PT.renderToCanvas = false; return new Promise((r) => R.domElement.toBlob(r, 'image/png')); }
// Ortadaki bölgenin ortalama parlaklığı: pozlama ilk karede buna göre bulunur ve çekim boyunca sabit kalır
async function meter(blob) { const im = await createImageBitmap(blob), c = new OffscreenCanvas(64, 64), x = c.getContext('2d'); x.drawImage(im, im.width * 0.15, im.height * 0.2, im.width * 0.7, im.height * 0.6, 0, 0, 64, 64); const d = x.getImageData(0, 0, 64, 64).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; return s / (64 * 64 * 255); }
window.kare = async (u) => {
  pose(u); if (first) { first = false; await PT.setScene(scene, cam); const n = PT.maxSamples; PT.maxSamples = 8; for (let i = 0; i < 3; i++) { const l = await meter(await trace()); R.toneMappingExposure = Math.min(12, Math.max(0.05, R.toneMappingExposure * (window.ayar.hedef / Math.max(0.01, l)) ** 1.5)); PT.reset(); } PT.maxSamples = n; PT.reset(); } else PT.updateCamera();
  const a = new Uint8Array(await (await trace()).arrayBuffer()); let s = ''; for (let i = 0; i < a.length; i += 32768) s += String.fromCharCode.apply(null, a.subarray(i, i + 32768)); return btoa(s);
};
window.hazir = true;
