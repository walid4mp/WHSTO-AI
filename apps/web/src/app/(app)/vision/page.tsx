'use client';
import { Camera, ImagePlus, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useRef, type ChangeEvent } from 'react';
import { IMAGE_ACCEPT } from '@whsto/core';
import { useCapabilities } from '@whsto/core/react';
import { useAttachments, useDrop } from '@/components/composer';
import { Button, Empty, IconButton, PageHeader } from '@/components/ui';
import { setPendingChat } from '@/lib/browser';
import { usePreferences } from '@/lib/preferences';

const TASKS = ['describe', 'ocr', 'document', 'chart'] as const;
export default function VisionPage() {
  const { t } = usePreferences();
  const router = useRouter();
  const { data: can } = useCapabilities();
  const images = useAttachments();
  const picker = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const add = (list: Iterable<File>) => void images.add([...list].filter((f) => f.type.startsWith('image/')));
  const drop = useDrop(add);
  const pick = (e: ChangeEvent<HTMLInputElement>) => {
    add(e.target.files ?? []);
    e.target.value = '';
  };
  const run = (content: string) => {
    setPendingChat({ content, attachments: images.ready, send: content !== '' });
    router.push('/chat');
  };
  if (can && !can.vision) return <div className="content"><PageHeader title={t('vision.title')} /><Empty title={t('vision.unavailable')} /></div>;
  const waiting = !images.ready.length || images.uploading;
  return (
    <div className="content">
      <PageHeader title={t('vision.title')} body={t('vision.body')} />
      <section className="dropzone" {...drop}>
        {images.items.length ? (
          <ul className="thumbs">
            {images.items.map((x) => (
              <li key={x.key} className="thumb" aria-busy={!x.attachment}>
                <img src={x.preview ?? ''} alt={x.name} style={{ opacity: x.attachment ? 1 : 0.45 }} />
                <IconButton label={t('chat.remove_file', { name: x.name })} icon={X} size={16} onClick={() => images.remove(x.key)} />
              </li>
            ))}
          </ul>
        ) : null}
        <div className="row" style={{ justifyContent: 'center' }}>
          <Button variant={images.items.length ? 'quiet' : 'primary'} icon={ImagePlus} onClick={() => picker.current?.click()}>{t('vision.upload')}</Button>
          <Button icon={Camera} className="touch-only" onClick={() => camera.current?.click()}>{t('vision.camera')}</Button>
        </div>
        <p className="muted pointer-only">{t('vision.drop')}</p>
        <input ref={picker} type="file" hidden multiple accept={IMAGE_ACCEPT} onChange={pick} data-testid="vision-input" />
        <input ref={camera} type="file" hidden accept="image/*" capture="environment" onChange={pick} />
      </section>
      <div className="suggestions">
        {TASKS.map((x) => <button key={x} type="button" className="chip" disabled={waiting} onClick={() => run(t(`vision.${x}_prompt`))}>{t(`vision.${x}`)}</button>)}
        <button type="button" className="chip" disabled={waiting} onClick={() => run('')}>{t('vision.ask')}</button>
      </div>
    </div>
  );
}
