import { useEffect, useState } from 'react';
import { Layers, Box } from 'lucide-react';
import { api } from '../../lib/api';
import { OptionGroup } from '../../components/ui/Form';
import { useT } from '../../i18n';

// Görüntü motoru: 2B animasyon (Remotion, hızlı) ya da 3B (Blender; her sahne ekran kartında render edilir).
// 3B yalnızca Blender bulunmuş ve ekran kartı testi başarısız olmamışsa seçilebilir.
export function EngineSelector({ values, update }) {
  const t = useT();
  const [blender, setBlender] = useState(null);
  useEffect(() => {
    let alive = true;
    api('/api/blender/status').then((s) => alive && setBlender(s)).catch(() => alive && setBlender({ installed: false }));
    return () => { alive = false; };
  }, []);
  const ready = blender && blender.installed && blender.gpuVerified !== false;
  const why = !blender ? t('engine.checking')
    : !blender.installed ? t('engine.notFound')
      : blender.gpuVerified === false ? t('engine.gpuFailed') : null;
  useEffect(() => { if (blender && !ready && values.engine === 'blender') update({ engine: '2d' }); }, [blender, ready, values.engine, update]);
  const gpu = blender && blender.gpu ? blender.gpu.name : null;
  const options = [
    { value: '2d', label: t('engine.2d'), hint: t('engine.2dHint'), icon: Layers },
    { value: 'blender', label: t('engine.3d'), hint: why || (gpu ? t('engine.3dHintGpu', { gpu }) : t('engine.3dHint')), icon: Box, disabled: !ready },
  ];
  return (
    <div className="space-y-3">
      <div>
        <h3 className="text-sm font-semibold text-ink">{t('engine.title')}</h3>
        <p className="mt-0.5 text-[13px] text-muted">{t('engine.description')}</p>
      </div>
      <OptionGroup
        label={t('engine.title')}
        value={values.engine || '2d'}
        onChange={(engine) => update({ engine })}
        columns="grid-cols-1 sm:grid-cols-2"
        options={options}
        renderOption={(o) => {
          const Icon = o.icon;
          return (
            <div className="flex items-start gap-3 p-4 text-left">
              <Icon className="mt-0.5 size-5 shrink-0 text-brand-600" aria-hidden />
              <div>
                <div className="font-semibold text-ink">{o.label}</div>
                <div className="mt-0.5 text-[13px] text-muted">{o.hint}</div>
              </div>
            </div>
          );
        }}
      />
    </div>
  );
}
