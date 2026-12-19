import { describe, expect, it } from 'vitest';
import { HOY } from './datosPrueba';
import { ejemploDirectorio } from './ejemplo';
import { validarRut } from './rut';

const ESPECIALIDADES = ['Hormigón', 'Acero de refuerzo', 'Moldajes', 'Albañilería', 'Yeso cartón', 'Ventanas de aluminio', 'Cerámicos', 'Pinturas', 'Cubierta', 'Instalaciones sanitarias'];

describe('ejemploDirectorio', () => {
  const { personas } = ejemploDirectorio(HOY);

  it('carries the people of the sample of Gestión as staff and the two first contractors', () => {
    expect(personas.filter((persona) => persona.tipo === 'planta').map((persona) => persona.nombre)).toContain('Responsable del estudio');
    expect(personas.some((persona) => persona.especialidad === 'Planos y detalles de arquitectura' && persona.contrato === 'por-hora')).toBe(true);
    expect(personas.some((persona) => persona.especialidad.startsWith('Cubicación') && persona.contrato === 'por-obra')).toBe(true);
  });

  it('has two or three made-up contractors for each trade, with a valid RUT and a rate', () => {
    for (const especialidad of ESPECIALIDADES) {
      const grupo = personas.filter((persona) => persona.tipo === 'contratista' && persona.especialidad === especialidad);
      expect(grupo.length, especialidad).toBeGreaterThanOrEqual(2);
      expect(grupo.length, especialidad).toBeLessThanOrEqual(3);
      for (const persona of grupo) {
        expect(persona.nombre).toContain('Ejemplo');
        expect(persona.correo.endsWith('@example.com')).toBe(true);
        expect(validarRut(persona.rutEmpresa)).toBe(true);
        expect(persona.tarifa).toBeGreaterThan(0);
        expect(persona.tarifaUnidad).not.toBe('');
      }
    }
  });

  it('never repeats an id or a RUT', () => {
    expect(new Set(personas.map((persona) => persona.id)).size).toBe(personas.length);
    const ruts = personas.map((persona) => persona.rutEmpresa).filter((rut) => rut !== '');
    expect(new Set(ruts).size).toBe(ruts.length);
  });
});
