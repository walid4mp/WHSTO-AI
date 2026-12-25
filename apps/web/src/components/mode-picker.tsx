'use client';
import { Check, Gauge } from 'lucide-react';
import { MODES } from '@whsto/core';
import { useCapabilities } from '@whsto/core/react';
import { usePreferences } from '@/lib/preferences';
import { usePopover } from './popover';

/** How answers are written: quick, thorough, with research… Kept until changed. */
export function ModePicker() {
  const { t, mode, setMode } = usePreferences();
  const { data: can } = useCapabilities();
  const { open, setOpen, box } = usePopover();
  return (
    <div ref={box}>
      <button type="button" className="composer-toggle" aria-expanded={open} aria-pressed={mode !== 'balanced'} aria-label={`${t('mode.title')}: ${t(`mode.${mode}`)}`} onClick={() => setOpen(!open)}>
        <Gauge size={18} aria-hidden="true" /><span>{t(`mode.${mode}`)}</span>
      </button>
      {open ? (
        <div className="popover modes" role="group" aria-label={t('mode.title')}>
          {MODES.filter((m) => m !== 'research' || can?.search).map((m) => (
            <button key={m} type="button" aria-pressed={m === mode} onClick={() => { setMode(m); setOpen(false); box.current?.querySelector('button')?.focus(); }}>
              <span><b>{t(`mode.${m}`)}</b><small>{t(`mode.${m}_hint`)}</small></span>
              {m === mode ? <Check size={18} aria-hidden="true" /> : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
