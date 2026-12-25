import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useState } from 'react';
import { Image, Linking, Share, View } from 'react-native';
import { formatMoment, radius, type Media } from '@whsto/core';
import { mediaLink, useApi, useDeleteMedia } from '@whsto/core/react';
import { useUi } from '@/lib/preferences';
import { Download, Pause, Play, Share2, Trash2 } from './icons';
import { Btn, Confirm, ErrorState, Sheet, Txt, useToast } from './ui';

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

function Film({ url, ratio, label }: { url: string; ratio: number; label: string }) {
  const player = useVideoPlayer(url);
  return <VideoView player={player} accessibilityLabel={label} nativeControls contentFit="contain" style={{ width: '100%', aspectRatio: ratio, maxHeight: 420 }} />;
}

/** One creation, opened: look, save, share, delete. */
export function Creation({ media: m, onClose, onUse, onVideo }: { media: Media; onClose: () => void; onUse: (() => void) | undefined; onVideo: (() => void) | undefined }) {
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
