'use client';
import { useState } from 'react';
import { MAX_CLIPS } from '@whsto/core';
import { useCapabilities, useImageForm, useVideoForm } from '@whsto/core/react';
import { Creations } from '@/components/create/creations';
import { ImageForm } from '@/components/create/image-form';
import { VideoForm } from '@/components/create/video-form';
import { PageHeader, Segmented, Skeleton } from '@/components/ui';
import { usePreferences } from '@/lib/preferences';

export default function CreatePage() {
  const { t } = usePreferences();
  const { data: can } = useCapabilities();
  const [kind, setKind] = useState<'image' | 'video'>('image');
  const image = useImageForm();
  const video = useVideoForm();
  const up = () => scrollTo({ top: 0 });
  return (
    <div className="content content-wide">
      <PageHeader title={t('create.title')} body={t('create.body')} />
      {can ? (
        <>
          <div className="create-kind"><Segmented label={t('create.kind')} value={kind} onChange={setKind} options={[{ value: 'image', label: t('create.images') }, { value: 'video', label: t('create.videos') }]} /></div>
          <div className="create">
            {kind === 'image' ? <ImageForm image={image} /> : <VideoForm video={video} />}
            <Creations key={kind} kind={kind}
              onUse={(m) => {
                image.set({ source: { from: 'media', id: m.id, url: m.url }, ...(image.tool === 'generate' ? { tool: can.image_edit ? 'edit' : 'enlarge', prompt: '' } : {}) });
                up();
              }}
              onVideo={can.video_tools && video.form.clips.length < MAX_CLIPS ? (m) => {
                if (!video.uses.captions) video.set({ tool: 'montage' });
                video.add({ from: 'media', id: m.id, url: m.poster ?? m.url });
                setKind('video');
                up();
              } : undefined} />
          </div>
        </>
      ) : <Skeleton rows={6} />}
    </div>
  );
}
