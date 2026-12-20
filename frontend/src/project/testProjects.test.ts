import { describe, expect, it } from 'vitest';
import { isTestProjectName, realProjects } from './testProjects';

describe('test projects', () => {
  it('recognizes the names of test projects', () => {
    for (const name of ['QA Claude 2026-12-20 <b>test</b>', 'qa claude', 'Proyecto de prueba', 'Pruebas Ñuñoa', 'TEST', 'Obra (test)', 'Contrato 2026-12-20T03:10:00.000Z', 'Contrato cubicación 2026-12-20T03:10:00.000Z', 'Edificio <i>x</i>']) {
      expect(isTestProjectName(name), name).toBe(true);
    }
  });

  it('keeps real projects, also when a test word is only part of another word', () => {
    for (const name of ['Demo Los Aromos V3', 'Sede vecinal Pudahuel', 'Contestación Maipú', 'Testigos de obra', 'Aqua Park', 'Contrato de obras Liceo', 'Edificio a < b']) {
      expect(isTestProjectName(name), name).toBe(false);
    }
  });

  it('filters a list keeping the order', () => {
    const list = [{ name: 'B real' }, { name: 'QA x' }, { name: 'A real' }];
    expect(realProjects(list)).toEqual([{ name: 'B real' }, { name: 'A real' }]);
  });
});
