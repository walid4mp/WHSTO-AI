import { router } from 'expo-router';
import { ActivityIndicator, Image, View } from 'react-native';
import { radius } from '@whsto/core';
import { useCapabilities } from '@whsto/core/react';
import { useAttachments } from '@/components/composer';
import { Camera, Image as Photo, X } from '@/components/icons';
import { Btn, Chip, Empty, IconBtn, Row, Screen } from '@/components/ui';
import { setPendingChat } from '@/lib/pending-chat';
import { pickImages, takePhoto } from '@/lib/pick';
import { useUi } from '@/lib/preferences';

const TASKS = ['describe', 'ocr', 'document', 'chart'] as const;
export default function Vision() {
  const { p, t } = useUi();
  const { data: can } = useCapabilities();
  const images = useAttachments();
  if (can && !can.vision) return <Screen back title={t('vision.title')}><Empty title={t('vision.unavailable')} /></Screen>;
  const waiting = !images.ready.length || images.uploading;
  const run = (content: string) => {
    setPendingChat({ content, attachments: images.ready, send: content !== '' });
    router.push('/chat');
  };
  return (
    <Screen back title={t('vision.title')} body={t('vision.body')}>
      <View style={{ alignItems: 'center', gap: 18, paddingVertical: 28, paddingHorizontal: 16, borderWidth: 2, borderStyle: 'dashed', borderColor: p.line, borderRadius: radius.xl }}>
        <Row style={{ justifyContent: 'center' }}>
          {images.items.map((x) => (
            <View key={x.key}>
              <Image accessibilityLabel={x.name} source={{ uri: x.preview ?? '' }} style={{ width: 104, height: 104, borderRadius: radius.lg, opacity: x.attachment ? 1 : 0.45 }} />
              {!x.attachment ? <ActivityIndicator color={p.violet} style={{ position: 'absolute', inset: 0 }} /> : null}
              <View style={{ position: 'absolute', top: 2, end: 2, borderRadius: radius.md, backgroundColor: p.bg }}><IconBtn label={t('chat.remove_file', { name: x.name })} icon={X} size={16} color="text" onPress={() => images.remove(x.key)} /></View>
            </View>
          ))}
        </Row>
        <Row style={{ justifyContent: 'center' }}>
          <Btn variant={images.items.length ? 'quiet' : 'primary'} icon={Photo} title={t('vision.upload')} onPress={() => void images.add(pickImages(8))} />
          <Btn icon={Camera} title={t('vision.camera')} onPress={() => void images.add(takePhoto())} />
        </Row>
      </View>
      <Row>
        {TASKS.map((x) => <Chip key={x} title={t(`vision.${x}`)} disabled={waiting} onPress={() => run(t(`vision.${x}_prompt`))} />)}
        <Chip title={t('vision.ask')} disabled={waiting} onPress={() => run('')} />
      </Row>
    </Screen>
  );
}
