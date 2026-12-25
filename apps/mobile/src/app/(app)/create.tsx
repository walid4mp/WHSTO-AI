import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useState } from 'react';
import { ActivityIndicator, Image, Linking, Share, View } from 'react-native';
import {
  CHARACTER_MOVES, formatMoment, IMAGE_STYLES, MAX_CAPTION, MAX_CLIPS, MAX_PROMPT, radius, RATIOS, REACTIONS, reactionEmoji, soundName, VIDEO_RATIOS, VOICES, MAX_NARRATION, type Feature, type Media,
} from '@whsto/core';
import { mediaLink, useAddSound, useApi, useAudioForm, useSounds, useDeleteMedia, useFeature, useImageForm, useMedia, useUploadFile, useVideoForm } from '@whsto/core/react';
import { ArrowUp, AudioLines, Captions, Download, Image as Photo, Pause, Play, Share2, Sparkles, Trash2, X } from '@/components/icons';
import { CostNote } from '@/components/cost';
import { Off } from '@/components/platform';
import { Tap } from '@/components/tap';
import { Btn, Choice, Confirm, Empty, ErrorState, IconBtn, Input, Row, Screen, Sheet, Skeleton, Txt, useToast } from '@/components/ui';
import { pickFiles, pickImages } from '@/lib/pick';
import { useUi } from '@/lib/preferences';

const FEATURE = { image: 'images', video: 'videos', audio: 'audio' } as const satisfies Record<Media['kind'], Feature>;

export default function Create() {
  const { t } = useUi();
  const [kind, setKind] = useState<Media['kind']>('image');
  const image = useImageForm();
  const video = useVideoForm();
  const audio = useAudioForm();
  const on = useFeature();
  const can = image.can;
  if (!can) return <Screen back title={t('create.title')}><Skeleton rows={6} /></Screen>;
  return (
    <Screen back title={t('create.title')} body={t('create.body')}>
      <Choice value={kind} onChange={setKind} options={[{ value: 'image', label: t('create.images') }, { value: 'video', label: t('create.videos') }, { value: 'audio', label: t('create.sounds') }]} />
      {!on(FEATURE[kind]) ? <Off feature={FEATURE[kind]} /> : kind === 'image' ? <ImageForm image={image} /> : kind === 'video' ? <VideoForm video={video} /> : <AudioForm audio={audio} />}
      <Creations key={kind} kind={kind}
        onUse={(m) => image.set({ source: { from: 'media', id: m.id, url: m.url }, ...(image.tool === 'generate' ? { tool: can.image_edit ? 'edit' : 'enlarge', prompt: '' } : {}) })}
        onVideo={can.video_tools && video.form.clips.length < MAX_CLIPS ? (m) => {
          if (!video.uses.captions) video.set({ tool: 'montage' });
          if (m.kind === 'audio') video.set({ sound: m.id });
          else video.add({ from: 'media', id: m.id, url: m.poster ?? m.url });
          setKind('video');
        } : undefined} />
    </Screen>
  );
}

function ImageForm({ image }: { image: ReturnType<typeof useImageForm> }) {
  const { t } = useUi();
  const toast = useToast();
  const { form, set, uses, tool } = image;
  const upload = useUploadFile();
  const choose = async () => {
    try {
      const [picked] = await pickImages(1);
      if (!picked) return;
      const saved = await upload.mutateAsync(picked.upload);
      set({ source: { from: 'file', id: saved.id, url: picked.preview } });
    } catch (e) {
      toast.error(e);
    }
  };
  return (
    <>
      {!image.can?.image ? <Txt c="muted">{t('create.none')}</Txt> : null}
      <Choice value={tool} onChange={(x) => set({ tool: x })} options={image.tools.map((x) => ({ value: x, label: t(`create.${x}`) }))} />
      {uses.source ? (
        <Row style={{ gap: 14 }}>
          {form.source?.url ? <Image accessibilityLabel={t('create.source')} source={{ uri: form.source.url }} style={{ width: 84, height: 84, borderRadius: radius.md }} /> : null}
          <Btn icon={Photo} title={t(form.source ? 'create.change_source' : 'create.choose')} busy={upload.isPending} onPress={() => void choose()} />
        </Row>
      ) : null}
      {uses.prompt ? <Input multiline maxLength={MAX_PROMPT} label={t(tool === 'generate' ? 'create.prompt' : tool === 'edit' ? 'create.prompt_edit' : 'create.prompt_more')}
        placeholder={tool === 'generate' ? t('create.prompt_example') : ''} value={form.prompt} onChangeText={(prompt) => set({ prompt })} /> : null}
      {uses.style ? <Choice label={t('create.style')} value={form.style} onChange={(style) => set({ style })} options={IMAGE_STYLES.map((x) => ({ value: x, label: t(`style.${x}`) }))} /> : null}
      {uses.ratio ? <Choice label={t('create.ratio')} value={form.ratio} onChange={(ratio) => set({ ratio })} options={RATIOS.map((x) => ({ value: x, label: `\u2066${x}\u2069` }))} /> : null}
      {tool === 'enlarge' ? <Txt c="muted">{t('create.enlarge_hint')}</Txt> : null}
      <CostNote cost={image.cost} />
      <Btn variant="primary" icon={Sparkles} title={t('create.start')} disabled={!image.ready || upload.isPending} busy={image.busy} onPress={() => void image.start().catch(toast.error)} />
    </>
  );
}

function VideoForm({ video }: { video: ReturnType<typeof useVideoForm> }) {
  const { t, locale } = useUi();
  const toast = useToast();
  const { form, set, uses, tool } = video;
  const sounds = useSounds();
  const upload = useUploadFile();
  const choose = async () => {
    try {
      for (const picked of await pickImages(uses.limit === 1 ? 1 : uses.limit - form.clips.length)) {
        const saved = await upload.mutateAsync(picked.upload);
        video.add({ from: 'file', id: saved.id, url: picked.preview });
      }
    } catch (e) {
      toast.error(e);
    }
  };
  if (!video.tools.length) return <Txt c="muted">{t('create.no_video')}</Txt>;
  return (
    <>
      <Choice value={tool} onChange={(x) => set({ tool: x, prompt: '' })} options={video.tools.map((x) => ({ value: x, label: t(`create.${x}`) }))} />
      {uses.move ? <Choice label={t('create.move')} value={form.move} onChange={(move) => set({ move })} options={CHARACTER_MOVES.map((x) => ({ value: x, label: `${reactionEmoji(x)} ${REACTIONS[x].name[locale]}` }))} /> : null}
      {uses.clips ? (
        <>
          {form.clips.map((c, i) => (
            <Row key={`${c.id}-${i}`} style={{ gap: 8 }}>
              {c.url ? <Image source={{ uri: c.url }} style={{ width: 56, height: 56, borderRadius: radius.md }} /> : null}
              <View style={{ flex: 1, minWidth: 0 }}>{uses.captions ? <Input maxLength={MAX_CAPTION} accessibilityLabel={t('create.clip_text', { number: i + 1 })} placeholder={t('create.clip_text', { number: i + 1 })} value={c.text} onChangeText={(text) => video.describe(i, text)} /> : null}</View>
              {i > 0 ? <IconBtn icon={ArrowUp} label={t('create.clip_earlier', { number: i + 1 })} onPress={() => video.earlier(i)} /> : null}
              <IconBtn icon={X} label={t('create.clip_remove', { number: i + 1 })} onPress={() => video.remove(i)} />
            </Row>
          ))}
          {uses.limit === 1 || form.clips.length < uses.limit ? <Btn icon={Photo} title={t(uses.limit === 1 ? (form.clips.length ? 'create.change_source' : 'create.choose') : 'create.add_pictures')} busy={upload.isPending} onPress={() => void choose()} /> : null}
          {uses.captions ? <Txt v="caption" c="muted">{t('create.clips_hint', { count: uses.limit })}</Txt> : null}
        </>
      ) : null}
      {uses.prompt ? <Input multiline maxLength={tool === 'character' ? MAX_CAPTION : MAX_PROMPT} label={t(tool === 'advert' ? 'create.advert_about' : tool === 'character' ? 'create.caption' : tool === 'film' ? 'create.film_about' : 'create.film_more')}
        placeholder={tool === 'advert' ? t('create.advert_example') : ''} value={form.prompt} onChangeText={(prompt) => set({ prompt })} /> : null}
      {uses.title ? <Input maxLength={MAX_CAPTION} label={t('create.video_title')} value={form.title} onChangeText={(title) => set({ title })} /> : null}
      {uses.call ? <Input maxLength={MAX_CAPTION} label={t('create.call')} value={form.call} onChangeText={(call) => set({ call })} /> : null}
      {tool === 'advert' ? <Txt v="caption" c="muted">{t('create.advert_hint')}</Txt> : null}
      {uses.title && sounds.length ? <Choice label={t('create.soundtrack')} value={form.sound ?? ''} onChange={(sound) => set({ sound: sound || null })} options={[{ value: '', label: t('create.silent') }, ...sounds.map((m) => ({ value: m.id, label: soundName(m, t(`create.${m.tool}` as 'create.edit')) }))]} /> : null}
      <Choice label={t('create.ratio')} value={form.ratio} onChange={(ratio) => set({ ratio })} options={VIDEO_RATIOS.map((x) => ({ value: x, label: `\u2066${x}\u2069` }))} />
      <Choice label={t(uses.captions ? 'create.seconds_each' : 'create.seconds')} value={String(form.seconds)} onChange={(x) => set({ seconds: Number(x) })} options={video.lengths.map((x) => ({ value: String(x), label: String(x) }))} />
      <CostNote cost={video.cost} />
      <Btn variant="primary" icon={Sparkles} title={t('create.start')} disabled={!video.ready || upload.isPending} busy={video.busy} onPress={() => void video.start().catch(toast.error)} />
      <Txt v="caption" c="muted">{t('create.slow')}</Txt>
    </>
  );
}

function AudioForm({ audio }: { audio: ReturnType<typeof useAudioForm> }) {
  const { t } = useUi();
  const toast = useToast();
  const { form, set, uses, tool, choices } = audio;
  const add = useAddSound();
  if (!audio.tools.length) return <Txt c="muted">{t('create.no_sound')}</Txt>;
  const name = (m: Media) => soundName(m, t(`create.${m.tool}` as 'create.edit'));
  const choose = async () => {
    try {
      const [picked] = await pickFiles('audio/*', false);
      if (picked) await add.mutateAsync(picked.upload);
    } catch (e) {
      toast.error(e);
    }
  };
  return (
    <>
      {audio.can && !audio.can.tts ? <Txt c="muted">{t('create.no_voice')}</Txt> : null}
      <Choice value={tool} onChange={(x) => set({ tool: x })} options={audio.tools.map((x) => ({ value: x, label: t(`create.${x}`) }))} />
      {uses.words ? (
        <>
          <Input multiline maxLength={MAX_NARRATION} label={t('create.words')} value={form.prompt} onChangeText={(prompt) => set({ prompt })} />
          <Choice label={t('create.voice')} value={form.voice} onChange={(voice) => set({ voice })} options={VOICES.map((v) => ({ value: v, label: t(`voice.${v}`) }))} />
          <Txt v="caption" c="muted">{t('create.voice_hint')}</Txt>
        </>
      ) : (
        <>
          {uses.many ? form.sources.map((id, i) => (
            <Row key={`${id}-${i}`}><Txt style={{ flex: 1, minWidth: 0 }}>{name(choices.find((c) => c.id === id)!)}</Txt>
              <IconBtn icon={X} label={t('create.clip_remove', { number: i + 1 })} onPress={() => set({ sources: form.sources.filter((_, at) => at !== i) })} /></Row>
          )) : null}
          {choices.length ? <Choice label={t(uses.many && form.sources.length ? 'create.next_sound' : 'create.pick_sound')} value={uses.many ? '' : form.sources[0] ?? ''}
            onChange={(id) => set({ sources: uses.many ? [...form.sources, id].slice(0, MAX_CLIPS) : [id] })} options={choices.map((m) => ({ value: m.id, label: name(m) }))} /> : <Txt c="muted">{t('create.sound_first')}</Txt>}
          <Btn icon={AudioLines} title={t('create.add_sound')} busy={add.isPending} onPress={() => void choose()} />
        </>
      )}
      {uses.times ? <Row style={{ gap: 12 }}>
        <View style={{ flex: 1, minWidth: 0 }}><Input keyboardType="decimal-pad" label={t('create.from')} value={form.start} onChangeText={(start) => set({ start })} /></View>
        <View style={{ flex: 1, minWidth: 0 }}><Input keyboardType="decimal-pad" label={t('create.until')} value={form.end} onChangeText={(end) => set({ end })} /></View>
      </Row> : null}
      {tool === 'clean' ? <Txt v="caption" c="muted">{t('create.clean_hint')}</Txt> : tool === 'subtitles' ? <Txt v="caption" c="muted">{t('create.subtitles_hint')}</Txt> : null}
      <CostNote cost={audio.cost} />
      <Btn variant="primary" icon={Sparkles} title={t('create.start')} disabled={!audio.ready} busy={audio.busy} onPress={() => void audio.start().catch(toast.error)} />
    </>
  );
}

function Sound({ url }: { url: string }) {
  const { t } = useUi();
  const player = useAudioPlayer(url);
  const status = useAudioPlayerStatus(player);
  const press = () => {
    if (status.playing) return player.pause();
    if (status.didJustFinish || (status.duration > 0 && status.currentTime >= status.duration - 0.05)) void player.seekTo(0);
    player.play();
  };
  return <Btn icon={status.playing ? Pause : Play} title={t(status.playing ? 'create.pause' : 'create.play')} onPress={press} />;
}

function Creations({ kind, onUse, onVideo }: { kind: Media['kind']; onUse: (m: Media) => void; onVideo: ((m: Media) => void) | undefined }) {
  const { p, t } = useUi();
  const media = useMedia(kind);
  const [open, setOpen] = useState<string | null>(null);
  const shown = media.items.find((m) => m.id === open);
  return (
    <>
      <Txt v="lead" w={600} accessibilityRole="header">{t('create.history')}</Txt>
      {media.error && !media.items.length ? <ErrorState error={media.error} retry={() => void media.refetch()} /> : media.isPending ? <Skeleton rows={4} /> : media.items.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {media.items.map((m) => (
            <Tap key={m.id} accessibilityRole="button" accessibilityLabel={m.prompt || t(`create.${m.tool}` as 'create.edit')} onPress={() => setOpen(m.id)}
              style={{ width: '48%', aspectRatio: 1, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: p.surface, alignItems: 'center', justifyContent: 'center' }}>
              {m.url && m.kind === 'audio' ? <View style={{ gap: 10, alignItems: 'center', padding: 12 }}>{m.tool === 'subtitles' ? <Captions size={26} color={p.muted} /> : <AudioLines size={26} color={p.muted} />}<Txt v="caption" c="muted" numberOfLines={3} style={{ textAlign: 'center' }}>{m.prompt || t(`create.${m.tool}` as 'create.edit')}</Txt></View> : m.url ? <><Image source={{ uri: m.poster ?? m.url }} style={{ width: '100%', height: '100%' }} />{m.kind === 'video' ? <View style={{ position: 'absolute', bottom: 10, start: 10, width: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(10,11,30,.72)', alignItems: 'center', justifyContent: 'center' }}><Play size={16} color="#fff" fill="#fff" /></View> : null}</>
                : m.status === 'running' ? <View style={{ gap: 10, alignItems: 'center' }}><ActivityIndicator color={p.violet} /><Txt v="caption" c="muted">{t('create.running')}</Txt></View>
                  : <Txt v="caption" c="muted" style={{ padding: 12, textAlign: 'center' }}>{t('create.failed')}</Txt>}
            </Tap>
          ))}
        </View>
      ) : <Empty title={t('create.history_empty')} />}
      {media.items.some((m) => m.status === 'running') ? <Txt c="muted">{t('create.leave')}</Txt> : null}
      {media.hasNextPage ? <Btn title={t('common.load_more')} busy={media.isFetchingNextPage} onPress={() => void media.fetchNextPage()} /> : null}
      {shown ? <Creation media={shown} onClose={() => setOpen(null)}
        onUse={shown.kind === 'image' ? () => { onUse(shown); setOpen(null); } : undefined}
        onVideo={onVideo && shown.tool !== 'subtitles' ? () => { onVideo(shown); setOpen(null); } : undefined} /> : null}
    </>
  );
}

function Film({ url, ratio, label }: { url: string; ratio: number; label: string }) {
  const player = useVideoPlayer(url);
  return <VideoView player={player} accessibilityLabel={label} nativeControls contentFit="contain" style={{ width: '100%', aspectRatio: ratio, maxHeight: 420 }} />;
}

function Creation({ media: m, onClose, onUse, onVideo }: { media: Media; onClose: () => void; onUse: (() => void) | undefined; onVideo: (() => void) | undefined }) {
  const { t, locale } = useUi();
  const toast = useToast();
  const api = useApi();
  const remove = useDeleteMedia();
  const [asking, setAsking] = useState(false);
  const act = async (purpose: 'download' | 'share') => {
    try {
      const { url } = await mediaLink(api, m.id, purpose);
      if (purpose === 'download') await Linking.openURL(url);
      else await Share.share({ message: url });
    } catch (e) {
      toast.error(e);
    }
  };
  return (
    <Sheet title={t(`create.${m.tool}` as 'create.edit')} onClose={onClose}>
      {m.url && m.kind === 'audio' ? (typeof m.options.text === 'string' ? <Txt>{m.options.text}</Txt> : <Sound url={m.url} />) : m.url && m.kind === 'video' ? <Film url={m.url} ratio={(m.width ?? 1) / (m.height ?? 1)} label={m.prompt || t(`create.${m.tool}` as 'create.edit')} /> : m.url ? <Image accessibilityLabel={m.prompt || t('create.source')} source={{ uri: m.url }} resizeMode="contain" style={{ width: '100%', aspectRatio: (m.width ?? 1) / (m.height ?? 1), maxHeight: 420, borderRadius: radius.md }} />
        : m.status === 'running' ? <Txt>{t('create.running')}</Txt> : <ErrorState error={{ code: m.error_code }} />}
      {m.prompt ? <Txt>{m.prompt}</Txt> : null}
      <View><Txt v="caption" c="muted">{formatMoment(m.created_at, locale)}</Txt>
        {m.width && m.height ? <Txt v="caption" c="muted">{t('create.size', { width: m.width, height: m.height })}</Txt> : null}
        {m.seconds ? <Txt v="caption" c="muted">{t('create.length', { count: Math.round(m.seconds) })}</Txt> : null}
        {m.model ? <Txt v="caption" c="muted">{t('create.made_with', { model: `\u2066${m.model}\u2069` })}</Txt> : null}</View>
      {m.url ? <><Btn variant="primary" icon={Download} title={t('create.download')} onPress={() => void act('download')} />
        <Btn icon={Share2} title={t('create.share')} onPress={() => void act('share')} /><Txt v="caption" c="muted">{t('create.share_hint')}</Txt>
        {onUse ? <Btn title={t('create.use')} onPress={onUse} /> : null}{onVideo ? <Btn title={t('create.use_video')} onPress={onVideo} /> : null}</> : null}
      <Btn variant="plain" icon={Trash2} title={t('common.delete')} onPress={() => setAsking(true)} />
      {asking ? <Confirm title={t('create.delete')} body={t('create.delete_body')} busy={remove.isPending} onClose={() => setAsking(false)}
        onConfirm={() => remove.mutate(m.id, { onSuccess: onClose, onError: toast.error })} /> : null}
    </Sheet>
  );
}
