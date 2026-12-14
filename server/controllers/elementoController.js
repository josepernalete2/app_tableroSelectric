import bcrypt from 'bcryptjs';
import prisma from '../db.js';
import { calcularCorrientesTrafo, normalizarTipoConexion } from '../utils/calculoTransformador.js';

/**
 * Validador y sanitizador de fotos en el servidor para evitar que Prisma falle
 * ante cadenas Base64 incompletas, truncadas (ej. 'base64,/') o sobredimensionadas.
 */
export function sanitizeFotoServer(foto) {
  if (!foto || typeof foto !== 'string') return null;
  const trimmed = foto.trim();
  if (trimmed === '' || trimmed === 'null' || trimmed === 'undefined') return null;

  if (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('/api/sync/image?key=') ||
    trimmed.startsWith('/api/sync/image/') ||
    trimmed.startsWith('/uploads/') ||
    trimmed.startsWith('blob:')
  ) {
    return trimmed;
  }

  if (trimmed.startsWith('data:image/')) {
    const commaIndex = trimmed.indexOf(',');
    if (commaIndex === -1) {
      console.warn('[SERVER ELEMENTO] ⚠️ DataURL sin separador coma. Descartando.');
      return null;
    }
    const base64Data = trimmed.substring(commaIndex + 1).trim();
    if (base64Data.length < 50 || base64Data === '/' || base64Data.endsWith(',/') || (base64Data.startsWith('/') && base64Data.length < 100)) {
      console.warn('[SERVER ELEMENTO] ⚠️ Foto base64 incompleta o truncada recibida. Omitiendo foto para evitar error de Prisma.');
      return null;
    }
    if (base64Data.length > 14 * 1024 * 1024) {
      console.warn('[SERVER ELEMENTO] ⚠️ Foto base64 excede límite permitido (14MB). Descartando.');
      return null;
    }
    return trimmed;
  }

  return null;
}

export const VALID_TIPOS_ELEMENTO = [
  'TABLERO', 'PUNTO_SUMINISTRO', 'SUBESTACION', 'TRANSFORMADOR',
  'GENERADOR', 'PUESTA_TIERRA', 'TRANSFER', 'PUNTO_MEDICION',
  'CCM', 'BANCO_CONDENSADOR', 'VARIADOR_FRECUENCIA', 'AMBIENTAL_FISICA', 'TERMOGRAFICA',
  'SISTEMA_ATERRAMIENTO', 'TANQUE_COMBUSTIBLE', 'OTRO'
];

export function cleanTipoElemento(tipo) {
  if (!tipo || typeof tipo !== 'string') return 'TABLERO';
  const clean = tipo.trim().toUpperCase();
  return VALID_TIPOS_ELEMENTO.includes(clean) ? clean : 'TABLERO';
}

/**
 * POST /api/elementos-unifilares
 * Registra un ElementoUnifilar en PostgreSQL con auto-resuelto de Proyecto y Empresa (P2025 prevention).
 */
export const crearElementoUnifilar = async (req, res, next) => {
  try {
    const {
      id,
      codigo,
      nombre,
      tipoElemento,
      ubicacion,
      alimentadoPor,
      observacionesGenerales,
      datosTecnicos,
      proyectoId,
      empresaId,
      fotoUrl
    } = req.body;

    // 1. Auto-Healing y normalización estricta a MAYÚSCULAS
    const cleanNombre = String(nombre || req.body.codigo || req.body.tag || 'Elemento Unifilar').trim().toUpperCase() || 'ELEMENTO UNIFILAR';
    const cleanTipo = cleanTipoElemento(tipoElemento);
    const cleanUbicacion = ubicacion ? String(ubicacion).trim().toUpperCase() : 'SIN UBICACIÓN';
    let cleanAlimentadoPor = alimentadoPor ? String(alimentadoPor).trim().toUpperCase() : '';
    const explicitClearParent =
    req.body.alimentadoPorId === null ||
    req.body.alimentadoPorId === '' ||
    req.body.limpiarAlimentadores === true ||
    req.body.limpiarAlimentadores === 'true' ||
    (('alimentadoPor' in req.body) && (req.body.alimentadoPor === null || String(req.body.alimentadoPor).trim() === ''));

  let cleanAlimentadoPorId = explicitClearParent && !req.body.alimentadoPorId
    ? null
    : (req.body.alimentadoPorId || null);
    const cleanAlimentaA = req.body.alimentaA ? String(req.body.alimentaA).trim().toUpperCase() : '';
    let cleanAlimentaAIds = [];
    if (req.body.alimentaAIds) {
      if (Array.isArray(req.body.alimentaAIds)) {
        cleanAlimentaAIds = req.body.alimentaAIds;
      } else if (typeof req.body.alimentaAIds === 'string') {
        try {
          const parsed = JSON.parse(req.body.alimentaAIds);
          if (Array.isArray(parsed)) cleanAlimentaAIds = parsed;
        } catch {
          cleanAlimentaAIds = req.body.alimentaAIds.split(',').map(s => s.trim()).filter(Boolean);
        }
      }
    }
    const cleanBreakerMarca = req.body.breakerMarca ? String(req.body.breakerMarca).trim().toUpperCase() : '';
    const cleanBreakerTipo = req.body.breakerTipo ? String(req.body.breakerTipo).trim().toUpperCase() : '';
    const cleanCalibre = req.body.calibreConductor ? String(req.body.calibreConductor).trim().toUpperCase() : '';
    const cleanCircuitoOrigen = req.body.circuitoOrigen ? String(req.body.circuitoOrigen).trim().toUpperCase() : '';
    const cleanObservaciones = observacionesGenerales ? String(observacionesGenerales).trim().toUpperCase() : '';

    const targetProyectoId = proyectoId;
    if (!targetProyectoId) {
      return res.status(400).json({
        ok: false,
        error: 'El campo proyectoId es obligatorio para registrar un elemento.'
      });
    }

    const proyectoExiste = await prisma.proyecto.findUnique({
      where: { id: targetProyectoId }
    });

    if (!proyectoExiste) {
      return res.status(422).json({
        ok: false,
        error: `El proyecto especificado (${targetProyectoId}) no existe en la base de datos.`
      });
    }

    // 3. Comprobación previa de la existencia de la Empresa
    let empresaExiste = null;
    const finalEmpresaId = empresaId || proyectoExiste.empresaId;
    if (finalEmpresaId) {
      empresaExiste = await prisma.empresa.findUnique({
        where: { id: finalEmpresaId }
      });
    }

    // Parsear y auto-curar datosTecnicos
    let parsedDatosTecnicos = {};
    if (datosTecnicos) {
      if (typeof datosTecnicos === 'string') {
        try {
          parsedDatosTecnicos = JSON.parse(datosTecnicos);
        } catch (e) {
          console.error('Error al deserializar datosTecnicos JSON:', e);
          parsedDatosTecnicos = {};
        }
      } else if (typeof datosTecnicos === 'object' && datosTecnicos !== null) {
        parsedDatosTecnicos = { ...datosTecnicos };
      }
    }
    if (codigo && !parsedDatosTecnicos.codigo) {
      parsedDatosTecnicos.codigo = codigo;
    }
    if (req.body.tag && !parsedDatosTecnicos.tag) {
      parsedDatosTecnicos.tag = req.body.tag;
    }
    if (req.body.tension && !parsedDatosTecnicos.tension) parsedDatosTecnicos.tension = req.body.tension;
    if (req.body.voltaje && !parsedDatosTecnicos.tension) parsedDatosTecnicos.tension = req.body.voltaje;
    if (req.body.voltajeAcometida && !parsedDatosTecnicos.tension) parsedDatosTecnicos.tension = req.body.voltajeAcometida;

    // Inyectar estándares COVENIN 159:1997 / CEN 200 si faltan
    if (!parsedDatosTecnicos.tension) parsedDatosTecnicos.tension = '208Y/120 V';
    if (!parsedDatosTecnicos.frecuencia) parsedDatosTecnicos.frecuencia = '60 Hz';
    if (parsedDatosTecnicos.fases === undefined) parsedDatosTecnicos.fases = 3;
    if (parsedDatosTecnicos.maxPoles === undefined) parsedDatosTecnicos.maxPoles = 42;
    if (!parsedDatosTecnicos.norma) parsedDatosTecnicos.norma = 'COVENIN 159:1997 / CEN 200';
    if (!Array.isArray(parsedDatosTecnicos.circuits)) {
      parsedDatosTecnicos.circuits = Array.isArray(parsedDatosTecnicos.circuitos) ? parsedDatosTecnicos.circuitos : [];
    }

    // Determinar la foto y sanitizar para evitar rechazo de Prisma
    let finalFoto = req.body.foto || fotoUrl || null;
    if (req.file && req.file.buffer) {
      finalFoto = `data:${req.file.mimetype || 'image/jpeg'};base64,${req.file.buffer.toString('base64')}`;
    } else if (req.file && req.file.filename) {
      finalFoto = `/uploads/${req.file.filename}`;
    } else if (typeof finalFoto === 'string') {
      finalFoto = sanitizeFotoServer(finalFoto);
    }

    const toSafeInt = (val, fallback) => {
      const n = parseInt(val, 10);
      return Number.isFinite(n) ? n : fallback;
    };

    // SI ES TABLERO, APLICAR VALIDACIONES TOLERANTES (Sin arrojar errores bloqueantes)
    if (cleanTipo === 'TABLERO') {
      const maxPolos = toSafeInt(parsedDatosTecnicos.maxPoles, 42);
      const circuits = parsedDatosTecnicos.circuits || [];

      // Validar y ajustar reglas de polos sin interrumpir sincronización
      for (const circ of circuits) {
        const rawNumPolos = circ.numPolos !== undefined ? toSafeInt(circ.numPolos, 1) : (Array.isArray(circ.poles) && circ.poles.length > 0 ? circ.poles.length : 1);
        circ.numPolos = Math.min(Math.max(rawNumPolos, 1), 3);
        const posicionPolo = circ.posicionPolo !== undefined ? toSafeInt(circ.posicionPolo, 1) : (Array.isArray(circ.poles) ? toSafeInt(circ.poles[0], 1) : 1);
        circ.posicionPolo = posicionPolo;

        const requiredPoles = [];
        for (let i = 0; i < circ.numPolos; i++) {
          requiredPoles.push(posicionPolo + i * 2);
        }

        const highestPole = Math.max(...requiredPoles);
        if (highestPole > maxPolos) {
          console.warn(`[AF WARNING] Capacidad de polos excedida (${highestPole} > ${maxPolos}). Ajustando capacidad para acomodar inspección...`);
          parsedDatosTecnicos.maxPoles = highestPole;
        }
      }
    }

    // SI ES TRANSFORMADOR, APLICAR CÁLCULOS ELÉCTRICOS DE CORRIENTES Y NORMALIZAR ESQUEMA
    if (cleanTipo === 'TRANSFORMADOR') {
      const canonConexion = normalizarTipoConexion(
        parsedDatosTecnicos.tipoConexion || parsedDatosTecnicos.conexionTrafo || parsedDatosTecnicos.conexion,
        parsedDatosTecnicos.conexion,
        parsedDatosTecnicos.fases
      );
      parsedDatosTecnicos.tipoConexion = canonConexion;
      parsedDatosTecnicos.conexion = canonConexion;

      const potKva = parsedDatosTecnicos.potenciaKva || parsedDatosTecnicos.kva || req.body.potenciaEstimada;
      const v1 = parsedDatosTecnicos.tensionPrimaria || parsedDatosTecnicos.voltajePrimario;
      const u1 = parsedDatosTecnicos.unidadTensionPrimaria || 'kV';
      const v2 = parsedDatosTecnicos.tensionSecundaria || parsedDatosTecnicos.voltajeSecundario;
      const uPot = parsedDatosTecnicos.unidadPotencia || 'kVA';

      const calculo = calcularCorrientesTrafo({
        potencia: potKva,
        unidadPotencia: uPot,
        tensionPrimaria: v1,
        unidadTensionPrimaria: u1,
        tensionSecundaria: v2,
        tipoConexion: canonConexion,
        fases: parsedDatosTecnicos.fases
      });

      parsedDatosTecnicos.fases = String(calculo.fases);
      parsedDatosTecnicos.corrientePrimariaCalculada = calculo.i1;
      parsedDatosTecnicos.corrienteSecundariaCalculada = calculo.i2;

      if (!parsedDatosTecnicos.amperiosPrimaria && calculo.i1 != null) {
        parsedDatosTecnicos.amperiosPrimaria = String(calculo.i1);
      }
      if (!parsedDatosTecnicos.amperiosSecundaria && calculo.i2 != null) {
        parsedDatosTecnicos.amperiosSecundaria = String(calculo.i2);
      }
      if (calculo.i2 != null) {
        parsedDatosTecnicos.corrienteNominalA = calculo.i2;
        parsedDatosTecnicos.corrienteNominalB = calculo.i2;
        parsedDatosTecnicos.corrienteNominalC = calculo.i2;
        parsedDatosTecnicos.corrienteSecundaria = calculo.i2;
      }
    }

    const finalElementId = id || req.body.localId || (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `elem-${Date.now()}`);

    // Inserción o actualización atómica defensiva en PostgreSQL
    const UUID_V4_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const resolveSafeCircuitPk = (tableroId, rawCircuitId, idx) => {
      if (!rawCircuitId || typeof rawCircuitId !== 'string') return undefined;
      const trimmed = rawCircuitId.trim();
      if (!trimmed || trimmed.startsWith('auto_') || trimmed.startsWith('split_') || trimmed.startsWith('temp_')) {
        return undefined;
      }
      if (UUID_V4_REGEX.test(trimmed)) {
        return `${tableroId}_${trimmed}`;
      }
      return `${tableroId}_${trimmed}_${idx}`;
    };

    const nuevoElemento = await prisma.$transaction(async (tx) => {
      // SI ES TABLERO, APLICAR UPSERT EN TABLA TABLERO
      if (cleanTipo === 'TABLERO') {
        const tension = parsedDatosTecnicos.tension || '208Y/120 V';
        const fases = parsedDatosTecnicos.fases !== undefined ? parseInt(parsedDatosTecnicos.fases, 10) : 3;
        const alimentadorId = parsedDatosTecnicos.alimentadorId || null;

        await tx.tablero.upsert({
          where: { id: finalElementId },
          update: {
            nombre: cleanNombre,
            ubicacion: ubicacion || '',
            maxPolos: parsedDatosTecnicos.maxPoles !== undefined ? parseInt(parsedDatosTecnicos.maxPoles, 10) : 42,
            tension,
            fases,
            alimentadorId,
            proyectoId: targetProyectoId,
            empresaId: finalEmpresaId || null,
            version: { increment: 1 },
            circuitos: {
              deleteMany: {},
              create: (parsedDatosTecnicos.circuits || []).map((c, idx) => ({
                id: resolveSafeCircuitPk(finalElementId, c.id, idx),
                posicionPolo: c.posicionPolo !== undefined ? toSafeInt(c.posicionPolo, 1) : (Array.isArray(c.poles) ? toSafeInt(c.poles[0], 1) : 1),
                numPolos: Math.min(Math.max(c.numPolos !== undefined ? toSafeInt(c.numPolos, 1) : 1, 1), 3),
                amperaje: c.amperaje !== undefined ? (c.amperaje ? parseFloat(c.amperaje) : 0) : (c.breaker?.amp ? parseFloat(c.breaker.amp) : 0),
                descripcion: c.descripcion || c.equipo || 'Circuito de Distribución',
                estado: c.estado || 'ACTIVO',
                elementoDestinoId: c.elementoDestinoId || c.vinculadoId || null,
                tipoElementoDestino: c.tipoElementoDestino || c.tipoDestino || null,
                version: 1
              }))
            }
          },
          create: {
            id: finalElementId,
            nombre: cleanNombre,
            ubicacion: ubicacion || 'General',
            maxPolos: parsedDatosTecnicos.maxPoles !== undefined ? toSafeInt(parsedDatosTecnicos.maxPoles, 42) : 42,
            tension,
            fases,
            alimentadorId,
            proyectoId: targetProyectoId,
            empresaId: finalEmpresaId || null,
            version: 1,
            circuitos: {
              create: (parsedDatosTecnicos.circuits || []).map((c, idx) => ({
                id: resolveSafeCircuitPk(finalElementId, c.id, idx),
                posicionPolo: c.posicionPolo !== undefined ? toSafeInt(c.posicionPolo, 1) : (Array.isArray(c.poles) ? toSafeInt(c.poles[0], 1) : 1),
                numPolos: Math.min(Math.max(c.numPolos !== undefined ? toSafeInt(c.numPolos, 1) : 1, 1), 3),
                amperaje: c.amperaje !== undefined ? (c.amperaje ? parseFloat(c.amperaje) : 0) : (c.breaker?.amp ? parseFloat(c.breaker.amp) : 0),
                descripcion: c.descripcion || c.equipo || 'Circuito de Distribución',
                estado: c.estado || 'ACTIVO',
                elementoDestinoId: c.elementoDestinoId || c.vinculadoId || null,
                tipoElementoDestino: c.tipoElementoDestino || c.tipoDestino || null,
                version: 1
              }))
            }
          }
        });
      }

      const isDeletePhoto = (
        req.body.eliminarFoto === 'true' ||
        req.body.eliminarFoto === true ||
        req.body.deletePhoto === 'true' ||
        req.body.deletePhoto === true ||
        req.body.foto === '__DELETE__' ||
        req.body.fotoUrl === '__DELETE__'
      );

      const updateFotoData = {};
      if (finalFoto && !isDeletePhoto) {
        updateFotoData.foto = finalFoto;
      } else if (isDeletePhoto) {
        updateFotoData.foto = null;
      }

      // Validación topológica defensiva contra bucles y auto-referencias
      if (cleanAlimentadoPorId) {
        if (cleanAlimentadoPorId === finalElementId) {
          cleanAlimentadoPorId = null;
          cleanAlimentadoPor = '';
        } else {
          let currAncestor = cleanAlimentadoPorId;
          let depth = 0;
          let hasCycle = false;
          while (currAncestor && depth < 32) {
            if (currAncestor === finalElementId) {
              hasCycle = true;
              break;
            }
            const anc = await tx.elementoUnifilar.findUnique({
              where: { id: currAncestor },
              select: { alimentadoPorId: true, nombre: true, deletedAt: true }
            });
            if (!anc || anc.deletedAt !== null) {
              if (depth === 0) {
                cleanAlimentadoPorId = null;
                cleanAlimentadoPor = '';
              }
              break;
            }
            if (!cleanAlimentadoPor && depth === 0) {
              cleanAlimentadoPor = anc.nombre;
            }
            currAncestor = anc.alimentadoPorId;
            depth++;
          }
          if (hasCycle) {
            console.warn(`[AF TOPO] Ciclo jerárquico evitado: ${finalElementId} no puede tener como alimentador a su descendiente ${cleanAlimentadoPorId}.`);
            cleanAlimentadoPorId = null;
            cleanAlimentadoPor = '';
          }
        }
      }

      const safeBreakerAmp = req.body.breakerAmperaje !== undefined && req.body.breakerAmperaje !== null && req.body.breakerAmperaje !== ''
        ? (parseFloat(req.body.breakerAmperaje) || 0)
        : 0;
      const safePotencia = req.body.potenciaEstimada !== undefined && req.body.potenciaEstimada !== null
        ? String(req.body.potenciaEstimada)
        : '';

      if (cleanAlimentaA) parsedDatosTecnicos.alimentaA = cleanAlimentaA;
      if (cleanAlimentaAIds.length > 0) parsedDatosTecnicos.alimentaAIds = cleanAlimentaAIds;

      if (explicitClearParent && !cleanAlimentadoPorId) {
        parsedDatosTecnicos.alimentadoPorId = null;
        parsedDatosTecnicos.alimentadorId = null;
      }

      if (existingElement?.alimentadoPorId && existingElement.alimentadoPorId !== cleanAlimentadoPorId) {
        try {
          const prevParent = await tx.elementoUnifilar.findUnique({
            where: { id: existingElement.alimentadoPorId },
            select: { id: true, datosTecnicos: true, version: true }
          });
          if (prevParent?.datosTecnicos && typeof prevParent.datosTecnicos === 'object') {
            const pDt = { ...prevParent.datosTecnicos };
            if (Array.isArray(pDt.alimentaAIds)) {
              pDt.alimentaAIds = pDt.alimentaAIds.filter((cid) => String(cid) !== String(finalElementId));
            }
            if (pDt.salidaCargaId && String(pDt.salidaCargaId) === String(finalElementId)) {
              pDt.salidaCargaId = null;
              pDt.salidaCargaNombre = '';
            }
            await tx.elementoUnifilar.update({
              where: { id: prevParent.id },
              data: { datosTecnicos: pDt, version: (prevParent.version || 1) + 1 }
            });
          }
        } catch {
          // no bloquear actualización principal
        }
      }

      const existingDtForUpdate =
        existingElement?.datosTecnicos &&
        typeof existingElement.datosTecnicos === 'object' &&
        !Array.isArray(existingElement.datosTecnicos)
          ? existingElement.datosTecnicos
          : {};
      const mergedDatosTecnicos = { ...existingDtForUpdate, ...parsedDatosTecnicos };
      if (explicitClearParent) {
        mergedDatosTecnicos.alimentadoPorId = null;
        mergedDatosTecnicos.alimentadorId = null;
        mergedDatosTecnicos.alimentadoPor = '';
      }
      if (isDeletePhoto) {
        mergedDatosTecnicos.foto = null;
        mergedDatosTecnicos.fotoUrl = null;
      }

      const elementoPersistido = await tx.elementoUnifilar.upsert({
        where: { id: finalElementId },
        update: {
          nombre: cleanNombre,
          tipoElemento: cleanTipo,
          ubicacion: cleanUbicacion,
          alimentadoPor: cleanAlimentadoPor,
          alimentadoPorId: cleanAlimentadoPorId,
          ...updateFotoData,
          observacionesGenerales: cleanObservaciones,
          datosTecnicos: mergedDatosTecnicos,
          circuitoOrigen: cleanCircuitoOrigen,
          calibreConductor: cleanCalibre,
          breakerAmperaje: safeBreakerAmp,
          breakerMarca: cleanBreakerMarca,
          breakerTipo: cleanBreakerTipo,
          potenciaEstimada: safePotencia,
          estadoVinculo: ['ACTIVO', 'RESERVA', 'PENDIENTE_CREAR'].includes(req.body.estadoVinculo) ? req.body.estadoVinculo : 'ACTIVO',
          version: { increment: 1 },
          proyecto: {
            connect: { id: targetProyectoId }
          },
          ...(empresaExiste && finalEmpresaId ? { empresa: { connect: { id: finalEmpresaId } } } : {})
        },
        create: {
          id: finalElementId,
          nombre: cleanNombre,
          tipoElemento: cleanTipo,
          ubicacion: cleanUbicacion,
          alimentadoPor: cleanAlimentadoPor,
          alimentadoPorId: cleanAlimentadoPorId,
          foto: isDeletePhoto ? null : (finalFoto || null),
          observacionesGenerales: cleanObservaciones,
          datosTecnicos: parsedDatosTecnicos,
          circuitoOrigen: cleanCircuitoOrigen,
          calibreConductor: cleanCalibre,
          breakerAmperaje: safeBreakerAmp,
          breakerMarca: cleanBreakerMarca,
          breakerTipo: cleanBreakerTipo,
          potenciaEstimada: safePotencia,
          estadoVinculo: ['ACTIVO', 'RESERVA', 'PENDIENTE_CREAR'].includes(req.body.estadoVinculo) ? req.body.estadoVinculo : 'ACTIVO',
          version: 1,
          proyecto: {
            connect: { id: targetProyectoId }
          },
          ...(empresaExiste && finalEmpresaId ? { empresa: { connect: { id: finalEmpresaId } } } : {})
        }
      });

      // BIDIRECCIONALIDAD TOPOLÓGICA: Sincronizar cargas aguas abajo ("ALIMENTA A")
      const safeAlimentaAIds = cleanAlimentaAIds.filter(cid => cid && cid !== finalElementId);
      const isAlimentaSpecified = req.body.alimentaAIds !== undefined || parsedDatosTecnicos.alimentaAIds !== undefined;

      if (isAlimentaSpecified) {
        // Desvincular equipos que antes eran alimentados por finalElementId pero ya no están en safeAlimentaAIds
        // (Preservar TRANSFER cuyas fuentes múltiples normal/emergencia se sincronizan mediante su propio payload)
        await tx.elementoUnifilar.updateMany({
          where: {
            proyectoId: targetProyectoId,
            deletedAt: null,
            alimentadoPorId: finalElementId,
            tipoElemento: { not: 'TRANSFER' },
            id: { notIn: safeAlimentaAIds }
          },
          data: {
            alimentadoPorId: null,
            alimentadoPor: ''
          }
        });

        // Vincular los nuevos equipos aguas abajo
        if (safeAlimentaAIds.length > 0) {
          await tx.elementoUnifilar.updateMany({
            where: {
              proyectoId: targetProyectoId,
              deletedAt: null,
              tipoElemento: { not: 'TRANSFER' },
              id: { in: safeAlimentaAIds }
            },
            data: {
              alimentadoPorId: finalElementId,
              alimentadoPor: cleanNombre
            }
          });
        }
      } else {
        // Actualizar el nombre descriptivo de alimentación en las cargas existentes si el equipo cambió de nombre
        await tx.elementoUnifilar.updateMany({
          where: {
            proyectoId: targetProyectoId,
            deletedAt: null,
            tipoElemento: { not: 'TRANSFER' },
            alimentadoPorId: finalElementId
          },
          data: { alimentadoPor: cleanNombre }
        });
      }

      return elementoPersistido;
    });

    return res.status(200).json({
      ok: true,
      message: 'Elemento unifilar registrado/actualizado exitosamente en el servidor (Auto-Healed).',
      data: nuevoElemento
    });

  } catch (error) {
    console.error('Error en crearElementoUnifilar:', error);
    next(error);
  }
};

/**
 * DELETE /api/elementos-unifilares/:id
 * DELETE /api/elementos/:id
 * Elimina un elemento unifilar (y su tablero/circuitos si es de tipo TABLERO) de forma atómica,
 * validando rol ADMIN y contraseña de administrador.
 */
export const eliminarElementoUnifilar = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!req.user || req.user.role !== 'ADMIN') {
      return res.status(403).json({ ok: false, error: 'Acción permitida únicamente para administradores.' });
    }

    const adminPassword = typeof req.body?.adminPassword === 'string'
      ? req.body.adminPassword
      : (typeof req.headers['x-admin-password'] === 'string'
          ? req.headers['x-admin-password']
          : (typeof req.query?.adminPassword === 'string' ? req.query.adminPassword : ''));

    if (!adminPassword) {
      return res.status(401).json({ ok: false, error: 'Contraseña de administrador incorrecta' });
    }

    const adminUser = await prisma.user.findUnique({ where: { id: req.user.id } });
    const passwordOk = adminUser && adminUser.role === 'ADMIN'
      ? await bcrypt.compare(adminPassword, adminUser.password).catch(() => false)
      : false;

    if (!passwordOk) {
      return res.status(401).json({ ok: false, error: 'Contraseña de administrador incorrecta' });
    }

    await prisma.$transaction(async (tx) => {
      const elemento = await tx.elementoUnifilar.findUnique({
        where: { id }
      });
      const tableroExiste = await tx.tablero.findUnique({ where: { id } });

      if (!elemento && !tableroExiste) {
        throw new Error('NOT_FOUND');
      }

      // Desvincular equipos aguas abajo que dependían de este elemento
      await tx.elementoUnifilar.updateMany({
        where: { alimentadoPorId: id },
        data: { alimentadoPorId: null, alimentadoPor: '' }
      });

      // Eliminar circuitos y alarmas asociadas al tablero si existen
      await tx.circuito.deleteMany({
        where: { tableroId: id }
      });

      await tx.alarma.deleteMany({
        where: { tableroId: id }
      });

      // Si existe registro en tabla tableros, eliminarlo
      if (tableroExiste) {
        await tx.tablero.delete({ where: { id } });
      }

      // Eliminar el elemento unifilar si existe
      if (elemento) {
        await tx.elementoUnifilar.delete({
          where: { id }
        });
      }
    });

    return res.status(200).json({ ok: true, message: 'Elemento unifilar eliminado con éxito.' });
  } catch (error) {
    if (error.message === 'NOT_FOUND') {
      return res.status(404).json({ ok: false, error: 'Elemento unifilar no encontrado.' });
    }
    console.error('Error en eliminarElementoUnifilar:', error);
    next(error);
  }
};

