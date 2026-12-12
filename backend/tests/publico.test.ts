import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { crearApp } from '../src/app.js';
import { prisma } from '../src/shared/infrastructure/prisma.js';
import { ConsolaCorreo } from '../src/shared/infrastructure/correo.js';
import { horarioLegible } from '../src/modules/comercial/application/inicioPublico.js';

const app = crearApp({ correo: new ConsolaCorreo() });

afterAll(() => prisma.$disconnect());

describe('W1 Inicio · datos públicos', () => {
  it('se ve sin iniciar sesión', async () => {
    const res = await request(app).get('/api/publico/inicio');
    expect(res.status).toBe(200);
  });

  it('solo muestra las telas activas y visibles en la web (A15b), como W2', async () => {
    const res = await request(app).get('/api/publico/inicio');
    const esperadas = await prisma.material.findMany({
      where: { categoria: 'tela', activo: true, enWeb: true }, select: { id: true },
    });
    const ids = (res.body.telas as { id: number }[]).map((t) => t.id).sort((a, b) => a - b);
    expect(ids).toEqual(esperadas.map((t) => t.id).sort((a, b) => a - b));
  });

  it('nunca expone precio, stock ni datos internos de la tela (RG-08)', async () => {
    const res = await request(app).get('/api/publico/inicio');
    for (const t of res.body.telas as Record<string, unknown>[]) {
      expect(Object.keys(t).sort()).toEqual(['colorHex', 'familia', 'id', 'nombre', 'numeroColor', 'pattern']);
    }
  });

  it('el horario y la dirección salen de Parámetros (RG-04, decisión AP)', async () => {
    const res = await request(app).get('/api/publico/inicio');
    const valor = async (clave: string) => (await prisma.parametro.findUniqueOrThrow({ where: { clave } })).valor;
    expect(res.body.horario).toEqual({
      dias: 'Lunes a sábado',
      manana: horarioLegible(await valor('agenda.turnos_manana')),
      tarde: horarioLegible(await valor('agenda.turnos_tarde')),
    });
    expect(res.body.direccion).toBe(await valor('taller.direccion'));
  });

  it('el horario se lee sin ceros a la izquierda y con guion largo', () => {
    expect(horarioLegible('09:30-12:00')).toBe('9:30–12:00');
    expect(horarioLegible('15:00-17:00')).toBe('15:00–17:00');
    expect(horarioLegible('9:00–12:00')).toBe('9:00–12:00');
  });
});
