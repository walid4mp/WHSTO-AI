'use client';
import { useState } from 'react';
import { MAX_CLIPS, type Feature, type Media } from '@whsto/core';
import { useAudioForm, useCapabilities, useFeature, useImageForm, useVideoForm } from '@whsto/core/react';
import { AudioForm } from '@/components/create/audio-form';
import { Creations } from '@/components/create/creations';
import { ImageForm } from '@/components/create/image-form';
import { VideoForm } from '@/components/create/video-form';
import { Empty, PageHeader, Segmented, Skeleton } from '@/components/ui';
import { usePreferences } from '@/lib/preferences';

const FEATURE = { image: 'images', video: 'videos', audio: 'audio' } as const satisfies Record<Media['kind'], Feature>;

export default function CreatePage() {
  const { t } = usePreferences();
  const { data: can } = useCapabilities();
  const [kind, setKind] = useState<Media['kind']>('image');
  const image = useImageForm();
  const video = useVideoForm();
  const audio = useAudioForm();
  const on = useFeature();
  const up = () => scrollTo({ top: 0 });
  return (
    <div className="content content-wide">
      <PageHeader title={t('create.title')} body={t('create.body')} />
      {can ? (
        <>
          <div className="create-kind"><Segmented label={t('create.kind')} value={kind} onChange={setKind} options={[{ value: 'image', label: t('create.images') }, { value: 'video', label: t('create.videos') }, { value: 'audio', label: t('create.sounds') }]} /></div>
          <div className="create">
            {!on(FEATURE[kind]) ? <Empty title={t('feature.off_title', { name: t(`feature.${FEATURE[kind]}`) })} body={t('feature.off_body')} /> : kind === 'image' ? <ImageForm image={image} /> : kind === 'video' ? <VideoForm video={video} /> : <AudioForm audio={audio} />}
            <Creations key={kind} kind={kind}
              onUse={(m) => {
                image.set({ source: { from: 'media', id: m.id, url: m.url }, ...(image.tool === 'generate' ? { tool: can.image_edit ? 'edit' : 'enlarge', prompt: '' } : {}) });
                up();
              }}
              onVideo={can.video_tools && video.form.clips.length < MAX_CLIPS ? (m) => {
                if (!video.uses.captions) video.set({ tool: 'montage' });
                if (m.kind === 'audio') video.set({ sound: m.id });
                else video.add({ from: 'media', id: m.id, url: m.poster ?? m.url });
                setKind('video');
                up();
              } : undefined} />
          </div>
        </>
      ) : <Skeleton rows={6} />}
    </div>
  );
}
