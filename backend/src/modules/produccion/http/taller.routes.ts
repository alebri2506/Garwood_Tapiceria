import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { autenticar, exigirRol, validar } from '../../../shared/http/middlewares.js';
import type { Correo } from '../../../shared/infrastructure/correo.js';
import { descartarTemporales, type AlmacenArchivos, type ArchivoSubido } from '../../../shared/infrastructure/archivos.js';
import { erroresSubida, leerDatos, subida } from '../../comercial/http/subida.js';
import {
  CAUSAS_MATERIAL, MOTIVOS_PAUSA, MOTIVOS_SIN_USO, iniciarTrabajo, marcarActividad, ordenTaller, ordenesTaller, pausarTrabajo,
  reanudarTrabajo, registrarMateriales, terminarTrabajo,
} from '../application/taller.js';

const pausaSchema = z.object({ motivo: z.enum(MOTIVOS_PAUSA, { errorMap: () => ({ message: 'Elija el motivo.' }) }), detalle: z.string().trim().max(200).optional() });
const usosSchema = z.array(z.object({
  materialId: z.coerce.number().int().positive(), cantidad: z.coerce.number({ invalid_type_error: 'Indique la cantidad.' }).min(0, 'No puede ser negativo.').max(100000),
  motivo: z.enum(MOTIVOS_SIN_USO).optional(), detalle: z.string().trim().max(150).optional(),
})).max(60);
const usosBodySchema = z.object({ materiales: usosSchema.min(1, 'Indique los materiales.') });
const actividadSchema = z.object({ hecha: z.boolean(), horas: z.coerce.number().positive('Anote las horas reales.').max(999).optional(), materiales: usosSchema.optional() });
const cero = z.coerce.number().min(0, 'No puede ser negativo.').max(100000);
const terminarSchema = z.object({
  materiales: z.array(z.object({
    materialId: z.coerce.number().int().positive(), entero: cero.optional(), perdida: cero.optional(), causa: z.enum(CAUSAS_MATERIAL).optional(),
    detalle: z.string().trim().max(120, 'Máximo 120 caracteres.').optional(),
  })).max(100).default([]),
});
const quien = (req: Request) => ({ usuarioId: req.usuario!.id, ip: req.ip });
const codigo = (req: Request) => String(req.params.codigo);

/** App del taller (T1–T3): solo el rol Producción (Tapicero). Todo cambio de estado pasa por la máquina de estados. */
export function tallerRoutes(deps: { correo: Correo; almacen: AlmacenArchivos }) {
  const r = Router();
  r.use(autenticar, exigirRol('Tapicero'));

  r.get('/ordenes', async (_req, res) => { res.json(await ordenesTaller()); });
  r.get('/ordenes/:codigo', async (req, res) => { res.json(await ordenTaller(codigo(req), deps.almacen)); });
  r.post('/ordenes/:codigo/iniciar', async (req, res) => { await iniciarTrabajo(codigo(req), quien(req), deps.correo); res.json({ ok: true }); });
  r.post('/ordenes/:codigo/pausar', validar(pausaSchema), async (req, res) => {
    await pausarTrabajo(codigo(req), req.body.motivo, req.body.detalle, quien(req)); res.json({ ok: true });
  });
  r.post('/ordenes/:codigo/reanudar', async (req, res) => { await reanudarTrabajo(codigo(req), quien(req)); res.json({ ok: true }); });
  r.put('/ordenes/:codigo/actividades/:n', validar(actividadSchema), async (req, res) => {
    res.json(await marcarActividad(codigo(req), Number(req.params.n), req.body, quien(req)));
  });
  // Retirar los materiales de la actividad antes de marcarla, o corregir lo registrado.
  r.put('/ordenes/:codigo/actividades/:n/materiales', validar(usosBodySchema), async (req, res) => {
    res.json(await registrarMateriales(codigo(req), Number(req.params.n), req.body.materiales, quien(req)));
  });
  // T3: fotos finales (campo «fotos») + «datos» JSON con lo que sobró o se arruinó (S.8).
  r.post('/ordenes/:codigo/terminar', subida().any(), erroresSubida, async (req: Request, res: Response) => {
    const fotos = (req.files as ArchivoSubido[] | undefined) ?? [];
    try {
      const { datos, error } = leerDatos(req.body.datos ?? '{}', terminarSchema);
      if (error) { res.status(400).json(error); return; }
      await terminarTrabajo(codigo(req), datos!, fotos.filter((f) => f.fieldname === 'fotos'), quien(req), deps);
      res.json({ ok: true });
    } finally {
      await descartarTemporales(fotos);
    }
  });
  return r;
}
