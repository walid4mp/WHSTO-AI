import { Image } from 'react-native';
import { useRef, useState } from 'react';
import { ActivityIndicator, TextInput, View } from 'react-native';
import { MODES, radius, uuid, type Attachment } from '@whsto/core';
import { useApi, useCapabilities, useUploadFile, type SendInput } from '@whsto/core/react';
import { MicrophoneDenied, transcribe, useRecorder } from '@/lib/audio';
import { pickFiles, pickImages, takePhoto, type Picked } from '@/lib/pick';
import { useUi } from '@/lib/preferences';
import { ArrowUp, Camera, Check, FileText, Gauge, Globe, Image as Photo, Mic, Paperclip, SmilePlus, Square, X } from './icons';
import { Btn, fontFor, IconBtn, inputDirection, Item, Sheet, Txt, useToast } from './ui';
import { ReactionSheet } from './reactions';
import { Solid } from './tap';

const MAX_ATTACHMENTS = 8;
interface Pending { key: string; name: string; preview: string | null; attachment: Attachment | null }

export function useAttachments(initial: Attachment[] = []) {
  const { t } = useUi();
  const toast = useToast();
  const upload = useUploadFile();
  const [items, setItems] = useState<Pending[]>(() => initial.map((a) => ({ key: a.id, name: a.name, preview: a.url ?? null, attachment: a })));
  const count = useRef(items.length);
  const remove = (key: string) => {
    count.current--;
    setItems((list) => list.filter((x) => x.key !== key));
  };
  const add = async (pick: Promise<Picked[] | null>) => {
    try {
      const picked = await pick;
      if (!picked) return toast.notice(t('vision.camera_denied'));
      await Promise.all(picked.slice(0, MAX_ATTACHMENTS - count.current).map(async (file) => {
        count.current++;
        const key = uuid();
        setItems((list) => [...list, { key, name: file.name, preview: file.preview, attachment: null }]);
        try {
          const attachment = await upload.mutateAsync(file.upload);
          setItems((list) => list.map((x) => (x.key === key ? { ...x, attachment: { ...attachment, url: file.preview } } : x)));
        } catch (e) {
          toast.error(e);
          remove(key);
        }
      }));
    } catch (e) {
      toast.error(e);
    }
  };
  const clear = () => {
    count.current = 0;
    setItems([]);
  };
  return { items, add, remove, clear, uploading: items.some((x) => !x.attachment), ready: items.flatMap((x) => (x.attachment ? [x.attachment] : [])) };
}

type Attachments = ReturnType<typeof useAttachments>;
export function AttachmentList({ files }: { files: Attachments }) {
  const { p, t } = useUi();
  if (!files.items.length) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: 4 }}>
      {files.items.map((x) => (
        <View key={x.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, maxWidth: 240, paddingStart: 10, borderRadius: radius.md, backgroundColor: p.raised }}>
          {!x.attachment ? <ActivityIndicator accessibilityLabel={t('files.uploading', { name: x.name })} color={p.violet} /> : x.preview ? <Image source={{ uri: x.preview }} style={{ width: 34, height: 34, borderRadius: radius.sm }} /> : <FileText size={18} color={p.muted} />}
          <Txt numberOfLines={1} style={{ flexShrink: 1, fontSize: 14 }}>{x.name}</Txt>
          <IconBtn label={t('chat.remove_file', { name: x.name })} icon={X} size={16} onPress={() => files.remove(x.key)} />
        </View>
      ))}
    </View>
  );
}

export function Composer({ onSend, busy = false, onStop, large, placeholder, initial }: {
  onSend: (input: SendInput) => void; busy?: boolean; onStop?: () => void; large?: boolean; placeholder: string; initial?: SendInput | null;
}) {
  const { p, t, locale, rtl, mode, setMode } = useUi();
  const toast = useToast();
  const api = useApi();
  const { data: can } = useCapabilities();
  const files = useAttachments(initial?.attachments);
  const [text, setText] = useState(initial?.content ?? '');
  const [search, setSearch] = useState(initial?.search ?? false);
  const [choosing, setChoosing] = useState(false);
  const [pacing, setPacing] = useState(false);
  const [reacting, setReacting] = useState(false);
  const [focused, setFocused] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const recorder = useRecorder();
  const ready = !busy && !files.uploading && (text.trim().length > 0 || files.ready.length > 0);

  const submit = () => {
    if (!ready) return;
    onSend({ content: text.trim(), attachments: files.ready, search, mode });
    setText('');
    files.clear();
  };
  const dictate = async () => {
    if (recorder.recording) return recorder.finish();
    try {
      const recording = await recorder.record({ untilSilence: false });
      if (!recording) return;
      setTranscribing(true);
      const spoken = await transcribe(api, recording.file);
      setText((current) => (current ? `${current} ${spoken}` : spoken));
    } catch (e) {
      if (e instanceof MicrophoneDenied) toast.notice(t('voice.denied'));
      else toast.error(e);
    } finally {
      setTranscribing(false);
    }
  };
  // The sheet must be gone before iOS can show a system picker on top.
  const choose = (pick: () => Promise<Picked[] | null>) => () => {
    setChoosing(false);
    setTimeout(() => void files.add(pick()), 400);
  };
  return (
    <Solid style={{ borderWidth: 1, borderColor: focused ? p.violet : p.line, borderRadius: 24, backgroundColor: p.surface, padding: 8 }}>
      <AttachmentList files={files} />
      <TextInput
        multiline value={text} onChangeText={setText} placeholder={placeholder} accessibilityLabel={placeholder} placeholderTextColor={p.muted} selectionColor={p.violet} maxLength={32_000}
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        style={{ minHeight: large ? 72 : 44, maxHeight: 180, paddingHorizontal: 10, paddingVertical: 9, color: p.text, fontSize: large ? 18 : 16, fontFamily: fontFor(text || (locale === 'ar' ? 'ا' : '')), textAlignVertical: 'top', textAlign: rtl ? 'right' : 'left', writingDirection: inputDirection(text, rtl), outlineWidth: 0 }}
      />
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <IconBtn label={t('chat.attach')} icon={Paperclip} onPress={() => setChoosing(true)} />
        <IconBtn label={t('reaction.open')} icon={SmilePlus} disabled={busy} onPress={() => setReacting(true)} />
        <IconBtn label={`${t('mode.title')}: ${t(`mode.${mode}`)}`} icon={Gauge} on={mode !== 'balanced'} onPress={() => setPacing(true)} />
        {can?.search ? <IconBtn label={t('chat.web')} icon={Globe} on={search} onPress={() => setSearch(!search)} /> : null}
        <View style={{ flex: 1 }} />
        {can?.stt ? (transcribing ? <ActivityIndicator color={p.violet} style={{ width: 42 }} />
          : <IconBtn label={t(recorder.recording ? 'chat.dictate_stop' : 'chat.dictate')} icon={recorder.recording ? Square : Mic} color={recorder.recording ? 'danger' : 'muted'} onPress={() => void dictate()} />) : null}
        <View style={{ width: 6 }} />
        {busy && onStop ? <IconBtn solid label={t('common.stop')} icon={Square} onPress={onStop} /> : <IconBtn solid label={t('common.send')} icon={ArrowUp} disabled={!ready} onPress={submit} />}
      </View>
      {pacing ? (
        <Sheet title={t('mode.title')} onClose={() => setPacing(false)}>
          <View>
            {MODES.filter((m) => m !== 'research' || can?.search).map((m, i, all) => (
              <Item key={m} last={i === all.length - 1} label={t(`mode.${m}`)} onPress={() => { setMode(m); setPacing(false); }}>
                <View style={{ flex: 1 }}><Txt w={600}>{t(`mode.${m}`)}</Txt><Txt v="caption" c="muted">{t(`mode.${m}_hint`)}</Txt></View>
                {m === mode ? <Check size={20} color={p.violet} /> : null}
              </Item>
            ))}
          </View>
        </Sheet>
      ) : null}
      {reacting ? <ReactionSheet onClose={() => setReacting(false)} onPick={(emoji) => onSend({ content: emoji })} /> : null}
      {choosing ? (
        <Sheet title={t('chat.attach')} onClose={() => setChoosing(false)}>
          {can?.vision ? <Btn icon={Photo} title={t('chat.attach_photo')} onPress={choose(() => pickImages(MAX_ATTACHMENTS))} /> : null}
          {can?.vision ? <Btn icon={Camera} title={t('chat.attach_camera')} onPress={choose(takePhoto)} /> : null}
          <Btn icon={FileText} title={t('chat.attach_file')} onPress={choose(() => pickFiles())} />
        </Sheet>
      ) : null}
    </Solid>
  );
}
