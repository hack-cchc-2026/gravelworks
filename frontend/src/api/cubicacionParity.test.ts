// @vitest-environment node
/// <reference types="node" />
/**
 * Parity of the contract-03 types (`cubicacion.ts`) with the Takeoff reference, read with `git show`, never copied:
 * - the result document 1.1: `$defs` (and root) properties of `docs/contratos/cubicacion-result.schema.json`;
 * - the manifest 1.2: the TS interfaces inside `docs/contratos/03_cubicacion.md` §2 and its `DocState` union;
 * - the request models `PartialScope` (`routers/manifiesto.py`) and `CreateRevisionIn` (`routers/cubicacion.py`).
 *
 * `TAKEOFF_REF` (default `2558641`, the `dev` head of 2026-12-20, same as the pin in `CLAUDE.md`) and `TAKEOFF_DIR` (default
 * `../gravelworks-takeoff`) pick the reference. Without the clone (CI) the comparison is skipped and says so.
 */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DOC_STATE_VALUES, MANIFEST_PYDANTIC_FIELDS, MANIFEST_TS_FIELDS, RESULT_FIELDS } from './cubicacion';

const REF = process.env.TAKEOFF_REF ?? '2558641';
const DIR = process.env.TAKEOFF_DIR ?? resolve(__dirname, '../../../../gravelworks-takeoff');

function show(path: string): string | null {
  if (!existsSync(DIR)) return null;
  try {
    return execFileSync('git', ['-C', DIR, 'show', `${REF}:${path}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    return null;
  }
}

/** Top-level keys of each `interface Name { … }` in a TypeScript text (nested object types are skipped). */
function tsInterfaceFields(source: string): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const match of source.matchAll(/interface (\w+)\s*\{/g)) {
    let depth = 1;
    let flat = '';
    for (let i = (match.index ?? 0) + match[0].length; i < source.length && depth > 0; i += 1) {
      const char = source[i];
      if (char === '{') depth += 1;
      else if (char === '}') depth -= 1;
      else if (depth === 1) flat += char;
    }
    out[match[1]] = [...flat.matchAll(/(?:^|[;\n])\s*(\w+)\??\s*:/g)].map((field) => field[1]);
  }
  return out;
}

/** Fields of the pydantic classes of a Python module (no inheritance needed here). */
function pydanticFields(source: string): Record<string, string[]> {
  const classes: Record<string, string[]> = {};
  let current: string[] | null = null;
  for (const line of source.split('\n')) {
    const head = /^class (\w+)\(/.exec(line);
    if (head) {
      current = [];
      classes[head[1]] = current;
      continue;
    }
    if (/^\S/.test(line)) current = null;
    const field = /^ {4}(\w+)\s*:/.exec(line);
    if (current && field && field[1] !== 'model_config') current.push(field[1]);
  }
  return classes;
}

describe('tsInterfaceFields', () => {
  it('reads top-level keys, optional ones included, and skips nested object types', () => {
    const parsed = tsInterfaceFields('interface A {\n  a: string; b?: number;\n  c: { x: number; y: string } | null;\n  d: Record<string, { z: 1 }>[];\n}');
    expect(parsed.A).toEqual(['a', 'b', 'c', 'd']);
  });
});

const schema = show('docs/contratos/cubicacion-result.schema.json');
const contract = show('docs/contratos/03_cubicacion.md');
const routers = [show('backend/app/routers/manifiesto.py'), show('backend/app/routers/cubicacion.py')];
const available = schema !== null && contract !== null && routers.every((source) => source !== null);

describe.skipIf(!available)(`contract 03 parity at ${REF}`, () => {
  const parsedSchema = schema ? (JSON.parse(schema) as { properties: Record<string, unknown>; $defs: Record<string, { properties?: Record<string, unknown> }> }) : null;
  const interfaces = contract ? tsInterfaceFields(contract) : {};
  const models = Object.assign({}, ...routers.map((source) => (source ? pydanticFields(source) : {}))) as Record<string, string[]>;

  it.each(Object.keys(RESULT_FIELDS))('result schema %s has the same properties', (name) => {
    const props = name === '#root' ? parsedSchema?.properties : parsedSchema?.$defs[name]?.properties;
    expect(props, `${name} is not in the schema`).toBeDefined();
    expect([...RESULT_FIELDS[name]].sort()).toEqual(Object.keys(props ?? {}).sort());
  });

  it('the result schema admits schema_version 1.1', () => {
    expect((parsedSchema?.properties.schema_version as { enum?: string[] } | undefined)?.enum).toEqual(expect.arrayContaining(['1.0', '1.1']));
  });

  it.each(Object.keys(MANIFEST_TS_FIELDS))('manifest interface %s has the same fields', (name) => {
    expect(interfaces[name], `${name} is not in 03_cubicacion.md`).toBeDefined();
    expect([...MANIFEST_TS_FIELDS[name]].sort()).toEqual([...interfaces[name]].sort());
  });

  it('DocState has the same values', () => {
    const union = /type DocState = ([^;]+);/.exec(contract ?? '')?.[1] ?? '';
    expect([...DOC_STATE_VALUES].sort()).toEqual([...union.matchAll(/"([^"]+)"/g)].map((value) => value[1]).sort());
  });

  it.each(Object.keys(MANIFEST_PYDANTIC_FIELDS))('request model %s has the same fields', (name) => {
    expect(models[name], `${name} is not in the routers`).toBeDefined();
    expect([...MANIFEST_PYDANTIC_FIELDS[name]].sort()).toEqual([...models[name]].sort());
  });
});

if (!available) console.warn(`[cubicacionParity] ${DIR} at ${REF} not available: contract 03 parity was not checked.`);
