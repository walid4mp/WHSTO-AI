'use client';
import { AudioLines, Captions, Clapperboard, Download, Play, Share2, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { formatMoment, type Media } from '@whsto/core';
import { mediaLink, useApi, useDeleteMedia, useMedia } from '@whsto/core/react';
import { ThinkingArc } from '@/components/arc';
import { Button, Confirm, Dialog, Empty, ErrorState, Skeleton, useToast } from '@/components/ui';
import { usePreferences } from '@/lib/preferences';

/** What the person made, newest first. */
export function Creations({ kind, onUse, onVideo }: { kind: Media['kind']; onUse: (m: Media) => void; onVideo: ((m: Media) => void) | undefined }) {
  const { t } = usePreferences();
  const media = useMedia(kind);
  const [open, setOpen] = useState<string | null>(null);
  const shown = media.items.find((m) => m.id === open);
  return (
    <section>
      <h2>{t('create.history')}</h2>
      {media.error && !media.items.length ? <ErrorState error={media.error} retry={() => void media.refetch()} /> : media.isPending ? <Skeleton rows={4} /> : media.items.length ? (
        <ul className="gallery">
          {media.items.map((m) => (
            <li key={m.id}>
              <button type="button" onClick={() => setOpen(m.id)} aria-label={m.prompt || t(`create.${m.tool}` as 'create.edit')}>
                {m.url && m.kind === 'audio' ? <span className="state">{m.tool === 'subtitles' ? <Captions size={26} aria-hidden="true" /> : <AudioLines size={26} aria-hidden="true" />}<span dir="auto">{(m.prompt || t(`create.${m.tool}` as 'create.edit')).slice(0, 60)}</span></span> : m.url ? <><img className={m.mime === 'image/png' ? 'clear-back' : undefined} src={m.poster ?? m.url} alt="" loading="lazy" />{m.kind === 'video' ? <span className="play"><Play size={16} fill="currentColor" aria-hidden="true" /></span> : null}</>
                  : <span className="state">{m.status === 'running' ? <><ThinkingArc label={t('create.running')} /></> : t('create.failed')}</span>}
              </button>
            </li>
          ))}
        </ul>
      ) : <Empty title={t('create.history_empty')} />}
      {media.items.some((m) => m.status === 'running') ? <p className="muted">{t('create.leave')}</p> : null}
      {media.hasNextPage ? <Button busy={media.isFetchingNextPage} onClick={() => void media.fetchNextPage()}>{t('common.load_more')}</Button> : null}
      {shown ? <Creation media={shown} onClose={() => setOpen(null)}
        onUse={shown.kind === 'image' ? () => { onUse(shown); setOpen(null); } : undefined}
        onVideo={onVideo && shown.tool !== 'subtitles' ? () => { onVideo(shown); setOpen(null); } : undefined} /> : null}
    </section>
  );
}

export function Creation({ media: m, onClose, onUse, onVideo }: { media: Media; onClose: () => void; onUse: (() => void) | undefined; onVideo: (() => void) | undefined }) {
  const { t, locale } = usePreferences();
  const toast = useToast();
  const api = useApi();
  const remove = useDeleteMedia();
  const [asking, setAsking] = useState(false);
  const save = async () => {
    try {
      const link = document.createElement('a');
      link.href = (await mediaLink(api, m.id, 'download')).url;
      link.click();
    } catch (e) {
      toast.error(e);
    }
  };
  const share = async () => {
    try {
      const { url } = await mediaLink(api, m.id, 'share');
      if (matchMedia('(pointer: coarse)').matches && navigator.share) await navigator.share({ url }).catch(() => undefined);
      else {
        await navigator.clipboard.writeText(url);
        toast.ok(t('create.shared'));
      }
    } catch (e) {
      toast.error(e);
    }
  };
  return (
    <Dialog wide title={t(`create.${m.tool}` as 'create.edit')} onClose={onClose}>
      {m.url && m.kind === 'audio' ? (typeof m.options.text === 'string' ? <p className="transcript" dir="auto">{m.options.text}</p> : <audio src={m.url} controls preload="metadata" aria-label={m.prompt || t(`create.${m.tool}` as 'create.edit')} />) : m.url && m.kind === 'video' ? <div className="creation"><video src={m.url} poster={m.poster ?? undefined} controls playsInline preload="metadata" aria-label={m.prompt || t(`create.${m.tool}` as 'create.edit')} /></div> : m.url ? <div className="creation"><img className={m.mime === 'image/png' ? 'clear-back' : undefined} src={m.url} alt={m.prompt} /></div>
        : m.status === 'running' ? <p role="status">{t('create.running')}</p> : <ErrorState error={{ code: m.error_code }} />}
      {m.prompt ? <p dir="auto">{m.prompt}</p> : null}
      <p className="tag">{formatMoment(m.created_at, locale)}
        {m.width && m.height ? <><br />{t('create.size', { width: m.width, height: m.height })}</> : null}
        {m.seconds ? <><br />{t('create.length', { count: Math.round(m.seconds) })}</> : null}
        {m.model ? <><br />{t('create.made_with', { model: `\u2066${m.model}\u2069` })}</> : null}</p>
      {m.url ? <p className="field-hint">{t('create.share_hint')}</p> : null}
      <footer className="dialog-actions">
        <Button variant="plain" icon={Trash2} onClick={() => setAsking(true)}>{t('common.delete')}</Button>
        {m.url && onUse ? <Button onClick={onUse}>{t('create.use')}</Button> : null}
        {m.url && onVideo ? <Button icon={Clapperboard} onClick={onVideo}>{t('create.use_video')}</Button> : null}
        {m.url ? <Button icon={Share2} onClick={() => void share()}>{t('create.share')}</Button> : null}
        {m.url ? <Button variant="primary" icon={Download} onClick={() => void save()}>{t('create.download')}</Button> : null}
      </footer>
      {asking ? <Confirm title={t('create.delete')} body={t('create.delete_body')} busy={remove.isPending} onClose={() => setAsking(false)}
        onConfirm={() => remove.mutate(m.id, { onSuccess: onClose, onError: toast.error })} /> : null}
    </Dialog>
  );
}
