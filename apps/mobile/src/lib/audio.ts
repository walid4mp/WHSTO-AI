import {
  createAudioPlayer, RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder,
} from 'expo-audio';
import { File, Paths } from 'expo-file-system';
import * as Speech from 'expo-speech';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { RELATIVES, speakable, voiceFor, type Api, type FamilyId, type Locale, type ReactionId } from '@whsto/core';
import { uploadForm, type Upload } from '@whsto/core/react';
import { useLook } from './character';
import { toUpload } from './pick';

const SPEECH_DB = -32;
const SILENCE_MS = 1500;
const MAX_MS = 120_000;
export class MicrophoneDenied extends Error {}
export interface Recording { file: Upload; heard: boolean }

/** Microphone recording with a live level, and an optional automatic stop after silence. */
export function useRecorder() {
  const recorder = useAudioRecorder({ ...RecordingPresets.HIGH_QUALITY, numberOfChannels: 1, bitRate: 64_000, isMeteringEnabled: true });
  const [recording, setRecording] = useState(false);
  const level = useRef(0);
  const muted = useRef(false);
  const current = useRef<{ finish: (cancelled: boolean) => void } | null>(null);

  const record = useCallback(async (options: { untilSilence: boolean }): Promise<Recording | null> => {
    const { granted } = await requestRecordingPermissionsAsync();
    if (!granted) throw new MicrophoneDenied();
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await recorder.prepareToRecordAsync();
    recorder.record();
    if (muted.current) recorder.pause();
    setRecording(true);
    let heard = false;
    let quietSince = Date.now();
    const startedAt = quietSince;
    return new Promise((resolve, reject) => {
      const finish = async (cancelled: boolean) => {
        if (!current.current) return;
        current.current = null;
        clearInterval(timer);
        level.current = 0;
        setRecording(false);
        try {
          await recorder.stop();
          await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
          if (cancelled || !recorder.uri) return resolve(null);
          resolve({ heard, file: await toUpload(recorder.uri, 'audio.m4a', 'audio/mp4') });
        } catch (e) {
          reject(e as Error);
        }
      };
      const timer = setInterval(() => {
        // Without a meter (some browsers) treat sound as present; the user ends the turn by hand.
        const db = muted.current ? -160 : (recorder.getStatus().metering ?? SPEECH_DB + 1);
        level.current = level.current * 0.5 + Math.min(1, Math.max(0, (db + 50) / 45)) * 0.5;
        const now = Date.now();
        if (db > SPEECH_DB) {
          heard = true;
          quietSince = now;
        }
        if ((options.untilSilence && heard && now - quietSince > SILENCE_MS) || now - startedAt > MAX_MS) void finish(false);
      }, 80);
      current.current = { finish: (cancelled) => void finish(cancelled) };
    });
  }, [recorder]);

  const finish = useCallback(() => current.current?.finish(false), []);
  const cancel = useCallback(() => current.current?.finish(true), []);
  const setMuted = useCallback((value: boolean) => {
    muted.current = value;
    if (!current.current) return;
    if (value) recorder.pause();
    else recorder.record();
  }, [recorder]);
  useEffect(() => cancel, [cancel]);
  return { record, finish, cancel, setMuted, recording, level };
}

export const transcribe = async (api: Api, file: Upload) =>
  (await api.post<{ text: string }>('/v1/voice/transcribe', uploadForm(file, 'audio'))).text;

const LANGUAGE: Record<Locale, string> = { ar: 'ar-SA', en: 'en-US', fr: 'fr-FR' };
export const speechLanguage = (locale: Locale) => LANGUAGE[locale];

export interface Manner { who?: FamilyId; mood?: ReactionId | null }
/** Reads text aloud with the server's voice, or the device's own when none is connected. */
export function useSpeaker(api: Api, serverVoice: boolean, locale: Locale) {
  const [speaking, setSpeaking] = useState(false);
  const stopCurrent = useRef<(() => void) | null>(null);
  const look = useLook();
  const stop = useCallback(() => stopCurrent.current?.(), []);

  const speak = useCallback(async (markdown: string, { who = 'whsto', mood = null }: Manner = {}): Promise<void> => {
    stopCurrent.current?.();
    const text = speakable(markdown);
    if (!text) return;
    setSpeaking(true);
    const abort = new AbortController();
    let done = () => {};
    const ended = new Promise<void>((resolve) => { done = resolve; });
    stopCurrent.current = () => {
      abort.abort();
      void Speech.stop();
      done();
    };
    try {
      if (serverVoice && Platform.OS !== 'web') {
        const response = await api.raw('POST', '/v1/voice/speak', { text, ...(who === 'whsto' ? {} : { who }), ...(mood ? { mood } : {}) }, abort.signal);
        const file = new File(Paths.cache, `speech-${Date.now()}.${response.headers.get('content-type')?.includes('wav') ? 'wav' : 'mp3'}`);
        file.write(new Uint8Array(await response.arrayBuffer()));
        const player = createAudioPlayer(file.uri);
        player.addListener('playbackStatusUpdate', (status) => { if (status.didJustFinish) done(); });
        if (!abort.signal.aborted) player.play();
        await ended;
        player.remove();
        file.delete();
      } else {
        const language = /[\u0600-\u06FF]/.test(text) ? LANGUAGE.ar : locale === 'ar' ? LANGUAGE.en : LANGUAGE[locale];
        const { pitch, speed } = voiceFor(who === 'whsto' ? look : RELATIVES[who], mood);
        Speech.speak(text.slice(0, Speech.maxSpeechInputLength), { language, pitch, rate: speed, onDone: () => done(), onStopped: () => done(), onError: () => done() });
        await ended;
      }
    } catch (error) {
      if (!abort.signal.aborted) throw error;
    } finally {
      setSpeaking(false);
    }
  }, [api, serverVoice, locale, look]);
  useEffect(() => stop, [stop]);
  return { speak, stop, speaking };
}
