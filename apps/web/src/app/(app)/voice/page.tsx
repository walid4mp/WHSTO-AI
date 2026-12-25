'use client';
import { Mic, MicOff, PhoneOff, Send, SkipForward } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { errorKey } from '@whsto/core';
import { useApi, useCapabilities, useChat } from '@whsto/core/react';
import { react } from '@whsto/mascot/states';
import { VoiceArc, type VoiceState } from '@/components/arc';
import { MascotStage } from '@/components/mascot';
import { useReactionSound } from '@/components/reactions';
import { Button, Empty, PageHeader } from '@/components/ui';
import { transcribe, useRecorder, useSpeaker } from '@/lib/audio';
import { timezone, usePreferences } from '@/lib/preferences';

const LOOPS = { idle: 'idle', listening: 'listen', processing: 'think', speaking: 'speak' } as const;

export default function VoicePage() {
  const { t, locale } = usePreferences();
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
        const text = await transcribe(api, recording.blob);
        if (!on()) break;
        if (!text.trim()) continue;
        const answer = await chat.send({ content: text, voice: true });
        if (answer === null || !on()) break;
        setState('speaking');
        await speaker.speak(answer);
      }
    } catch (e) {
      setProblem(e instanceof DOMException ? t('voice.denied') : t(errorKey(e)));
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

  if (can && !can.stt) return <div className="content"><PageHeader title={t('nav.voice')} /><Empty title={t('voice.unavailable_title')} body={t('voice.unavailable_body')} /></div>;
  const failed = chat.messages.at(-1)?.status === 'error' ? t(errorKey({ code: chat.messages.at(-1)!.error_code ?? '' })) : null;
  return (
    <div className="content">
      <section className="voice">
        <MascotStage className="mascot-voice" mouth={speaker.mouth} state={problem ?? failed ? 'sad' : LOOPS[state]} />
        <VoiceArc state={state} level={recorder.level} />
        <h1 aria-live="polite">{state === 'idle' ? t('voice.title') : state === 'listening' && muted ? t('voice.muted') : t(`voice.${state}`)}</h1>
        {problem ?? failed ? <p className="field-error" role="alert">{problem ?? failed}</p> : null}
        <div className="row" style={{ justifyContent: 'center' }}>
          {state === 'idle' ? <Button variant="primary" icon={Mic} disabled={!can} onClick={() => void start()}>{t('voice.start')}</Button> : (
            <>
              <Button icon={muted ? MicOff : Mic} aria-pressed={muted} onClick={mute}>{t(muted ? 'voice.unmute' : 'voice.mute')}</Button>
              {state === 'listening' ? <Button icon={Send} disabled={muted} onClick={recorder.finish}>{t('voice.finish')}</Button> : null}
              {state === 'speaking' ? <Button icon={SkipForward} onClick={speaker.stop}>{t('chat.stop_reading')}</Button> : null}
              <Button variant="danger" icon={PhoneOff} onClick={end}>{t('voice.end')}</Button>
            </>
          )}
        </div>
        {can && !can.tts ? <p className="muted">{t('voice.device_voice')}</p> : null}
      </section>
      {chat.messages.length ? (
        <section className="surface transcript" aria-label={t('voice.transcript')}>
          <h2>{t('voice.transcript')}</h2>
          {chat.messages.filter((m) => m.content).map((m) => <div key={m.id}><b>{m.role === 'user' ? t('chat.you') : 'WHSTO AI'}</b><p style={{ whiteSpace: 'pre-wrap' }}>{m.content}</p></div>)}
        </section>
      ) : null}
    </div>
  );
}
