import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeRecognition, installFakeSpeech } from '../test/fakeSpeech';
import { appendDictated, dictationErrorText, useDictation } from './useDictation';

describe('useDictation', () => {
  let uninstall: () => void = () => {};
  beforeEach(() => {
    uninstall = installFakeSpeech();
  });
  afterEach(() => uninstall());

  it('listens in Chilean Spanish, one utterance with interim results', () => {
    const { result } = renderHook(() => useDictation(vi.fn()));
    expect(result.current.supported).toBe(true);
    act(() => result.current.toggle());

    const recognition = FakeRecognition.latest();
    expect(recognition).toMatchObject({ lang: 'es-CL', interimResults: true, continuous: false, started: true });
    expect(result.current.listening).toBe(true);
  });

  it('shows what is being heard and hands over the final text', () => {
    const onFinal = vi.fn();
    const { result } = renderHook(() => useDictation(onFinal));
    act(() => result.current.toggle());
    const recognition = FakeRecognition.latest();

    act(() => recognition.hear('mide los', false));
    expect(result.current.interim).toBe('mide los');
    expect(onFinal).not.toHaveBeenCalled();

    act(() => recognition.hear(' mide los muros ', true));
    expect(onFinal).toHaveBeenCalledWith('mide los muros');
    expect(result.current.interim).toBe('');
  });

  it('stops with a second toggle, and ends by itself', () => {
    const { result } = renderHook(() => useDictation(vi.fn()));
    act(() => result.current.toggle());
    act(() => result.current.toggle());
    expect(FakeRecognition.latest().stopped).toBe(true);
    expect(result.current.listening).toBe(false);

    act(() => result.current.toggle());
    act(() => FakeRecognition.latest().onend?.());
    expect(result.current.listening).toBe(false);
  });

  it('cancel drops what is pending, without an error', () => {
    const onFinal = vi.fn();
    const { result } = renderHook(() => useDictation(onFinal));
    act(() => result.current.toggle());
    act(() => FakeRecognition.latest().hear('a medias', false));
    act(() => result.current.cancel());

    expect(FakeRecognition.latest().aborted).toBe(true);
    expect(result.current).toMatchObject({ listening: false, interim: '', error: null });
    expect(onFinal).not.toHaveBeenCalled();
  });

  it('turns an error code into a short notice, never the raw one', () => {
    const { result } = renderHook(() => useDictation(vi.fn()));
    act(() => result.current.toggle());
    act(() => FakeRecognition.latest().fail('not-allowed'));
    expect(result.current.error).toBe('Permite el micrófono para dictar.');
    expect(result.current.listening).toBe(false);

    act(() => result.current.toggle());
    expect(result.current.error).toBeNull();
  });

  it('turns the microphone off when it unmounts', () => {
    const { result, unmount } = renderHook(() => useDictation(vi.fn()));
    act(() => result.current.toggle());
    unmount();
    expect(FakeRecognition.latest().aborted).toBe(true);
  });

  it('is not supported without the API', () => {
    uninstall();
    const { result } = renderHook(() => useDictation(vi.fn()));
    expect(result.current.supported).toBe(false);
    act(() => result.current.toggle());
    expect(result.current.listening).toBe(false);
  });
});

describe('dictation helpers', () => {
  it('maps every error code to a Spanish notice', () => {
    expect(dictationErrorText('no-speech')).toBe('No se escuchó nada. Intenta de nuevo.');
    expect(dictationErrorText('network')).toBe('Sin conexión para dictar. Intenta de nuevo.');
    expect(dictationErrorText('service-not-allowed')).toBe('Permite el micrófono para dictar.');
    expect(dictationErrorText('audio-capture')).toBe('No encontramos un micrófono.');
    expect(dictationErrorText('something-new')).toBe('No se pudo dictar. Intenta de nuevo.');
  });

  it('appends after the typed text with one space', () => {
    expect(appendDictated('', 'hola')).toBe('hola');
    expect(appendDictated('Mide', 'los muros')).toBe('Mide los muros');
    expect(appendDictated('Mide ', 'los muros')).toBe('Mide los muros');
    expect(appendDictated('Mide', '')).toBe('Mide');
  });
});
