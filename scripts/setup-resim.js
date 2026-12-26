// Yerel resim ve video üretimi (ücretsiz): npm run resim:setup
//   program (leejet/stable-diffusion.cpp, MIT) -> tools/sd-bin/app ; modeller (Apache 2.0; taew2_2 MIT) -> models/resim ; yaklaşık 37 GB, Windows + NVIDIA
//   büyütme (xinntao/Real-ESRGAN, BSD-3) ve ara kare (nihui/rife-ncnn-vulkan, MIT) -> tools/sd-bin/esr ve rife
// Yarım kalan indirme kaldığı yerden sürer; her dosya yayımlanan SHA-256 özetiyle doğrulanır.
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { spawnSync } = require('child_process'), { Readable } = require('stream'), { pipeline } = require('stream/promises');
const ROOT = path.join(__dirname, '..'), HF = 'https://huggingface.co', WAN = `${HF}/jayn7/WAN2.2-I2V_A14B-DISTILL-LIGHTX2V-4STEP-GGUF/resolve/main`, WAN_V = 'lightx2v_4step_720p_260412-Q4_K_S.gguf', SD = 'https://github.com/leejet/stable-diffusion.cpp/releases/download/master-1300-43c763e';
const FILES = [
  ['tools/sd-bin/sd.zip', `${SD}/sd-master-43c763e-bin-win-cuda12-x64.zip`, 'c0449c418a16f41142dd1846a4511e32bb277765861b7ae6c56169893d6f478d'],
  ['tools/sd-bin/cudart.zip', `${SD}/cudart-sd-bin-win-cu12-x64.zip`, 'fe20366827d357c00797eebb58244dddab7fd9a348d70090c3871004c320f38d'],
  ['models/resim/z_image_turbo-Q4_K.gguf', `${HF}/leejet/Z-Image-Turbo-GGUF/resolve/main/z_image_turbo-Q4_K.gguf`, '14b375ab4f226bc5378f68f37e899ef3c2242b8541e61e2bc1aff40976086fbd'],
  ['models/resim/Qwen3-4B-Q4_K_M.gguf', `${HF}/unsloth/Qwen3-4B-GGUF/resolve/main/Qwen3-4B-Q4_K_M.gguf`, 'f6f851777709861056efcdad3af01da38b31223a3ba26e61a4f8bf3a2195813a'],
  ['models/resim/ae.safetensors', `${HF}/Comfy-Org/z_image_turbo/resolve/main/split_files/vae/ae.safetensors`, 'afc8e28272cd15db3919bacdb6918ce9c1ed22e96cb12c4d5ed0fba823529e38'],
  ['models/resim/FastWan2.2-TI2V-5B-q6_k.gguf', `${HF}/Green-Sky/FastWan2.2-TI2V-5B-FullAttn-GGUF/resolve/main/FastWan2.2-TI2V-5B-q6_k.gguf`, '416a87e30f2328dbefd7666ac90b395ead74f443748ff31c83483ac4ac6121cc'],
  ['models/resim/umt5-xxl-encoder-Q4_K_M.gguf', `${HF}/city96/umt5-xxl-encoder-gguf/resolve/main/umt5-xxl-encoder-Q4_K_M.gguf`, '17cf97a5bbbc60a646d6105b832b6f657ce904a8a1ad970e4b59df0c67584a40'],
  ['models/resim/taew2_2.safetensors', 'https://raw.githubusercontent.com/madebyollin/taehv/9055eee0391548d1787938d040a161cbe396bf98/safetensors/taew2_2.safetensors', 'b84609b2a133d48434bd9636bfcb44bf05168dc436e2d3cecf26256faa1f5325'],
  ['models/resim/wan2.2_vae.safetensors', `${HF}/Comfy-Org/Wan_2.2_ComfyUI_Repackaged/resolve/main/split_files/vae/wan2.2_vae.safetensors`, 'e40321bd36b9709991dae2530eb4ac303dd168276980d3e9bc4b6e2b75fed156'],
  [`models/resim/wan2.2_i2v_A14b_high_noise_${WAN_V}`, `${WAN}/high_noise_260412/wan2.2_i2v_A14b_high_noise_${WAN_V}`, '338376ddfe6a19eba0288499111aec35714258eddf1e5533e7e40d548dfdb122'],
  [`models/resim/wan2.2_i2v_A14b_low_noise_${WAN_V}`, `${WAN}/low_noise_260412/wan2.2_i2v_A14b_low_noise_${WAN_V}`, '9bf5a59738a5e96cffacd7afe126ec1391e8d49a0cff9ab83774f18e34d00cb8'],
  ['models/resim/wan_2.1_vae.safetensors', `${HF}/Comfy-Org/Wan_2.2_ComfyUI_Repackaged/resolve/main/split_files/vae/wan_2.1_vae.safetensors`, '2fc39d31359a4b0a64f55876d8ff7fa8d780956ae2cb13463b0223e15148976b'],
  ['tools/sd-bin/esr.zip', 'https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.5.0/realesrgan-ncnn-vulkan-20220424-windows.zip', 'abc02804e17982a3be33675e4d471e91ea374e65b70167abc09e31acb412802d'],
  ['tools/sd-bin/rife.zip', 'https://github.com/nihui/rife-ncnn-vulkan/releases/download/20221029/rife-ncnn-vulkan-20221029-windows.zip', 'd8e4d772d26cd8006ef0ad0bc82eb191b53c68677d1ae2f42506d74cbbbea606'],
];
// [zip'ler, klasör, açılınca bulunması gereken dosya, tar seçenekleri]
const ZIPS = [[['sd.zip', 'cudart.zip'], 'tools/sd-bin/app', 'sd-cli.exe', []], [['esr.zip'], 'tools/sd-bin/esr', 'realesrgan-ncnn-vulkan.exe', []], [['rife.zip'], 'tools/sd-bin/rife', 'rife-ncnn-vulkan.exe', ['--strip-components=1']]];
const sha = async (f) => { const h = crypto.createHash('sha256'); for await (const d of fs.createReadStream(f)) h.update(d); return h.digest('hex'); };
async function fetchFile(url, part) {
  for (let i = 0; ; i++) {
    const have = fs.existsSync(part) ? fs.statSync(part).size : 0;
    try {
      const r = await fetch(url, { headers: { 'User-Agent': 'video-tool/1.0', ...(have ? { Range: `bytes=${have}-` } : {}) } }); if (r.status === 416) return; if (!r.ok) throw new Error(`HTTP ${r.status}`);
      await pipeline(Readable.fromWeb(r.body), fs.createWriteStream(part, { flags: have && r.status === 206 ? 'a' : 'w' })); return;
    } catch (e) { if (i >= 30) throw e; console.log(`  bağlantı koptu (${e.message}), sürdürülüyor`); await new Promise((r) => setTimeout(r, 4000)); }
  }
}
async function main() {
  for (const [rel, url, want] of FILES) {
    const f = path.join(ROOT, rel), part = `${f}.part`, ok = `${f}.ok`; fs.mkdirSync(path.dirname(f), { recursive: true });
    if (fs.existsSync(f) && fs.existsSync(ok)) { console.log(`var       ${rel}`); continue; }
    if (!fs.existsSync(f)) { console.log(`iniyor    ${rel}`); await fetchFile(url, part); if (await sha(part) !== want) { fs.rmSync(part, { force: true }); throw new Error(`${rel}: özet tutmadı, dosya silindi`); } fs.renameSync(part, f); }
    else if (await sha(f) !== want) throw new Error(`${rel}: var olan dosyanın özeti tutmuyor; silip yeniden çalıştırın`);
    fs.writeFileSync(ok, want); console.log(`doğrulandı ${rel}`);
  }
  const sys = path.join(process.env.SystemRoot || 'C:/Windows', 'System32', 'tar.exe'), tar = fs.existsSync(sys) ? sys : 'tar'; // Git Bash'in tar'ı zip açamaz
  for (const [zips, to, exe, more] of ZIPS) { const d = path.join(ROOT, to); if (fs.existsSync(path.join(d, exe))) continue; fs.mkdirSync(d, { recursive: true }); for (const z of zips) if (spawnSync(tar, ['-xf', path.join(ROOT, 'tools/sd-bin', z), '-C', d, ...more], { stdio: 'inherit' }).status !== 0) throw new Error(`${z} açılamadı`); }
  console.log('Hazır.');
}
if (require.main === module) main().catch((e) => { console.error(e.message); process.exit(1); });
module.exports = { FILES, ZIPS };
