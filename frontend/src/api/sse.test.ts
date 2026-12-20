// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createSseParser } from './sse';

describe('sse parser', () => {
  it('parses complete events separated by a blank line', () => {
    const parser = createSseParser();
    expect(parser.push('id: 1\nevent: run.started\ndata: {"a":1}\n\nid: 2\nevent: agent.text.delta\ndata: {"text":"hola"}\n\n')).toEqual([
      { id: '1', event: 'run.started', data: '{"a":1}' },
      { id: '2', event: 'agent.text.delta', data: '{"text":"hola"}' },
    ]);
  });

  it('keeps an event cut in the middle until the rest arrives', () => {
    const parser = createSseParser();
    expect(parser.push('id: 7\nevent: agent.te')).toEqual([]);
    expect(parser.push('xt.delta\ndata: {"text"')).toEqual([]);
    expect(parser.push(':"x"}\n')).toEqual([]);
    expect(parser.push('\nid: 8\n')).toEqual([{ id: '7', event: 'agent.text.delta', data: '{"text":"x"}' }]);
  });

  it('accepts CRLF, also when a chunk ends between the CR and the LF', () => {
    const parser = createSseParser();
    expect(parser.push('id: 1\r\nevent: a\r\ndata: x\r')).toEqual([]);
    expect(parser.push('\ndata: y\r\n\r\n')).toEqual([{ id: '1', event: 'a', data: 'x\ny' }]);
  });

  it('skips comments such as heartbeat and reconnect', () => {
    const parser = createSseParser();
    expect(parser.push(': heartbeat\n\n: reconnect\n\nid: 3\nevent: a\ndata: 1\n\n')).toEqual([{ id: '3', event: 'a', data: '1' }]);
    expect(parser.push('id: 4\n: a comment inside\nevent: b\ndata: 2\n\n')).toEqual([{ id: '4', event: 'b', data: '2' }]);
  });

  it('joins several data lines and tolerates a missing space after the colon', () => {
    const parser = createSseParser();
    expect(parser.push('event: a\ndata:uno\ndata: dos\n\n')).toEqual([{ id: null, event: 'a', data: 'uno\ndos' }]);
  });
});
