/** One block of a `text/event-stream`, already split into its fields. */
export type SseMessage = { id: string | null; event: string; data: string };

/**
 * Incremental parser of `text/event-stream`. Feed it text as it arrives; it returns the
 * events completed so far and keeps the unfinished tail for the next call.
 * Accepts `\n\n`, `\r\n\r\n` and lone `\r` as separators, joins several `data:` lines
 * with `\n`, and skips comment-only blocks such as `: heartbeat`.
 */
export function createSseParser(): { push(text: string): SseMessage[] } {
  let buffer = '';
  /** A chunk may end between the \r and the \n of a line break: hold the \r until the next chunk. */
  let heldReturn = false;

  function parseBlock(block: string): SseMessage | null {
    let id: string | null = null;
    let event = 'message';
    const data: string[] = [];
    let hasData = false;
    for (const line of block.split('\n')) {
      if (line === '' || line.startsWith(':')) continue;
      const colon = line.indexOf(':');
      const field = colon === -1 ? line : line.slice(0, colon);
      let value = colon === -1 ? '' : line.slice(colon + 1);
      if (value.startsWith(' ')) value = value.slice(1);
      if (field === 'id') id = value;
      else if (field === 'event') event = value;
      else if (field === 'data') {
        data.push(value);
        hasData = true;
      }
    }
    return hasData ? { id, event, data: data.join('\n') } : null;
  }

  return {
    push(text) {
      let chunk = (heldReturn ? '\r' : '') + text;
      heldReturn = chunk.endsWith('\r');
      if (heldReturn) chunk = chunk.slice(0, -1);
      buffer += chunk.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
      const out: SseMessage[] = [];
      let boundary = buffer.indexOf('\n\n');
      while (boundary !== -1) {
        const message = parseBlock(buffer.slice(0, boundary));
        if (message) out.push(message);
        buffer = buffer.slice(boundary + 2);
        boundary = buffer.indexOf('\n\n');
      }
      return out;
    },
  };
}
