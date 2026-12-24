// Yerel resim ve video üretimi (ücretsiz): npm run resim:setup
//   program (leejet/stable-diffusion.cpp, MIT) -> tools/sd-bin/app ; modeller (Apache 2.0; taew2_2 MIT) -> models/resim ; yaklaşık 18 GB, Windows + NVIDIA
// Yarım kalan indirme kaldığı yerden sürer; her dosya yayımlanan SHA-256 özetiyle doğrulanır.
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { spawnSync } = require('child_process'), { Readable } = require('stream'), { pipeline } = require('stream/promises');
const ROOT = path.join(__dirname, '..'), HF = 'https://huggingface.co', SD = 'https://github.com/leejet/stable-diffusion.cpp/releases/download/master-1300-43c763e';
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
];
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
(async () => {
  for (const [rel, url, want] of FILES) {
    const f = path.join(ROOT, rel), part = `${f}.part`, ok = `${f}.ok`; fs.mkdirSync(path.dirname(f), { recursive: true });
    if (fs.existsSync(f) && fs.existsSync(ok)) { console.log(`var       ${rel}`); continue; }
    if (!fs.existsSync(f)) { console.log(`iniyor    ${rel}`); await fetchFile(url, part); if (await sha(part) !== want) { fs.rmSync(part, { force: true }); throw new Error(`${rel}: özet tutmadı, dosya silindi`); } fs.renameSync(part, f); }
    else if (await sha(f) !== want) throw new Error(`${rel}: var olan dosyanın özeti tutmuyor; silip yeniden çalıştırın`);
    fs.writeFileSync(ok, want); console.log(`doğrulandı ${rel}`);
  }
  const app = path.join(ROOT, 'tools/sd-bin/app'); if (!fs.existsSync(path.join(app, 'sd-cli.exe'))) { fs.mkdirSync(app, { recursive: true }); for (const z of ['sd.zip', 'cudart.zip']) if (spawnSync('tar', ['-xf', path.join(ROOT, 'tools/sd-bin', z), '-C', app], { stdio: 'inherit' }).status !== 0) throw new Error(`${z} açılamadı`); }
  console.log('Hazır.');
})().catch((e) => { console.error(e.message); process.exit(1); });
