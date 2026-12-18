import type { Recognition } from '../assistant/useDictation';

/** A stand-in for the browser's SpeechRecognition, driven by the test. Test-only. */
export class FakeRecognition implements Recognition {
  static instances: FakeRecognition[] = [];

  lang = '';
  interimResults = false;
  continuous = true;
  maxAlternatives = 0;
  onresult: Recognition['onresult'] = null;
  onerror: Recognition['onerror'] = null;
  onend: Recognition['onend'] = null;
  started = false;
  stopped = false;
  aborted = false;

  constructor() {
    FakeRecognition.instances.push(this);
  }

  static latest(): FakeRecognition {
    const latest = FakeRecognition.instances.at(-1);
    if (!latest) throw new Error('No recognition was created');
    return latest;
  }

  start() {
    this.started = true;
  }

  /** Like the browser: what was pending becomes final, then it ends. */
  stop() {
    this.stopped = true;
    this.onend?.();
  }

  abort() {
    this.aborted = true;
    this.onerror?.({ error: 'aborted' });
    this.onend?.();
  }

  hear(transcript: string, isFinal: boolean) {
    this.onresult?.({ resultIndex: 0, results: [{ isFinal, 0: { transcript } }] });
  }

  fail(error: string) {
    this.onerror?.({ error });
    this.onend?.();
  }
}

type SpeechWindow = { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };

/** Installs the fake (prefixed, as in Chrome) and returns the undo. */
export function installFakeSpeech(): () => void {
  FakeRecognition.instances = [];
  const speechWindow = window as unknown as SpeechWindow;
  speechWindow.webkitSpeechRecognition = FakeRecognition;
  return () => {
    delete speechWindow.webkitSpeechRecognition;
    delete speechWindow.SpeechRecognition;
  };
}
