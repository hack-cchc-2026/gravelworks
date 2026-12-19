import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, networkError } from '../api/errors';
import { createMockClient, type MockOptions } from '../api/mock';
import { createUploadQueue, failedPages, hasErrors, isActive } from './uploadQueue';

const pdf = (name = 'planos.pdf', bytes = 1000) => ({
  file: new File([new Uint8Array(bytes)], name, { type: 'application/pdf' }),
  mime: 'application/pdf',
});

async function setup(mock: MockOptions = {}) {
  const api = createMockClient({ pdfPages: 3, ...mock });
  const project = await api.createProject('Obra');
  const onPagesChanged = vi.fn();
  const queue = createUploadQueue({ api, projectId: project.id, onPagesChanged });
  const disconnect = queue.connect();
  return { api, project, queue, onPagesChanged, disconnect };
}

/** Lets pending promises settle and moves the clock. */
const advance = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

const dwg = (name = 'plano.dwg', bytes = 5000) => ({
  file: new File([new Uint8Array(bytes)], name, { type: '' }),
  mime: 'application/pdf',
  dwg: true,
});

describe('upload queue', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('uploads a file in three steps and polls every second until its pages are ready', async () => {
    const { api, project, queue, onPagesChanged } = await setup();
    const createUpload = vi.spyOn(api, 'createUpload');
    const putFile = vi.spyOn(api, 'putFile');
    const completeUpload = vi.spyOn(api, 'completeUpload');
    const getUpload = vi.spyOn(api, 'getUpload');

    const entry = pdf();
    queue.add([entry]);
    // The first file starts at once.
    expect(queue.getSnapshot()).toMatchObject([{ name: 'planos.pdf', size: 1000, phase: 'sending', sent: 0 }]);

    await advance();
    expect(createUpload).toHaveBeenCalledWith(project.id, { name: 'planos.pdf', mime: 'application/pdf', size: 1000 });
    expect(putFile).toHaveBeenCalledTimes(1);
    expect(putFile.mock.calls[0][1]).toBe(entry.file);
    expect(completeUpload).toHaveBeenCalledTimes(1);
    expect(getUpload).not.toHaveBeenCalled();
    expect(queue.getSnapshot()).toMatchObject([{ phase: 'processing', sent: 1000, pagesReady: 0 }]);
    // The pending sheets exist as soon as the file is complete.
    expect(onPagesChanged).toHaveBeenCalledTimes(1);

    await advance(999);
    expect(getUpload).not.toHaveBeenCalled();
    await advance(1);
    expect(getUpload).toHaveBeenCalledTimes(1);
    expect(queue.getSnapshot()).toMatchObject([{ phase: 'processing', pageCount: 3, pagesReady: 1 }]);
    expect(onPagesChanged).toHaveBeenCalledTimes(2);

    await advance(1000);
    expect(queue.getSnapshot()).toMatchObject([{ phase: 'processing', pagesReady: 2 }]);
    await advance(1000);
    expect(queue.getSnapshot()).toMatchObject([{ phase: 'done', pageCount: 3, pagesReady: 3, error: null }]);
    expect(isActive(queue.getSnapshot())).toBe(false);
    expect(hasErrors(queue.getSnapshot()[0])).toBe(false);
    expect(onPagesChanged).toHaveBeenCalledTimes(4);

    await advance(5000);
    expect(getUpload).toHaveBeenCalledTimes(3);
    const pages = await api.listPages(project.id);
    expect(pages.map((page) => page.status)).toEqual(['ready', 'ready', 'ready']);
  });

  it('reports the progress of the transfer', async () => {
    const { api, queue } = await setup();
    const realPut = api.putFile.bind(api);
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    vi.spyOn(api, 'putFile').mockImplementation(async (target, file, onProgress, signal) => {
      onProgress?.({ loaded: 400, total: 1000 });
      await gate;
      await realPut(target, file, onProgress, signal);
    });

    queue.add([pdf()]);
    await advance();
    expect(queue.getSnapshot()).toMatchObject([{ phase: 'sending', sent: 400, size: 1000 }]);
    expect(isActive(queue.getSnapshot())).toBe(true);

    release();
    await advance();
    expect(queue.getSnapshot()).toMatchObject([{ phase: 'processing', sent: 1000 }]);
  });

  it('notifies its subscribers on every change', async () => {
    const { queue } = await setup({ pdfPages: 1 });
    const listener = vi.fn();
    const unsubscribe = queue.subscribe(listener);
    queue.add([pdf()]);
    expect(listener).toHaveBeenCalled();
    await advance(1000);
    expect(listener.mock.calls.length).toBeGreaterThan(2);

    unsubscribe();
    const calls = listener.mock.calls.length;
    queue.dismiss();
    expect(listener).toHaveBeenCalledTimes(calls);
  });

  it('uploads several files one after another, in the order chosen', async () => {
    const { api, project, queue } = await setup({ pdfPages: 1 });
    const createUpload = vi.spyOn(api, 'createUpload');

    queue.add([pdf('uno.pdf'), pdf('dos.pdf')]);
    await advance();
    expect(createUpload).toHaveBeenCalledTimes(1);
    expect(queue.getSnapshot().map((item) => item.phase)).toEqual(['processing', 'queued']);

    await advance(1000);
    expect(createUpload).toHaveBeenCalledTimes(2);
    expect(queue.getSnapshot().map((item) => item.phase)).toEqual(['done', 'processing']);

    await advance(1000);
    expect(queue.getSnapshot().map((item) => item.phase)).toEqual(['done', 'done']);
    expect((await api.listPages(project.id)).map((page) => page.name)).toEqual(['uno', 'dos']);
  });

  it('maps a 413 of the server to a clear message and goes on with the next file', async () => {
    const { queue } = await setup({ pdfPages: 1 });
    const big = pdf('enorme.pdf', 10);
    Object.defineProperty(big.file, 'size', { value: 201 * 1024 * 1024 });

    queue.add([big, pdf('normal.pdf')]);
    await advance(1000);
    const [first, second] = queue.getSnapshot();
    expect(first).toMatchObject({ phase: 'failed', error: 'El archivo supera los 200 MB.', canRetry: false });
    expect(second).toMatchObject({ phase: 'done', pagesReady: 1 });
    expect(hasErrors(first)).toBe(true);
  });

  it('maps the other known server codes without offering a pointless retry', async () => {
    const { api, queue } = await setup();
    vi.spyOn(api, 'createUpload')
      .mockRejectedValueOnce(new ApiError(422, 'empty_file', 'File is empty'))
      .mockRejectedValueOnce(new ApiError(422, 'unsupported_file_type', 'Only PDF, JPG and PNG are accepted'));

    queue.add([pdf('vacio.pdf'), pdf('raro.pdf')]);
    await advance();
    expect(queue.getSnapshot()).toMatchObject([
      { phase: 'failed', error: 'El archivo está vacío.', canRetry: false },
      { phase: 'failed', error: 'Ese tipo de archivo no se admite. Sube un PDF, JPG o PNG.', canRetry: false },
    ]);
  });

  it('offers a retry when the upload is incomplete', async () => {
    const { api, queue } = await setup({ pdfPages: 1 });
    vi.spyOn(api, 'completeUpload').mockRejectedValueOnce(new ApiError(409, 'upload_incomplete', 'Upload is incomplete'));

    queue.add([pdf()]);
    await advance();
    expect(queue.getSnapshot()).toMatchObject([
      { phase: 'failed', error: 'La subida quedó incompleta. Vuelve a subir el archivo.', canRetry: true },
    ]);
  });

  it('shows a generic message for an unknown failure, never the raw one, and retries from the start', async () => {
    const { api, queue } = await setup({ pdfPages: 1 });
    const createUpload = vi.spyOn(api, 'createUpload').mockRejectedValueOnce(new ApiError(500, 'internal', 'Traceback: boom'));

    queue.add([pdf()]);
    await advance();
    const [failed] = queue.getSnapshot();
    expect(failed).toMatchObject({ phase: 'failed', canRetry: true });
    expect(failed.error).toBe('El servidor tuvo un problema. Inténtalo de nuevo en un momento.');
    expect(JSON.stringify(failed)).not.toContain('boom');

    queue.retry(failed.id);
    await advance(1000);
    expect(createUpload).toHaveBeenCalledTimes(2);
    expect(queue.getSnapshot()).toMatchObject([{ id: failed.id, phase: 'done', error: null, pagesReady: 1 }]);
  });

  it('keeps the previous state when a poll fails by network and tries again a second later', async () => {
    const { api, queue } = await setup();
    queue.add([pdf()]);
    await advance(1000);
    expect(queue.getSnapshot()).toMatchObject([{ pagesReady: 1, progressUnavailable: false }]);

    const getUpload = vi.spyOn(api, 'getUpload').mockRejectedValueOnce(networkError());
    await advance(1000);
    expect(getUpload).toHaveBeenCalledTimes(1);
    expect(queue.getSnapshot()).toMatchObject([
      { phase: 'processing', pageCount: 3, pagesReady: 1, progressUnavailable: true, error: null },
    ]);

    await advance(1000);
    expect(queue.getSnapshot()).toMatchObject([{ phase: 'processing', pagesReady: 2, progressUnavailable: false }]);
  });

  it('gives up after 30 failed polls in a row, so the next file can start', async () => {
    const { api, queue } = await setup({ pdfPages: 1 });
    const createUpload = vi.spyOn(api, 'createUpload');
    const getUpload = vi.spyOn(api, 'getUpload').mockRejectedValue(new ApiError(503, 'unavailable', 'upstream down'));

    queue.add([pdf('uno.pdf'), pdf('dos.pdf')]);
    await advance(29_000);
    expect(getUpload).toHaveBeenCalledTimes(29);
    expect(queue.getSnapshot()).toMatchObject([{ phase: 'processing', progressUnavailable: true }, { phase: 'queued' }]);
    expect(createUpload).toHaveBeenCalledTimes(1);

    await advance(1000);
    expect(getUpload).toHaveBeenCalledTimes(30);
    const [first, second] = queue.getSnapshot();
    expect(first).toMatchObject({
      phase: 'failed',
      canRetry: true,
      progressUnavailable: false,
      error: 'Perdimos el contacto con el servidor mientras procesaba el archivo. Reintenta en un momento.',
    });
    expect(JSON.stringify(first)).not.toContain('upstream down');
    // The queue moves on.
    expect(createUpload).toHaveBeenCalledTimes(2);
    expect(second.phase).toBe('processing');
  });

  it('starts counting failed polls again after one that works', async () => {
    const { api, queue } = await setup({ pdfPages: 100 });
    const realGet = api.getUpload.bind(api);
    let failing = true;
    vi.spyOn(api, 'getUpload').mockImplementation((id) => (failing ? Promise.reject(networkError()) : realGet(id)));

    queue.add([pdf()]);
    await advance(29_000);
    failing = false;
    await advance(1000);
    expect(queue.getSnapshot()).toMatchObject([{ phase: 'processing', pagesReady: 1, progressUnavailable: false }]);

    failing = true;
    await advance(29_000);
    expect(queue.getSnapshot()).toMatchObject([{ phase: 'processing', pagesReady: 1, progressUnavailable: true }]);
    await advance(1000);
    expect(queue.getSnapshot()).toMatchObject([{ phase: 'failed', canRetry: true }]);
  });

  it('resumes from «complete» when the retry comes after the file was transferred, without a second upload', async () => {
    const { api, project, queue } = await setup({ pdfPages: 2 });
    const createUpload = vi.spyOn(api, 'createUpload');
    const putFile = vi.spyOn(api, 'putFile');
    const completeUpload = vi.spyOn(api, 'completeUpload');
    const getUpload = vi.spyOn(api, 'getUpload').mockRejectedValue(networkError());

    queue.add([pdf()]);
    await advance(30_000);
    const [failed] = queue.getSnapshot();
    expect(failed).toMatchObject({ phase: 'failed', canRetry: true });

    getUpload.mockRestore();
    queue.retry(failed.id);
    expect(queue.getSnapshot()).toMatchObject([{ phase: 'processing', sent: 1000, error: null }]);
    await advance(2000);
    expect(queue.getSnapshot()).toMatchObject([{ id: failed.id, phase: 'done', pagesReady: 2, pageCount: 2, error: null }]);
    expect(createUpload).toHaveBeenCalledTimes(1);
    expect(putFile).toHaveBeenCalledTimes(1);
    expect(completeUpload).toHaveBeenCalledTimes(2);
    expect(completeUpload.mock.calls[1]).toEqual(completeUpload.mock.calls[0]);
    // One upload on the server: its two sheets, not four.
    expect(await api.listPages(project.id)).toHaveLength(2);
  });

  it('resumes from «complete» when that call was the one that failed', async () => {
    const { api, queue } = await setup({ pdfPages: 1 });
    const createUpload = vi.spyOn(api, 'createUpload');
    const putFile = vi.spyOn(api, 'putFile');
    const completeUpload = vi.spyOn(api, 'completeUpload').mockRejectedValueOnce(networkError());

    queue.add([pdf()]);
    await advance();
    const [failed] = queue.getSnapshot();
    expect(failed).toMatchObject({ phase: 'failed', canRetry: true });

    queue.retry(failed.id);
    await advance(1000);
    expect(queue.getSnapshot()).toMatchObject([{ phase: 'done', pagesReady: 1 }]);
    expect(createUpload).toHaveBeenCalledTimes(1);
    expect(putFile).toHaveBeenCalledTimes(1);
    expect(completeUpload).toHaveBeenCalledTimes(2);
  });

  it('starts over when the transfer itself failed', async () => {
    const { api, project, queue } = await setup({ pdfPages: 1 });
    const createUpload = vi.spyOn(api, 'createUpload');
    const putFile = vi.spyOn(api, 'putFile').mockRejectedValueOnce(networkError());

    queue.add([pdf()]);
    await advance();
    const [failed] = queue.getSnapshot();
    expect(failed).toMatchObject({ phase: 'failed', canRetry: true });

    queue.retry(failed.id);
    expect(queue.getSnapshot()).toMatchObject([{ phase: 'sending', sent: 0 }]);
    await advance(1000);
    expect(queue.getSnapshot()).toMatchObject([{ phase: 'done', pagesReady: 1 }]);
    expect(createUpload).toHaveBeenCalledTimes(2);
    expect(putFile).toHaveBeenCalledTimes(2);
    expect(await api.listPages(project.id)).toHaveLength(1);
  });

  it('starts over when the server says the transferred file is incomplete', async () => {
    const { api, queue } = await setup({ pdfPages: 1 });
    const createUpload = vi.spyOn(api, 'createUpload');
    vi.spyOn(api, 'completeUpload').mockRejectedValueOnce(new ApiError(409, 'upload_incomplete', 'Upload is incomplete'));

    queue.add([pdf()]);
    await advance();
    const [failed] = queue.getSnapshot();
    queue.retry(failed.id);
    await advance(1000);
    expect(queue.getSnapshot()).toMatchObject([{ phase: 'done', pagesReady: 1 }]);
    expect(createUpload).toHaveBeenCalledTimes(2);
  });

  it('ends with an error when the server could not process the file', async () => {
    const { api, queue, onPagesChanged } = await setup();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(api, 'getUpload').mockResolvedValue({ status: 'failed', page_count: null, pages_ready: 0, error: 'encrypted pdf' });

    queue.add([pdf()]);
    await advance(1000);
    const [item] = queue.getSnapshot();
    expect(item).toMatchObject({ phase: 'failed', canRetry: false });
    expect(item.error).toMatch(/No se pudo procesar/);
    // What the server said stays out of the item (and so out of the screen); it only goes to the console.
    expect(JSON.stringify(item)).not.toContain('encrypted');
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('planos.pdf'), 'encrypted pdf');
    expect(failedPages(item)).toBe(0);
    expect(isActive(queue.getSnapshot())).toBe(false);
    expect(onPagesChanged).toHaveBeenCalledTimes(2);
  });

  it('counts the failed pages of a file that finished with errors', async () => {
    const { api, queue } = await setup();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(api, 'getUpload').mockResolvedValue({ status: 'done', page_count: 3, pages_ready: 2, error: 'page 3 failed' });

    queue.add([pdf()]);
    await advance(1000);
    const [item] = queue.getSnapshot();
    expect(item).toMatchObject({ phase: 'done', pagesReady: 2, pageCount: 3 });
    expect(item.error).toMatch(/no se pudieron procesar/);
    expect(JSON.stringify(item)).not.toContain('page 3 failed');
    expect(failedPages(item)).toBe(1);
    expect(hasErrors(item)).toBe(true);
  });

  it('can be dismissed only once every file has finished', async () => {
    const { queue } = await setup({ pdfPages: 1 });
    queue.add([pdf()]);
    await advance();
    queue.dismiss();
    expect(queue.getSnapshot()).toHaveLength(1);

    await advance(1000);
    queue.dismiss();
    expect(queue.getSnapshot()).toEqual([]);
  });

  it('aborts the transfer and stops polling when it is disconnected, without reporting a failure', async () => {
    const { api, queue, disconnect } = await setup();
    const getUpload = vi.spyOn(api, 'getUpload');
    let seenSignal: AbortSignal | undefined;
    vi.spyOn(api, 'putFile').mockImplementation(
      (_target, _file, _onProgress, signal) =>
        new Promise<void>((_resolve, reject) => {
          seenSignal = signal;
          signal?.addEventListener('abort', () => reject(new DOMException('Upload aborted', 'AbortError')));
        }),
    );

    queue.add([pdf('uno.pdf'), pdf('dos.pdf')]);
    await advance();
    expect(queue.getSnapshot().map((item) => item.phase)).toEqual(['sending', 'queued']);

    disconnect();
    await advance(3000);
    expect(seenSignal?.aborted).toBe(true);
    expect(getUpload).not.toHaveBeenCalled();
    expect(queue.getSnapshot().map((item) => item.phase)).toEqual(['sending', 'queued']);
    expect(queue.getSnapshot().every((item) => item.error === null)).toBe(true);
  });

  it('stops polling when it is disconnected during processing', async () => {
    const { api, queue, disconnect } = await setup();
    const getUpload = vi.spyOn(api, 'getUpload');
    queue.add([pdf()]);
    await advance(1000);
    expect(getUpload).toHaveBeenCalledTimes(1);

    disconnect();
    await advance(5000);
    expect(getUpload).toHaveBeenCalledTimes(1);
  });

  describe('DWG', () => {
    it('converts the DWG first, then uploads the PDF it became with the same name and the new size', async () => {
      const { api, project, queue } = await setup({ pdfPages: 1 });
      const pdfBlob = new Blob([new Uint8Array(321)], { type: 'application/pdf' });
      let release = (_blob: Blob) => {};
      const convertDwg = vi.spyOn(api, 'convertDwg').mockImplementation(
        () => new Promise<Blob>((resolve) => {
          release = resolve;
        }),
      );
      const createUpload = vi.spyOn(api, 'createUpload');
      const putFile = vi.spyOn(api, 'putFile');

      const entry = dwg('Planta 1.DWG');
      queue.add([entry]);
      await advance();
      expect(queue.getSnapshot()).toMatchObject([{ name: 'Planta 1.DWG', size: 5000, phase: 'converting' }]);
      expect(isActive(queue.getSnapshot())).toBe(true);
      expect(convertDwg).toHaveBeenCalledWith(entry.file, expect.any(AbortSignal));
      expect(createUpload).not.toHaveBeenCalled();

      release(pdfBlob);
      await advance();
      expect(createUpload).toHaveBeenCalledWith(project.id, { name: 'Planta 1.pdf', mime: 'application/pdf', size: 321 });
      const sent = putFile.mock.calls[0][1] as File;
      expect(sent).toMatchObject({ name: 'Planta 1.pdf', type: 'application/pdf', size: 321 });
      expect(queue.getSnapshot()).toMatchObject([{ name: 'Planta 1.pdf', size: 321, phase: 'processing', sent: 321 }]);

      await advance(1000);
      expect(queue.getSnapshot()).toMatchObject([{ phase: 'done', pageCount: 1, pagesReady: 1, error: null }]);
      expect((await api.listPages(project.id)).map((page) => page.name)).toEqual(['Planta 1']);
    });

    it('does not convert a PDF, and holds the next file while a DWG converts', async () => {
      const { api, queue } = await setup({ pdfPages: 1 });
      const convertDwg = vi.spyOn(api, 'convertDwg');
      const createUpload = vi.spyOn(api, 'createUpload');

      queue.add([pdf('uno.pdf'), dwg('dos.dwg')]);
      await advance();
      expect(convertDwg).not.toHaveBeenCalled();
      await advance(1000);
      expect(queue.getSnapshot().map((item) => item.phase)).toEqual(['done', 'processing']);
      expect(convertDwg).toHaveBeenCalledTimes(1);
      expect(createUpload).toHaveBeenCalledTimes(2);
    });

    it('fails in one line when the conversion fails, and the retry converts again and finishes', async () => {
      const { api, project, queue } = await setup({ pdfPages: 1 });
      const convertDwg = vi
        .spyOn(api, 'convertDwg')
        .mockRejectedValueOnce(new ApiError(503, 'dwg_conversion_failed', 'DWG conversion failed'));
      const createUpload = vi.spyOn(api, 'createUpload');

      queue.add([dwg()]);
      await advance();
      const [failed] = queue.getSnapshot();
      expect(failed).toMatchObject({ name: 'plano.dwg', phase: 'failed', error: 'No se pudo convertir el DWG.', canRetry: true });
      expect(hasErrors(failed)).toBe(true);
      expect(createUpload).not.toHaveBeenCalled();

      queue.retry(failed.id);
      await advance(1000);
      expect(convertDwg).toHaveBeenCalledTimes(2);
      expect(queue.getSnapshot()).toMatchObject([{ name: 'plano.pdf', phase: 'done', error: null }]);
      expect((await api.listPages(project.id)).map((page) => page.name)).toEqual(['plano']);
    });

    it('does not convert twice when the retry comes after the conversion', async () => {
      const { api, queue } = await setup({ pdfPages: 1 });
      const convertDwg = vi.spyOn(api, 'convertDwg');
      vi.spyOn(api, 'createUpload').mockRejectedValueOnce(new ApiError(500, 'internal', 'boom'));

      queue.add([dwg()]);
      await advance();
      const [failed] = queue.getSnapshot();
      expect(failed).toMatchObject({ phase: 'failed', name: 'plano.pdf' });

      queue.retry(failed.id);
      await advance(1000);
      expect(convertDwg).toHaveBeenCalledTimes(1);
      expect(queue.getSnapshot()).toMatchObject([{ phase: 'done' }]);
    });

    it('stops quietly when the queue is disconnected during the conversion', async () => {
      const { api, queue, disconnect } = await setup();
      vi.spyOn(api, 'convertDwg').mockImplementation(
        (_file, signal) =>
          new Promise<Blob>((_resolve, reject) => {
            signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
          }),
      );
      const createUpload = vi.spyOn(api, 'createUpload');

      queue.add([dwg()]);
      await advance();
      disconnect();
      await advance(1000);
      expect(createUpload).not.toHaveBeenCalled();
      expect(queue.getSnapshot()).toMatchObject([{ phase: 'converting' }]);
    });
  });
});
