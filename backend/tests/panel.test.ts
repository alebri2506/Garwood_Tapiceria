import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { crearApp } from '../src/app.js';
import { prisma } from '../src/shared/infrastructure/prisma.js';
import { ConsolaCorreo } from '../src/shared/infrastructure/correo.js';
import { diasDelRango, margenDe, rangosDeComparacion, ultimos12Meses, variacion } from '../src/modules/panel/domain/periodos.js';

const app = crearApp({ correo: new ConsolaCorreo() });
const tokenDe = async (identificador: string) =>
  (await request(app).post('/api/auth/login').send({ identificador, contrasena: process.env.SEED_CONTRASENA })).body.token as string;

afterAll(() => prisma.$disconnect());

describe('A21 · periodos de comparación (decisiones C.7)', () => {
  it('compara los mismos días del mes anterior y del mismo mes del año pasado', () => {
    expect(rangosDeComparacion('2026-10-13')).toEqual({
      actual: { desde: '2026-10-01', hasta: '2026-10-13' },
      mesAnterior: { desde: '2026-09-01', hasta: '2026-09-13' },
      anioPasado: { desde: '2025-10-01', hasta: '2025-10-13' },
    });
  });

  it('si el mes anterior es más corto, se corta en su último día', () => {
    expect(rangosDeComparacion('2026-03-31').mesAnterior).toEqual({ desde: '2026-02-01', hasta: '2026-02-28' });
    expect(rangosDeComparacion('2028-03-30').mesAnterior).toEqual({ desde: '2028-02-01', hasta: '2028-02-29' }); // bisiesto
  });

  it('en enero, el mes anterior es diciembre del año pasado', () => {
    expect(rangosDeComparacion('2027-01-05').mesAnterior).toEqual({ desde: '2026-12-01', hasta: '2026-12-05' });
  });

  it('el gráfico de 12 meses termina en el mes en curso', () => {
    const m = ultimos12Meses('2026-10-13');
    expect(m).toHaveLength(12);
    expect(m[0]).toBe('2025-11');
    expect(m[11]).toBe('2026-10');
  });

  it('el día a día va del 1 a hoy', () => {
    expect(diasDelRango({ desde: '2026-10-01', hasta: '2026-10-03' })).toEqual(['2026-10-01', '2026-10-02', '2026-10-03']);
  });

  it('sin base para comparar no hay variación (no se inventa un %)', () => {
    expect(variacion(500, 0)).toBeNull();
    expect(variacion(109, 100)).toBe(9);
    expect(variacion(90, 100)).toBe(-10);
  });

  it('margen bruto = cobrado − materiales − transporte', () => {
    expect(margenDe({ cobrado: 1140, materiales: 310.5, transporte: 30 })).toBe(799.5);
  });
});

describe('A1 Panel y A21 Estadísticas · API', () => {
  it('solo el Administrador los ve (RG-07)', async () => {
    const cliente = await tokenDe('laura.mendez@correo.com');
    const tapicero = await tokenDe('tapicero');
    for (const ruta of ['/api/admin/panel/hoy', '/api/admin/panel/estadisticas']) {
      expect((await request(app).get(ruta)).status).toBe(401);
      expect((await request(app).get(ruta).set('Authorization', `Bearer ${cliente}`)).status).toBe(403);
      expect((await request(app).get(ruta).set('Authorization', `Bearer ${tapicero}`)).status).toBe(403);
    }
  });

  it('el panel trae lo de hoy', async () => {
    const res = await request(app).get('/api/admin/panel/hoy').set('Authorization', `Bearer ${await tokenDe('admin')}`);
    expect(res.status).toBe(200);
    expect(res.body.ahora.fecha).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(res.body.dia).toMatchObject({ citas: expect.any(Object), recojos: expect.any(Object), entregas: expect.any(Object), cobrado: expect.any(Object), solicitudes: expect.any(Object) });
    for (const k of ['agenda', 'salidas', 'recojos', 'material', 'porConfirmar']) expect(Array.isArray(res.body[k])).toBe(true);
    expect(res.body.taller).toMatchObject({ enTrabajo: expect.any(Number), terminadosHoy: expect.any(Number) });
  });

  it('sin fecha prometida ni «atrasado» (decisiones S): solo resalta lo que lleva más de pedido.plazo_dias', async () => {
    const res = await request(app).get('/api/admin/panel/hoy').set('Authorization', `Bearer ${await tokenDe('admin')}`);
    const plazo = Number((await prisma.parametro.findUniqueOrThrow({ where: { clave: 'pedido.plazo_dias' } })).valor);
    expect(res.body.taller).not.toHaveProperty('atrasados');
    expect(res.body.taller.plazoDias).toBe(plazo);
    const largos = res.body.taller.largos as { estado: string; dias: number; prometido?: string }[];
    for (const p of largos) {
      expect(['Listo para producir', 'En producción']).toContain(p.estado);
      expect(p.dias).toBeGreaterThan(plazo);
      expect(p).not.toHaveProperty('prometido');
    }
    // De más a menos días.
    expect(largos.map((p) => p.dias)).toEqual([...largos.map((p) => p.dias)].sort((a, b) => b - a));
  });

  it('las estadísticas comparan tres periodos y traen las dos series', async () => {
    const res = await request(app).get('/api/admin/panel/estadisticas').set('Authorization', `Bearer ${await tokenDe('admin')}`);
    expect(res.status).toBe(200);
    expect(res.body.resumen.actual).toMatchObject({ cobrado: expect.any(Number), ventas: expect.any(Number), margen: expect.any(Number) });
    expect(res.body.serieMeses).toHaveLength(12);
    expect(res.body.serieDia.length).toBeGreaterThan(0);
    // La suma de los porcentajes de las formas de pago no se pasa de 100 (redondeo aparte).
    const pct = res.body.formasPago.formas.reduce((t: number, f: { pct: number }) => t + f.pct, 0);
    expect(pct).toBeLessThanOrEqual(102);
  });
});
