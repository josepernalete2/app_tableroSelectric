import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import prisma from '../db.js';
import { calcularCensoCarga } from '../utils/calculoCensoCarga.js';

function slugify(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || `item-${Date.now()}`;
}

export async function ensureCatalogoSeeded() {
  const count = await prisma.catalogoArtefacto.count();
  if (count > 0) return;

  const catalogPath = path.resolve(process.cwd(), 'prisma', 'data', 'catalogo_censo_carga.json');
  if (!fs.existsSync(catalogPath)) return;

  const rawCatalog = JSON.parse(fs.readFileSync(catalogPath, 'utf-8'));
  const artefactos = Array.isArray(rawCatalog?.artefactos) ? rawCatalog.artefactos : [];

  for (const item of artefactos) {
    if (!item?.slug || !item?.nombre) continue;
    await prisma.catalogoArtefacto.upsert({
      where: { slug: String(item.slug) },
      update: {},
      create: {
        slug: String(item.slug),
        nombre: String(item.nombre),
        categoria: String(item.categoria || 'General'),
        perfil: String(item.perfil || 'AMBOS').toUpperCase(),
        watts: Number(item.watts) || 0,
        horasDia: Number(item.horasDia) > 0 ? Number(item.horasDia) : 1,
        horasEstimadas: Boolean(item.horasEstimadas),
        esSistema: item.esSistema !== undefined ? Boolean(item.esSistema) : true,
        activo: true
      }
    });
  }
}

export async function listarCatalogoController(req, res, next) {
  try {
    await ensureCatalogoSeeded();
    const artefactos = await prisma.catalogoArtefacto.findMany({
      where: { activo: true },
      orderBy: [{ categoria: 'asc' }, { nombre: 'asc' }]
    });
    res.json({ ok: true, artefactos });
  } catch (err) {
    next(err);
  }
}

export async function crearCatalogoArtefactoController(req, res, next) {
  try {
    const { nombre, categoria, perfil, watts, horasDia, horasEstimadas, slug } = req.body || {};
    if (!nombre || !String(nombre).trim()) {
      return res.status(400).json({ ok: false, error: 'El nombre del artefacto es obligatorio.' });
    }

    const cleanName = String(nombre).trim();
    const baseSlug = slug ? slugify(slug) : slugify(cleanName);
    const existing = await prisma.catalogoArtefacto.findUnique({ where: { slug: baseSlug } });
    const finalSlug = existing ? `${baseSlug}-${Date.now().toString(36)}` : baseSlug;

    const artefacto = await prisma.catalogoArtefacto.create({
      data: {
        slug: finalSlug,
        nombre: cleanName,
        categoria: String(categoria || 'General').trim(),
        perfil: String(perfil || 'AMBOS').toUpperCase(),
        watts: Number(watts) || 0,
        horasDia: Number(horasDia) > 0 ? Number(horasDia) : 1,
        horasEstimadas: Boolean(horasEstimadas),
        esSistema: false,
        activo: true
      }
    });

    res.status(201).json({ ok: true, artefacto });
  } catch (err) {
    next(err);
  }
}

export async function actualizarCatalogoArtefactoController(req, res, next) {
  try {
    const { id } = req.params;
    const existing = await prisma.catalogoArtefacto.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ ok: false, error: 'Artefacto del catálogo no encontrado.' });
    }

    const { nombre, categoria, perfil, watts, horasDia, horasEstimadas, activo } = req.body || {};
    const artefacto = await prisma.catalogoArtefacto.update({
      where: { id },
      data: {
        ...(nombre !== undefined ? { nombre: String(nombre).trim() } : {}),
        ...(categoria !== undefined ? { categoria: String(categoria).trim() } : {}),
        ...(perfil !== undefined ? { perfil: String(perfil).toUpperCase() } : {}),
        ...(watts !== undefined ? { watts: Number(watts) || 0 } : {}),
        ...(horasDia !== undefined ? { horasDia: Number(horasDia) > 0 ? Number(horasDia) : 1 } : {}),
        ...(horasEstimadas !== undefined ? { horasEstimadas: Boolean(horasEstimadas) } : {}),
        ...(activo !== undefined ? { activo: Boolean(activo) } : {})
      }
    });

    res.json({ ok: true, artefacto });
  } catch (err) {
    next(err);
  }
}

export async function eliminarCatalogoArtefactoController(req, res, next) {
  try {
    const { id } = req.params;
    const existing = await prisma.catalogoArtefacto.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ ok: false, error: 'Artefacto del catálogo no encontrado.' });
    }

    const artefacto = await prisma.catalogoArtefacto.update({
      where: { id },
      data: { activo: false }
    });

    res.json({ ok: true, artefacto });
  } catch (err) {
    next(err);
  }
}

export async function listarCensosPorProyectoController(req, res, next) {
  try {
    const { proyectoId } = req.params;
    const censos = await prisma.censoCarga.findMany({
      where: { proyectoId, deletedAt: null },
      orderBy: { createdAt: 'desc' }
    });
    res.json({ ok: true, censos });
  } catch (err) {
    next(err);
  }
}

export async function crearCensoCargaController(req, res, next) {
  try {
    const body = req.body || {};
    if (!body.proyectoId) {
      return res.status(400).json({ ok: false, error: 'proyectoId es obligatorio.' });
    }
    if (!body.nombre || !String(body.nombre).trim()) {
      return res.status(400).json({ ok: false, error: 'El nombre del censo es obligatorio.' });
    }

    const items = Array.isArray(body.items) ? body.items : [];
    const configBaterias = body.configBaterias || null;
    const resumenCalculado = calcularCensoCarga({
      factorPotencia: body.factorPotencia ?? 0.9,
      factorDemanda: body.factorDemanda ?? 0.7,
      diasMes: body.diasMes ?? 30,
      divisorKwhKva: body.divisorKwhKva ?? 300,
      tensionNominal: body.tensionNominal ?? null,
      fases: body.fases ?? 2,
      items,
      configBaterias
    });

    const censo = await prisma.censoCarga.create({
      data: {
        id: body.id || crypto.randomUUID(),
        nombre: String(body.nombre).trim(),
        perfil: String(body.perfil || 'RESIDENCIAL').toUpperCase(),
        descripcion: body.descripcion ?? null,
        tableroId: body.tableroId ?? null,
        tableroNombre: body.tableroNombre ?? null,
        factorPotencia: Number(body.factorPotencia) > 0 ? Number(body.factorPotencia) : 0.9,
        factorDemanda: Number(body.factorDemanda) > 0 ? Number(body.factorDemanda) : 0.7,
        diasMes: parseInt(body.diasMes, 10) > 0 ? parseInt(body.diasMes, 10) : 30,
        divisorKwhKva: Number(body.divisorKwhKva) > 0 ? Number(body.divisorKwhKva) : 300,
        tensionNominal: body.tensionNominal !== undefined && body.tensionNominal !== null && body.tensionNominal !== ''
          ? Number(body.tensionNominal)
          : null,
        fases: parseInt(body.fases, 10) || 2,
        items,
        configBaterias,
        resumenCalculado,
        version: 1,
        proyectoId: body.proyectoId,
        empresaId: body.empresaId ?? null
      }
    });

    res.status(201).json({ ok: true, censo });
  } catch (err) {
    next(err);
  }
}

export async function actualizarCensoCargaController(req, res, next) {
  try {
    const { id } = req.params;
    const existing = await prisma.censoCarga.findUnique({ where: { id } });
    if (!existing || existing.deletedAt) {
      return res.status(404).json({ ok: false, error: 'Censo de carga no encontrado.' });
    }

    const body = req.body || {};
    const mergedInput = {
      nombre: body.nombre !== undefined ? String(body.nombre).trim() : existing.nombre,
      perfil: body.perfil !== undefined ? String(body.perfil).toUpperCase() : existing.perfil,
      descripcion: body.descripcion !== undefined ? body.descripcion : existing.descripcion,
      tableroId: body.tableroId !== undefined ? body.tableroId : existing.tableroId,
      tableroNombre: body.tableroNombre !== undefined ? body.tableroNombre : existing.tableroNombre,
      factorPotencia: body.factorPotencia !== undefined ? (Number(body.factorPotencia) > 0 ? Number(body.factorPotencia) : 0.9) : existing.factorPotencia,
      factorDemanda: body.factorDemanda !== undefined ? (Number(body.factorDemanda) > 0 ? Number(body.factorDemanda) : 0.7) : existing.factorDemanda,
      diasMes: body.diasMes !== undefined ? (parseInt(body.diasMes, 10) > 0 ? parseInt(body.diasMes, 10) : 30) : existing.diasMes,
      divisorKwhKva: body.divisorKwhKva !== undefined ? (Number(body.divisorKwhKva) > 0 ? Number(body.divisorKwhKva) : 300) : existing.divisorKwhKva,
      tensionNominal: body.tensionNominal !== undefined
        ? (body.tensionNominal !== null && body.tensionNominal !== '' ? Number(body.tensionNominal) : null)
        : existing.tensionNominal,
      fases: body.fases !== undefined ? (parseInt(body.fases, 10) || 2) : existing.fases,
      items: body.items !== undefined ? (Array.isArray(body.items) ? body.items : []) : existing.items,
      configBaterias: body.configBaterias !== undefined ? body.configBaterias : existing.configBaterias
    };

    const resumenCalculado = calcularCensoCarga(mergedInput);

    const censo = await prisma.censoCarga.update({
      where: { id },
      data: {
        ...mergedInput,
        resumenCalculado,
        version: (existing.version || 1) + 1
      }
    });

    res.json({ ok: true, censo });
  } catch (err) {
    next(err);
  }
}

export async function eliminarCensoCargaController(req, res, next) {
  try {
    const { id } = req.params;
    const existing = await prisma.censoCarga.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ ok: false, error: 'Censo de carga no encontrado.' });
    }

    const censo = await prisma.censoCarga.update({
      where: { id },
      data: {
        deletedAt: new Date(),
        version: (existing.version || 1) + 1
      }
    });

    res.json({ ok: true, censo });
  } catch (err) {
    next(err);
  }
}
