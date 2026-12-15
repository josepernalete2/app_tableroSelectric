import bcrypt from 'bcryptjs';
import prisma from '../db.js';

/**
 * POST /api/subestaciones
 * Guarda de forma nativa un registro de inspección de subestación en PostgreSQL.
 * Incluye comprobación previa de existencia de Proyecto y Empresa para evitar P2025.
 */
export const crearInspeccionSubestacion = async (req, res, next) => {
  try {
    const {
      id,
      nombre,
      ubicacion,
      fecha,
      hora,
      inspector,
      nivelTension,
      estadoEntorno,
      obrasCiviles,
      equiposPrincipales,
      puestaTierra,
      edificioControl,
      firmaInspector,
      firmaSupervisor,
      empresaId,
      proyectoId
    } = req.body;

    // Validar campos obligatorios
    if (!id || !nombre || !proyectoId) {
      return res.status(400).json({
        ok: false,
        error: 'Los campos id, nombre y proyectoId son requeridos.'
      });
    }

    // Comprobación previa de la existencia del Proyecto en PostgreSQL
    const proyectoExiste = await prisma.proyecto.findUnique({
      where: { id: proyectoId }
    });

    if (!proyectoExiste) {
      console.warn(`[AF WARNING] La subestación depende del proyecto '${proyectoId}' que no existe aún en el servidor.`);
      return res.status(422).json({
        error: 'Falta dependencia',
        detalle: 'El proyecto asociado no existe en el servidor todavía'
      });
    }

    // Comprobación previa de la existencia de Empresa
    let empresaExiste = null;
    if (empresaId) {
      empresaExiste = await prisma.empresa.findUnique({
        where: { id: empresaId }
      });
    }

    const enrichedEntorno = {
      ...(estadoEntorno && typeof estadoEntorno === 'object' ? estadoEntorno : {}),
      ...(req.body.tipoElemento ? { __tipoElemento: req.body.tipoElemento } : {}),
      ...(req.body.codigo ? { __codigo: req.body.codigo } : {}),
      ...(req.body.foto !== undefined ? { __foto: req.body.foto } : {}),
      ...(req.body.fotoSecundaria !== undefined ? { __fotoSecundaria: req.body.fotoSecundaria } : {})
    };

    const payloadData = {
      nombre,
      ubicacion: ubicacion || '',
      fecha: fecha || '',
      hora: hora || '',
      inspector: inspector || '',
      nivelTension: nivelTension || '',
      estadoEntorno: enrichedEntorno,
      obrasCiviles: obrasCiviles || {},
      equiposPrincipales: equiposPrincipales || {},
      puestaTierra: puestaTierra || {},
      edificioControl: edificioControl || {},
      firmaInspector: firmaInspector || null,
      firmaSupervisor: firmaSupervisor || null,
      proyecto: {
        connect: { id: proyectoId }
      },
      ...(empresaExiste ? { empresa: { connect: { id: empresaId } } } : {})
    };

    // Inserción o actualización de inspección visual de subestación en PostgreSQL
    const nuevaInspeccion = await prisma.subestacion.upsert({
      where: { id: id || '' },
      update: payloadData,
      create: {
        id,
        ...payloadData
      }
    });

    return res.status(201).json({
      ok: true,
      message: 'Inspección de subestación registrada con éxito en el servidor.',
      data: nuevaInspeccion
    });

  } catch (error) {
    console.error('Error en crearInspeccionSubestacion:', error);
    next(error);
  }
};

/**
 * DELETE /api/subestaciones/:id
 * Elimina una inspección de subestación de la base de datos validando contraseña de ADMIN.
 */
export const eliminarInspeccionSubestacion = async (req, res, next) => {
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

    // Verificar si existe
    const subestacion = await prisma.subestacion.findUnique({
      where: { id }
    });

    if (!subestacion) {
      return res.status(404).json({ ok: false, error: 'Inspección de subestación no encontrada.' });
    }

    // Eliminar la inspección de subestación
    await prisma.subestacion.delete({
      where: { id }
    });

    return res.status(200).json({ ok: true, message: 'Inspección de subestación eliminada con éxito.' });
  } catch (error) {
    console.error('Error en eliminarInspeccionSubestacion:', error);
    next(error);
  }
};

