// Video tarzları: her tarzın panelde kendi sekmesi vardır; hepsi aynı üretim hattını kullanır (src/inkVideo.js, InkPage.jsx).
// page: adres ve menü adı (nav.<page>), look: plandaki "gorunum", shots: çekim adlarının çeviri kümesi, ideas: örnek konular ve kart resimleri (public/ink/<ad>.jpg)
import { Feather, Lamp, MessageCircleHeart, Swords, Zap, Rocket, Hourglass, Palette, Wrench, Dumbbell } from 'lucide-react';

export const LOOKS = [
  { page: 'ink', look: 'murekkep', icon: Feather, shots: 'shot', ideas: ['karadelik', 'kahve', 'fetih', 'trex', 'ejderha', 'yeti'] },
  { page: 'fener', look: 'fener', icon: Lamp, shots: 'fenerShot', ideas: ['geceuyanik', 'annem', 'ogretmen', 'ilkucus', 'mektup', 'yildiz'] },
  { page: 'kil', look: 'kil', icon: MessageCircleHeart, shots: 'kilShot', ideas: ['oyuncak', 'dis', 'telefon', 'buzul', 'kumbara', 'cesaret'] },
  { page: 'duello', look: 'duello', icon: Swords, shots: 'duelloShot', ideas: ['samuray', 'kahveuyku', 'supurge', 'virus', 'maas', 'erteleme'] },
  { page: 'aksiyon', look: 'aksiyon', icon: Zap, shots: 'aksiyonShot', ideas: ['pazartesi', 'sinav', 'fatura', 'bildirim', 'toplanti', 'disagrisi'] },
  { page: 'ruya', look: 'ruya', icon: Rocket, shots: 'ruyaShot', ideas: ['yaris', 'ayyolu', 'korsan', 'itfaiye', 'dedetren', 'pilot'] },
  { page: 'zaman', look: 'zaman', icon: Hourglass, shots: 'zamanShot', ideas: ['tarihanlari', 'kitaptarihi', 'ucmak', 'istanbultarihi', 'dinozorson', 'ateskesfi'] },
  { page: 'tablo', look: 'tablo', icon: Palette, shots: 'tabloShot', ideas: ['atesarmagani', 'bilgininyolu', 'denizinhediyesi', 'anneeli', 'yildiztozu', 'muziginruhu'] },
  { page: 'esnaf', look: 'esnaf', icon: Wrench, shots: 'esnafShot', ideas: ['yapayzekatamir', 'karadeliktamir', 'dolarmanav', 'uykueczane', 'tarihkirtasiye', 'kedibozuk'] },
  { page: 'dev', look: 'dev', icon: Dumbbell, shots: 'devShot', ideas: ['devbagisiklik', 'devozon', 'devagac', 'devjupiter', 'devbaba', 'devkarinca'] },
];
export const lookOf = (page) => LOOKS.find((x) => x.page === page);
