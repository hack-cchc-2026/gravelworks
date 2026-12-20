// @vitest-environment node
/// <reference types="node" />
/**
 * Parity of the contract-04 types (`estudio.ts`) with the pydantic models of the Takeoff reference
 * (`backend/app/study_schemas.py`). The reference is read with `git show`, never copied.
 *
 * - `TAKEOFF_REF` (default: `0663362`, the tip of `claude/project-thread-73e7ox` this client was written against, with
 *   the publication models of INI-059) picks the ref; `TAKEOFF_REF=origin/claude/project-thread-73e7ox` checks against
 *   the branch tip.
 * - `TAKEOFF_DIR` (default `../gravelworks-takeoff` next to this repo) picks the clone.
 * Without the clone (CI) the comparison is skipped and says so; the field-name manifest is still compiled.
 */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fieldsOf, STUDY_FIELDS, STUDY_LITERALS, type ItemDecision } from './estudio';

const REF = process.env.TAKEOFF_REF ?? '0663362';
const DIR = process.env.TAKEOFF_DIR ?? resolve(__dirname, '../../../../gravelworks-takeoff');
const PATH = 'backend/app/study_schemas.py';

/** Fields of each pydantic class, with the fields of a parsed base class first (as pydantic orders them). */
function pydanticFields(source: string): { classes: Record<string, string[]>; literals: Record<string, string[]> } {
  const classes: Record<string, string[]> = {};
  let current: string[] | null = null;
  for (const line of source.split('\n')) {
    const head = /^class (\w+)\((\w+)[^)]*\):/.exec(line);
    if (head) {
      current = [...(classes[head[2]] ?? [])];
      classes[head[1]] = current;
      continue;
    }
    if (/^\S/.test(line)) {
      current = null;
      continue;
    }
    const field = /^ {4}(\w+)\s*:/.exec(line);
    if (current && field && field[1] !== 'model_config' && !current.includes(field[1])) current.push(field[1]);
  }
  const literals: Record<string, string[]> = {};
  for (const match of source.matchAll(/^(\w+) = Literal\[([^\]]*)\]/gm)) {
    literals[match[1]] = [...match[2].matchAll(/"([^"]*)"/g)].map((value) => value[1]);
  }
  return { classes, literals };
}

function readReference(): string | null {
  if (!existsSync(DIR)) return null;
  try {
    return execFileSync('git', ['-C', DIR, 'show', `${REF}:${PATH}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    return null;
  }
}

describe('pydanticFields', () => {
  it('reads fields, inheritance and literals, skipping config and validators', () => {
    const parsed = pydanticFields(
      [
        'Status = Literal["a", "b"]',
        'class Input(BaseModel):',
        '    model_config = ConfigDict(extra="forbid")',
        'class Base(Input):',
        '    x: int',
        '    y: str | None = None',
        '',
        '    @model_validator(mode="after")',
        '    def check(self) -> "Base":',
        '        z: int = 1',
        '        return self',
        'class Child(Base):',
        '    w: Status',
      ].join('\n'),
    );
    expect(parsed.classes.Base).toEqual(['x', 'y']);
    expect(parsed.classes.Child).toEqual(['x', 'y', 'w']);
    expect(parsed.literals.Status).toEqual(['a', 'b']);
  });
});

describe('the parity manifest', () => {
  it('only compiles with every field of the TS type', () => {
    // @ts-expect-error `inclusion` is missing: an incomplete list must not compile.
    fieldsOf<ItemDecision>()(['version', 'reason', 'reviewer', 'approval']);
    expect(fieldsOf<ItemDecision>()(['version', 'reason', 'reviewer', 'approval', 'inclusion'])).toHaveLength(5);
  });
});

const reference = readReference();

describe.skipIf(reference === null)(`contract 04 parity with ${PATH} at ${REF}`, () => {
  const parsed = reference ? pydanticFields(reference) : { classes: {}, literals: {} };

  it.each(Object.keys(STUDY_FIELDS))('%s has the same field names', (model) => {
    expect(parsed.classes[model], `${model} is not in the reference`).toBeDefined();
    expect([...STUDY_FIELDS[model]].sort()).toEqual([...parsed.classes[model]].sort());
  });

  it.each(Object.keys(STUDY_LITERALS))('the %s literal has the same values', (name) => {
    expect([...STUDY_LITERALS[name]].sort()).toEqual([...(parsed.literals[name] ?? [])].sort());
  });
});

if (reference === null) {
  console.warn(`[estudioParity] ${DIR} at ${REF} not available: contract 04 parity was not checked.`);
}
