// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { ConditionKind } from '../api/types';
import { classifyStages, LAST_STAGE, stageByRules, stageIndex, STAGE_LABEL, STAGES, type Stage } from './stages';

const of = (name: string, kind: ConditionKind) => stageByRules({ name, kind });

describe('the order of the stages', () => {
  it('goes from structure to finish, with a label in Spanish for each', () => {
    expect(STAGES).toEqual(['structure', 'walls', 'roof', 'finish']);
    expect(STAGES.map((stage) => STAGE_LABEL[stage])).toEqual(['Estructura', 'Muros', 'Techo', 'Terminado']);
    expect(LAST_STAGE).toBe('finish');
    expect(stageIndex('roof')).toBe(2);
  });
});

describe('stageByRules', () => {
  it.each<[string, ConditionKind, Stage]>([
    ['Muro de hormigón e=20 cm', 'linear', 'structure'],
    ['Pilar 30×30', 'count', 'structure'],
    ['Viga de fundación', 'linear', 'structure'],
    ['Fundaciones', 'area', 'structure'],
    ['Radier e=10 cm', 'area', 'structure'],
    ['Muro estructural', 'linear', 'structure'],
    ['Losa e=15 cm', 'area', 'structure'],
    ['Tabique e=10 cm', 'linear', 'walls'],
    ['Tabiquería de madera medianera', 'linear', 'walls'],
    ['Albañilería de ladrillo', 'linear', 'walls'],
    ['Bloque de hormigón', 'linear', 'walls'],
    ['Muro no estructural', 'linear', 'walls'],
    ['Cubierta de zinc', 'area', 'roof'],
    ['Techumbre', 'area', 'roof'],
    ['Losa de techo', 'area', 'roof'],
    ['Puertas', 'count', 'finish'],
    ['Ventanas', 'linear', 'finish'],
    ['Pavimento cerámico', 'area', 'finish'],
    ['Revestimiento exterior', 'area', 'finish'],
    ['Artefactos sanitarios', 'count', 'finish'],
    ['Piso flotante', 'area', 'finish'],
    ['Losa piso 2', 'area', 'structure'],
  ])('puts "%s" (%s) in %s', (name, kind, stage) => {
    expect(of(name, kind)).toBe(stage);
  });

  it('ignores accents and case', () => {
    expect(of('ALBAÑILERÍA', 'linear')).toBe('walls');
    expect(of('HORMIGON', 'area')).toBe('structure');
    expect(of('cubierta', 'area')).toBe('roof');
  });

  it('lets the roof and the finish win over the structure when the name says both', () => {
    expect(of('Pavimento de hormigón', 'area')).toBe('finish');
    expect(of('Cubierta de hormigón', 'area')).toBe('roof');
  });

  it('lets a masonry or partition wall win over the word hormigón', () => {
    expect(of('Muro de bloque de hormigón', 'linear')).toBe('walls');
  });

  it('falls back by kind: a line is a wall, an area is structure and a count item is a finish', () => {
    expect(of('Muro exterior', 'linear')).toBe('walls');
    expect(of('Partida sin nombre claro', 'linear')).toBe('walls');
    expect(of('Partida sin nombre claro', 'area')).toBe('structure');
    expect(of('Partida sin nombre claro', 'count')).toBe('finish');
  });
});

describe('classifyStages', () => {
  const condition = (id: string, name: string, kind: ConditionKind, sort_index: number) => ({ id, name, kind, sort_index });

  it('classifies each partida by its id', () => {
    const stages = classifyStages([
      condition('c1', 'Muro exterior', 'linear', 0),
      condition('c2', 'Tabique o muro interior', 'linear', 1),
      condition('c3', 'Puertas', 'count', 2),
      condition('c4', 'Ventanas', 'linear', 3),
      condition('c5', 'Losa o radier', 'area', 4),
    ]);
    expect(stages).toEqual({ c1: 'walls', c2: 'walls', c3: 'finish', c4: 'finish', c5: 'structure' });
  });

  it('keeps a single slab in the structure', () => {
    expect(classifyStages([condition('l1', 'Losa e=15 cm', 'area', 0)])).toEqual({ l1: 'structure' });
  });

  it('sends the last of two or more slabs to the roof, by the order of the list', () => {
    const stages = classifyStages([
      condition('l2', 'Losa piso 2', 'area', 5),
      condition('l1', 'Losa piso 1', 'area', 1),
      condition('l3', 'Losa piso 3', 'area', 9),
    ]);
    expect(stages).toEqual({ l1: 'structure', l2: 'structure', l3: 'roof' });
  });

  it('never takes a foundation slab for the roof', () => {
    const stages = classifyStages([condition('r', 'Losa o radier', 'area', 9), condition('l', 'Losa e=15 cm', 'area', 1)]);
    expect(stages).toEqual({ r: 'structure', l: 'structure' });
  });

  it('does not move a slab to the roof when a partida already names it', () => {
    const stages = classifyStages([condition('l1', 'Losa e=15 cm', 'area', 1), condition('c', 'Cubierta', 'area', 2)]);
    expect(stages).toEqual({ l1: 'structure', c: 'roof' });
  });
});
