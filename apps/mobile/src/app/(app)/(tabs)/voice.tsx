import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { errorKey } from '@whsto/core';
import { useApi, useCapabilities, useChat } from '@whsto/core/react';
import { react } from '@whsto/mascot/states';
import { VoiceArc, type VoiceState } from '@/components/arc';
import { Mic, MicOff, PhoneOff, Send, SkipForward } from '@/components/icons';
import { MascotView } from '@/components/mascot';
import { messageError } from '@/components/message';
import { useReactionSound } from '@/components/reactions';
import { Btn, Empty, Row, Screen, Surface, Txt } from '@/components/ui';
import { MicrophoneDenied, transcribe, useRecorder, useSpeaker } from '@/lib/audio';
import { gated } from '@/components/platform';
import { timezone, useUi } from '@/lib/preferences';

const LOOPS = { idle: 'idle', listening: 'listen', processing: 'think', speaking: 'speak' } as const;

function Voice() {
  const { t, locale } = useUi();
  const { data: can } = useCapabilities();
  const api = useApi();
  const chat = useChat({ conversationId: null, locale, timezone: timezone(), onReaction: react });
  const recorder = useRecorder();
  const speaker = useSpeaker(api, can?.tts ?? false, locale);
  const [state, setState] = useState<VoiceState>('idle');
  const [muted, setMuted] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  useReactionSound({ quiet: true, hush: state === 'listening' });
  const active = useRef(false);
  useEffect(() => () => { active.current = false; }, []);

  const start = async () => {
    active.current = true;
    setProblem(null);
    const on = () => active.current;
    try {
      while (on()) {
        setState('listening');
        const recording = await recorder.record({ untilSilence: true });
        if (!recording || !on()) break;
        if (!recording.heard) {
          setProblem(t('voice.no_speech'));
          break;
        }
        setState('processing');
        const text = await transcribe(api, recording.file);
        if (!on()) break;
        if (!text.trim()) continue;
        const answer = await chat.send({ content: text, voice: true });
        if (answer === null || !on()) break;
        setState('speaking');
        await speaker.speak(answer);
      }
    } catch (e) {
      setProblem(e instanceof MicrophoneDenied ? t('voice.denied') : t(errorKey(e)));
    }
    active.current = false;
    setState('idle');
  };
  const end = () => {
    active.current = false;
    recorder.cancel();
    speaker.stop();
    chat.stop();
    setState('idle');
  };
  const mute = () => {
    recorder.setMuted(!muted);
    setMuted(!muted);
  };
  if (can && !can.stt) return <Screen title={t('nav.voice')}><Empty title={t('voice.unavailable_title')} body={t('voice.unavailable_body')} /></Screen>;
  const failure = messageError(chat.messages.at(-1));
  const note = problem ?? (failure ? t(failure) : null);
  return (
    <Screen>
      <View style={{ gap: 20, paddingTop: 24 }}>
        <MascotView state={note ? 'sad' : LOOPS[state]} height={220} />
        <VoiceArc state={state} level={recorder.level} />
        <Txt v="title" accessibilityRole="header" accessibilityLiveRegion="polite" style={{ textAlign: 'center' }}>{state === 'idle' ? t('voice.title') : state === 'listening' && muted ? t('voice.muted') : t(`voice.${state}`)}</Txt>
        {note ? <Txt c="danger" style={{ textAlign: 'center' }}>{note}</Txt> : null}
        <Row style={{ justifyContent: 'center' }}>
          {state === 'idle' ? <Btn variant="primary" icon={Mic} title={t('voice.start')} disabled={!can} onPress={() => void start()} /> : (
            <>
              <Btn icon={muted ? MicOff : Mic} title={t(muted ? 'voice.unmute' : 'voice.mute')} onPress={mute} />
              {state === 'listening' ? <Btn icon={Send} title={t('voice.finish')} disabled={muted} onPress={recorder.finish} /> : null}
              {state === 'speaking' ? <Btn icon={SkipForward} title={t('chat.stop_reading')} onPress={speaker.stop} /> : null}
              <Btn variant="danger" icon={PhoneOff} title={t('voice.end')} onPress={end} />
            </>
          )}
        </Row>
        {can && !can.tts ? <Txt c="muted" style={{ textAlign: 'center' }}>{t('voice.device_voice')}</Txt> : null}
      </View>
      {chat.messages.length ? (
        <Surface>
          <Txt v="lead" w={600}>{t('voice.transcript')}</Txt>
          {chat.messages.filter((m) => m.content).map((m) => <View key={m.id}><Txt v="caption" c="muted">{m.role === 'user' ? t('chat.you') : 'WHSTO AI'}</Txt><Txt selectable>{m.content}</Txt></View>)}
        </Surface>
      ) : null}
    </Screen>
  );
}

export default gated('voice', Voice);
