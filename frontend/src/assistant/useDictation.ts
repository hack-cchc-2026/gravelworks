import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

/**
 * Voice input with the browser's Web Speech API (no package). Only what this hook uses is typed:
 * the API is prefixed in Chromium and Safari and missing in Firefox.
 */
type RecognitionResult = { isFinal: boolean; 0: { transcript: string } };
type RecognitionEvent = { resultIndex: number; results: ArrayLike<RecognitionResult> };
type RecognitionErrorEvent = { error: string };

export type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: RecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

type RecognitionConstructor = new () => Recognition;

function recognitionConstructor(): RecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const speech = window as unknown as {
    SpeechRecognition?: RecognitionConstructor;
    webkitSpeechRecognition?: RecognitionConstructor;
  };
  return speech.SpeechRecognition ?? speech.webkitSpeechRecognition ?? null;
}

export const DICTATION_TEXTS = {
  notAllowed: 'Permite el micrófono para dictar.',
  noSpeech: 'No se escuchó nada. Intenta de nuevo.',
  network: 'Sin conexión para dictar. Intenta de nuevo.',
  noMicrophone: 'No encontramos un micrófono.',
  failed: 'No se pudo dictar. Intenta de nuevo.',
} as const;

/** The notice for an error code of the API. The browser's own message is never shown. */
export function dictationErrorText(code: string): string {
  if (code === 'not-allowed' || code === 'service-not-allowed') return DICTATION_TEXTS.notAllowed;
  if (code === 'no-speech') return DICTATION_TEXTS.noSpeech;
  if (code === 'network') return DICTATION_TEXTS.network;
  if (code === 'audio-capture') return DICTATION_TEXTS.noMicrophone;
  return DICTATION_TEXTS.failed;
}

/** Adds dictated text after what is already typed, with one space between them. */
export function appendDictated(draft: string, text: string): string {
  if (!text) return draft;
  if (!draft || /\s$/.test(draft)) return draft + text;
  return `${draft} ${text}`;
}

export type Dictation = {
  /** `false` where the browser has no speech recognition: the button is not shown. */
  supported: boolean;
  listening: boolean;
  /** What is being heard and is not final yet, to show in the box. */
  interim: string;
  /** Short notice chosen by the error code, or `null`. */
  error: string | null;
  toggle: () => void;
  /** Stops listening and keeps what was heard. */
  stop: () => void;
  /** Stops listening and drops what is still pending (on send, on closing the panel). */
  cancel: () => void;
  clearError: () => void;
};

/**
 * One utterance at a time, in Chilean Spanish. Final text goes to `onFinal`; it never sends anything.
 * It ends by itself after a pause, with a second toggle, `stop` or `cancel`.
 */
export function useDictation(onFinal: (text: string) => void): Dictation {
  const Constructor = recognitionConstructor();
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [error, setError] = useState<string | null>(null);
  const current = useRef<Recognition | null>(null);
  const onFinalRef = useRef(onFinal);

  useLayoutEffect(() => {
    onFinalRef.current = onFinal;
  });

  const finish = useCallback((recognition: Recognition) => {
    if (current.current !== recognition) return;
    current.current = null;
    setListening(false);
    setInterim('');
  }, []);

  const start = useCallback(() => {
    if (!Constructor || current.current) return;
    setError(null);
    const recognition = new Constructor();
    recognition.lang = 'es-CL';
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;
    recognition.onresult = (event) => {
      let final = '';
      let pending = '';
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        if (result.isFinal) final += result[0].transcript;
        else pending += result[0].transcript;
      }
      if (final.trim()) onFinalRef.current(final.trim());
      setInterim(pending.trim());
    };
    recognition.onerror = (event) => {
      // `aborted` is our own cancel, not a failure.
      if (event.error === 'aborted') return;
      setError(dictationErrorText(event.error));
    };
    recognition.onend = () => finish(recognition);
    current.current = recognition;
    setListening(true);
    setInterim('');
    try {
      recognition.start();
    } catch (cause) {
      console.error('Dictation did not start', cause);
      finish(recognition);
      setError(DICTATION_TEXTS.failed);
    }
  }, [Constructor, finish]);

  const stop = useCallback(() => {
    current.current?.stop();
  }, []);

  const cancel = useCallback(() => {
    const recognition = current.current;
    if (!recognition) return;
    recognition.onresult = null;
    recognition.abort();
    finish(recognition);
  }, [finish]);

  const toggle = useCallback(() => {
    if (current.current) stop();
    else start();
  }, [start, stop]);

  const clearError = useCallback(() => setError(null), []);

  // Leaving the editor must not leave the microphone open.
  useEffect(
    () => () => {
      const recognition = current.current;
      current.current = null;
      if (recognition) {
        recognition.onresult = null;
        recognition.onend = null;
        recognition.abort();
      }
    },
    [],
  );

  return { supported: Constructor !== null, listening, interim, error, toggle, stop, cancel, clearError };
}
