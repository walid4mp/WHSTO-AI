'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { speakable, type Api, type Locale } from '@whsto/core';
import { uploadForm } from '@whsto/core/react';

const SPEECH_LEVEL = 0.045;
const SILENCE_MS = 1500;
const MAX_MS = 120_000;

export interface Recording { blob: Blob; heard: boolean }

/** Microphone recording with a live level, and an optional automatic stop after silence. */
export function useRecorder() {
  const [recording, setRecording] = useState(false);
  const level = useRef(0);
  const muted = useRef(false);
  const current = useRef<{ finish: () => void; cancel: () => void; stream: MediaStream } | null>(null);

  const record = useCallback(async (options: { untilSilence: boolean }): Promise<Recording | null> => {
    // Rejects with NotAllowedError when the user declines.
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    const audio = new AudioContext();
    const analyser = audio.createAnalyser();
    audio.createMediaStreamSource(stream).connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    const recorder = new MediaRecorder(stream);
    const chunks: Blob[] = [];
    let heard = false;
    let cancelled = false;
    let quietSince = performance.now();
    const startedAt = quietSince;
    recorder.ondataavailable = (e) => chunks.push(e.data);
    setRecording(true);
    return new Promise((resolve) => {
      const finish = () => { if (recorder.state !== 'inactive') recorder.stop(); };
      const timer = setInterval(() => {
        analyser.getFloatTimeDomainData(samples);
        const value = muted.current ? 0 : Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length);
        level.current = level.current * 0.6 + Math.min(1, value * 6) * 0.4;
        const now = performance.now();
        if (value > SPEECH_LEVEL) {
          heard = true;
          quietSince = now;
        }
        if ((options.untilSilence && heard && now - quietSince > SILENCE_MS) || now - startedAt > MAX_MS) finish();
      }, 50);
      recorder.onstop = () => {
        clearInterval(timer);
        level.current = 0;
        current.current = null;
        stream.getTracks().forEach((track) => track.stop());
        void audio.close();
        setRecording(false);
        resolve(cancelled ? null : { blob: new Blob(chunks, { type: recorder.mimeType }), heard });
      };
      current.current = { finish, stream, cancel: () => { cancelled = true; finish(); } };
      if (muted.current) stream.getAudioTracks().forEach((track) => { track.enabled = false; });
      recorder.start(250);
    });
  }, []);

  const finish = useCallback(() => current.current?.finish(), []);
  const cancel = useCallback(() => current.current?.cancel(), []);
  const setMuted = useCallback((value: boolean) => {
    muted.current = value;
    current.current?.stream.getAudioTracks().forEach((track) => { track.enabled = !value; });
  }, []);
  useEffect(() => cancel, [cancel]);
  return { record, finish, cancel, setMuted, recording, level };
}

export const transcribe = async (api: Api, blob: Blob) =>
  (await api.post<{ text: string }>('/v1/voice/transcribe', uploadForm(blob, 'audio'))).text;

const SPEECH_LANG: Record<Locale, string> = { ar: 'ar-SA', en: 'en-US', fr: 'fr-FR' };
const scriptLocale = (text: string, fallback: Locale): Locale =>
  /[\u0600-\u06FF]/.test(text) ? 'ar' : fallback === 'ar' ? 'en' : fallback;

/** Text for the device's own voice. */
export function speechFor(text: string, locale: Locale): SpeechSynthesisUtterance {
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = SPEECH_LANG[scriptLocale(text, locale)];
  return utterance;
}

/** Reads text aloud with the server's voice, or the device's own when none is connected. */
export function useSpeaker(api: Api, serverVoice: boolean, locale: Locale) {
  const [speaking, setSpeaking] = useState(false);
  const stopCurrent = useRef<(() => void) | null>(null);
  const stop = useCallback(() => stopCurrent.current?.(), []);

  const speak = useCallback(async (markdown: string): Promise<void> => {
    stopCurrent.current?.();
    const text = speakable(markdown);
    if (!text) return;
    setSpeaking(true);
    const abort = new AbortController();
    let done = () => {};
    const ended = new Promise<void>((resolve) => { done = resolve; });
    stopCurrent.current = () => {
      abort.abort();
      done();
    };
    try {
      if (serverVoice) {
        const response = await api.raw('POST', '/v1/voice/speak', { text }, abort.signal);
        const url = URL.createObjectURL(await response.blob());
        const player = new Audio(url);
        player.onended = player.onerror = () => done();
        if (!abort.signal.aborted) await player.play();
        await ended;
        player.pause();
        URL.revokeObjectURL(url);
      } else if ('speechSynthesis' in window) {
        const utterance = speechFor(text, locale);
        utterance.onend = utterance.onerror = () => done();
        speechSynthesis.cancel();
        speechSynthesis.speak(utterance);
        await ended;
        speechSynthesis.cancel();
      }
    } catch (error) {
      if (!abort.signal.aborted) throw error;
    } finally {
      setSpeaking(false);
    }
  }, [api, serverVoice, locale]);
  useEffect(() => stop, [stop]);
  return { speak, stop, speaking };
}
