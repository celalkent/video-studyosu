// Ekran kartı aynı anda tek işe verilir: 6 GB bellek iki üretime yetmez. hold(ad) → bırakma işlevi, doluysa null.
let owner = null;
const hold = (ad) => { if (owner) return null; const me = { ad }; owner = me; return () => { if (owner === me) owner = null; }; };
const line = () => `Ekran kartı şu anda başka bir iş için kullanılıyor (${owner?.ad || 'video üretimi'}). Bitmesini bekleyip tekrar deneyin.`;
const busy = () => !!owner;
module.exports = { hold, busy, line };
