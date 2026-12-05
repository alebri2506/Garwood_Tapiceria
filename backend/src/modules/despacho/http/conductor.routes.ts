import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { autenticar, exigirRol } from '../../../shared/http/middlewares.js';
import type { Correo } from '../../../shared/infrastructure/correo.js';
import { descartarTemporales, type AlmacenArchivos, type ArchivoSubido } from '../../../shared/infrastructure/archivos.js';
import { erroresSubida, leerDatos, subida } from '../../comercial/http/subida.js';
import { agendaConductor, INCIDENCIAS_RECOJO, registrarRecojo, rutaDelDia } from '../application/conductor.js';
import { cerrarDia, INCIDENCIAS_ENTREGA, iniciarRecorrido, MEDIOS_COBRO, registrarEntrega, sacarDeLaRuta } from '../application/salidas.js';
import { piezaSchema } from '../../comercial/http/plantillas.routes.js';

const recojoSchema = z.discriminatedUnion('resultado', [
  z.object({ resultado: z.literal('realizado'), piezas: z.array(piezaSchema).min(1, 'Marque las piezas que recoge.').max(60) }),
  z.object({ resultado: z.literal('fallido'), incidencia: z.enum(INCIDENCIAS_RECOJO, { errorMap: () => ({ message: 'Elija qué pasó.' }) }), detalle: z.string().trim().max(200).optional() }),
]);

// D4 (decisiones AD): sin firma; la foto del mueble entregado es la prueba.
const entregaSchema = z.discriminatedUnion('resultado', [
  z.object({
    resultado: z.literal('entregada'),
    piezas: z.array(piezaSchema).min(1, 'Marque las piezas que entregó.').max(60),
    cobro: z.object({ metodo: z.enum(MEDIOS_COBRO, { errorMap: () => ({ message: 'Elija cómo cobró.' }) }), monto: z.number().positive('Indique cuánto cobró.'), detalle: z.string().trim().max(120).optional() }).optional(),
    // Entrega con observación (piezas distintas, rechaza una pieza): queda anotada para el Administrador.
    observacion: z.string().trim().max(200).optional(),
  }),
  z.object({ resultado: z.literal('fallida'), incidencia: z.enum(INCIDENCIAS_ENTREGA, { errorMap: () => ({ message: 'Elija qué pasó.' }) }), detalle: z.string().trim().max(200).optional() }),
]);

/** App del conductor (D1–D5): solo el rol Conductor (RG-07). Por ahora, los recojos del día (decisiones T). */
export function conductorRoutes(deps: { correo: Correo; almacen: AlmacenArchivos }) {
  const r = Router();
  r.use(autenticar, exigirRol('Conductor'));

  r.get('/ruta', async (req, res) => { res.json(await rutaDelDia(new Date(), req.usuario!.id, deps.almacen)); });
  // D2 «Iniciar el recorrido»: su salida de hoy pasa a «En ruta» (decisiones AC).
  // D2: las piezas que cargó de cada pedido quedan en la bitácora de la salida (decisiones AT).
  r.post('/salida/iniciar', async (req, res) => {
    const c = z.object({ cargas: z.array(z.object({ codigo: z.string().max(20), piezas: z.number().int().min(0).max(999) })).max(50).optional() }).safeParse(req.body ?? {});
    res.json(await iniciarRecorrido({ usuarioId: req.usuario!.id, ip: req.ip }, new Date(), c.success ? c.data.cargas ?? [] : []));
  });
  // D5 «Volví al taller: cerrar el día» (decisiones AE): sus salidas de hoy pasan a «Cerrada» y llega el resumen.
  r.post('/salida/cerrar', async (req, res) => { res.json(await cerrarDia({ usuarioId: req.usuario!.id, ip: req.ip }, deps.correo)); });
  // D2b «Sacar de la ruta» (decisiones AE): faltan piezas al cargar; vuelve a «Por entregar» como prioridad.
  r.post('/entregas/:id/sacar', async (req, res) => {
    const motivo = typeof req.body?.motivo === 'string' ? req.body.motivo.slice(0, 200) : undefined;
    await sacarDeLaRuta(Number(req.params.id), motivo, { usuarioId: req.usuario!.id, ip: req.ip }, deps.correo);
    res.json({ ok: true });
  });
  // Otros días, solo para mirar (decisiones X): ?desde=AAAA-MM-DD&hasta=AAAA-MM-DD (hasta 7 días).
  r.get('/agenda', async (req, res) => {
    const q = z.object({ desde: z.string(), hasta: z.string() }).safeParse(req.query);
    if (!q.success) { res.status(400).json({ mensaje: 'Indique desde y hasta.' }); return; }
    res.json(await agendaConductor(q.data, new Date(), req.usuario!.id));
  });
  // D4: «datos» JSON con el resultado + fotos del mueble entregado (campo «fotos»). Sin foto del pago (decisiones AL).
  r.post('/entregas/:id', subida().any(), erroresSubida, async (req: Request, res: Response) => {
    const archivos = (req.files as ArchivoSubido[] | undefined) ?? [];
    try {
      const { datos, error } = leerDatos(req.body.datos ?? '{}', entregaSchema);
      if (error) { res.status(400).json(error); return; }
      await registrarEntrega(Number(req.params.id), datos!, archivos.filter((f) => f.fieldname === 'fotos'), { usuarioId: req.usuario!.id, ip: req.ip }, deps);
      res.json({ ok: true });
    } finally {
      await descartarTemporales(archivos);
    }
  });
  // D3: «datos» JSON con el resultado + fotos (campo «fotos»).
  r.post('/recojos/:id', subida().any(), erroresSubida, async (req: Request, res: Response) => {
    const fotos = (req.files as ArchivoSubido[] | undefined) ?? [];
    try {
      const { datos, error } = leerDatos(req.body.datos ?? '{}', recojoSchema);
      if (error) { res.status(400).json(error); return; }
      await registrarRecojo(Number(req.params.id), datos!, fotos.filter((f) => f.fieldname === 'fotos'), { usuarioId: req.usuario!.id, ip: req.ip }, deps);
      res.json({ ok: true });
    } finally {
      await descartarTemporales(fotos);
    }
  });
  return r;
}
