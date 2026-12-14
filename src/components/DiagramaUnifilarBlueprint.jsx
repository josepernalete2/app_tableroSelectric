import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { ZoomIn, ZoomOut, RotateCcw, Maximize, Sparkles, Crop, Check, X, Tag, Layers, Minimize2, Lock, Unlock, MapPin } from 'lucide-react';
import useStore, { getElementCode } from '../store/useStore';
import CustomCombobox from './CustomCombobox';

const CROP_STORAGE_PREFIX = 'selectric_unifilar_crop_';

const parseNodeDt = (node) => {
  const raw = node?.datosTecnicos;
  if (!raw) return {};
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }
  return typeof raw === 'object' ? raw : {};
};

export function getSavedDiagramCrop(proyectoId) {
  if (!proyectoId || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${CROP_STORAGE_PREFIX}${proyectoId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      Number.isFinite(Number(parsed.x)) &&
      Number.isFinite(Number(parsed.y)) &&
      Number(parsed.width) > 40 &&
      Number(parsed.height) > 40
    ) {
      return {
        x: Number(parsed.x),
        y: Number(parsed.y),
        width: Number(parsed.width),
        height: Number(parsed.height)
      };
    }
  } catch {
    return null;
  }
  return null;
}

export function saveDiagramCrop(proyectoId, crop) {
  if (!proyectoId || !crop || typeof window === 'undefined') return;
  const clean = {
    x: Math.round(Number(crop.x)),
    y: Math.round(Number(crop.y)),
    width: Math.max(120, Math.round(Number(crop.width))),
    height: Math.max(100, Math.round(Number(crop.height)))
  };
  try {
    window.localStorage.setItem(`${CROP_STORAGE_PREFIX}${proyectoId}`, JSON.stringify(clean));
    window.dispatchEvent(new CustomEvent('unifilar_crop_updated', { detail: { proyectoId, crop: clean } }));
  } catch {
    // ignore quota errors
  }
}

export function clearDiagramCrop(proyectoId) {
  if (!proyectoId || typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(`${CROP_STORAGE_PREFIX}${proyectoId}`);
    window.dispatchEvent(new CustomEvent('unifilar_crop_updated', { detail: { proyectoId, crop: null } }));
  } catch {
    // ignore
  }
}

/**
 * Calcula las dimensiones de gabinete expandido para un tablero con circuitos activos.
 */
export function getExpandedCabinetMetrics(node) {
  const dt = typeof node?.datosTecnicos === 'string'
    ? (() => { try { return JSON.parse(node.datosTecnicos); } catch { return {}; } })()
    : (node?.datosTecnicos || {});
  const rawCircuits = Array.isArray(node?.circuits) ? node.circuits : (Array.isArray(dt?.circuits) ? dt.circuits : []);
  const activeCircuits = rawCircuits
    .filter((c) => c && ((c.equipo && c.equipo !== 'RESERVA' && c.equipo !== 'DISPONIBLE') || c.breaker?.amp || c.descripcion))
    .slice(0, 14);
  if (activeCircuits.length === 0) return null;
  const rowH = 14;
  const boxW = 216;
  const boxH = Math.max(70, 38 + activeCircuits.length * rowH + 10);
  return { boxW, boxH, activeCircuits, dt };
}

/**
 * Calcula el Bounding Box exacto de los nodos reales, etiquetas técnicas, gabinetes y badges de emergencia,
 * excluyendo la rejilla de fondo (cad-grid) y el lienzo vacío.
 */
export function computeDiagramBounds(nodes = [], getNodeCoords, emergencyLinks = [], opts = {}) {
  if (!Array.isArray(nodes) || nodes.length === 0 || typeof getNodeCoords !== 'function') {
    return { minX: 0, minY: 0, maxX: 800, maxY: 500, width: 800, height: 500, cx: 400, cy: 250 };
  }

  const { viewMode = 'schematic', expandedNodeIds = [] } = opts || {};
  const expandedSet = new Set(expandedNodeIds || []);

  let rawMinX = Infinity;
  let rawMaxX = -Infinity;
  let rawMinY = Infinity;
  let rawMaxY = -Infinity;

  nodes.forEach((n) => {
    const pos = getNodeCoords(n.id);
    if (!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.y)) return;
    const isTab = (n.tipoElemento || 'TABLERO').toUpperCase() === 'TABLERO';
    const isVfd = (n.tipoElemento || '').toUpperCase() === 'VARIADOR_FRECUENCIA';
    const isExp = isTab && (viewMode === 'circuits' || expandedSet.has(n.id));
    const cab = isExp ? getExpandedCabinetMetrics(n) : null;
    const hasKids = Array.isArray(n.children) && n.children.length > 0;

    if (cab) {
      rawMinX = Math.min(rawMinX, pos.x - cab.boxW / 2 - 20);
      rawMaxX = Math.max(rawMaxX, pos.x + cab.boxW / 2 + 25);
      rawMinY = Math.min(rawMinY, pos.y - 52);
      rawMaxY = Math.max(rawMaxY, pos.y + cab.boxH + 40);
    } else if (isVfd) {
      rawMinX = Math.min(rawMinX, pos.x - 110);
      rawMaxX = Math.max(rawMaxX, pos.x + 195);
      rawMinY = Math.min(rawMinY, pos.y - 58);
      rawMaxY = Math.max(rawMaxY, pos.y + 135);
    } else if (hasKids) {
      rawMinX = Math.min(rawMinX, pos.x - 85);
      rawMaxX = Math.max(rawMaxX, pos.x + 175);
      rawMinY = Math.min(rawMinY, pos.y - 58);
      rawMaxY = Math.max(rawMaxY, pos.y + 42);
    } else {
      rawMinX = Math.min(rawMinX, pos.x - 115);
      rawMaxX = Math.max(rawMaxX, pos.x + 115);
      rawMinY = Math.min(rawMinY, pos.y - 56);
      rawMaxY = Math.max(rawMaxY, pos.y + 88);
    }
  });

  (emergencyLinks || []).forEach((link) => {
    const gen = getNodeCoords(link.sourceId);
    const ats = getNodeCoords(link.targetId);
    if (!gen || !ats) return;
    const midX = (gen.x + ats.x) / 2;
    const midY = (gen.y + ats.y) / 2;
    if (Number.isFinite(midX) && Number.isFinite(midY)) {
      rawMinX = Math.min(rawMinX, midX - 55);
      rawMaxX = Math.max(rawMaxX, midX + 55);
      rawMinY = Math.min(rawMinY, midY - 20);
      rawMaxY = Math.max(rawMaxY, midY + 20);
    }
  });

  if (!Number.isFinite(rawMinX) || !Number.isFinite(rawMaxX)) {
    return { minX: 0, minY: 0, maxX: 800, maxY: 500, width: 800, height: 500, cx: 400, cy: 250 };
  }

  const padX = 70;
  const padY = 58;
  const minX = Math.floor(rawMinX - padX);
  const minY = Math.floor(rawMinY - padY);
  const maxX = Math.ceil(rawMaxX + padX);
  const maxY = Math.ceil(rawMaxY + padY);
  const width = Math.max(240, maxX - minX);
  const height = Math.max(180, maxY - minY);

  return {
    minX,
    minY,
    maxX,
    maxY,
    width,
    height,
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2
  };
}

/**
 * Resuelve metadatos eléctricos del tramo Padre -> Hijo (polos, breaker, calibre y fases).
 */
export function resolveLinkMetadata(parentNode, childNode) {
  if (!parentNode || !childNode) return null;
  const pDt = typeof parentNode.datosTecnicos === 'string'
    ? (() => { try { return JSON.parse(parentNode.datosTecnicos); } catch { return {}; } })()
    : (parentNode.datosTecnicos || {});
  const cDt = typeof childNode.datosTecnicos === 'string'
    ? (() => { try { return JSON.parse(childNode.datosTecnicos); } catch { return {}; } })()
    : (childNode.datosTecnicos || {});

  const circuits = Array.isArray(parentNode.circuits) ? parentNode.circuits : (Array.isArray(pDt.circuits) ? pDt.circuits : []);
  const childIdLow = String(childNode.id || '').toLowerCase();
  const childNameLow = String(childNode.nombre || '').toLowerCase().trim();
  const childCodeLow = String(childNode.codigo || '').toLowerCase().trim();

  const matchedCircuit = circuits.find((c) => {
    if (!c) return false;
    if (String(c.elementoDestinoId || '').toLowerCase() === childIdLow) return true;
    if (String(c.vinculadoId || '').toLowerCase() === childIdLow) return true;
    if (Array.isArray(c.elementosConectados) && c.elementosConectados.some((d) => String(d?.id || '').toLowerCase() === childIdLow)) return true;
    if (Array.isArray(c.destinos) && c.destinos.some((d) => String(d?.id || '').toLowerCase() === childIdLow)) return true;
    const eqLow = String(c.equipo || '').toLowerCase().trim();
    return Boolean(eqLow && (eqLow === childNameLow || (childCodeLow && eqLow === childCodeLow)));
  });

  const polosArr = Array.isArray(matchedCircuit?.poles) && matchedCircuit.poles.length > 0
    ? matchedCircuit.poles
    : (Array.isArray(childNode.origenPolos) ? childNode.origenPolos : (Array.isArray(cDt.origenPolos) ? cDt.origenPolos : []));
  const polosTxt = polosArr.length > 0
    ? polosArr.join('-')
    : (matchedCircuit?.posicionPolo || childNode.alimentadoPorDetalle || '');

  const bp = childNode.breakerPrincipal || cDt.breakerPrincipal || {};
  const brkAmp = matchedCircuit?.breaker?.amp || bp.amp || cDt.amperajePrincipal || cDt.capacidadAmperios || '';
  const brkPoles = (Array.isArray(matchedCircuit?.poles) && matchedCircuit.poles.length > 1)
    ? matchedCircuit.poles.length
    : (bp.polos || '');
  const breakerTxt = brkAmp
    ? `${brkPoles ? `${brkPoles}×` : ''}${String(brkAmp).replace(/A$/i, '')}A`
    : '';

  const calibre = matchedCircuit?.conductor || matchedCircuit?.calibre || cDt.calibreAcometida || cDt.conductorAcometida || cDt.acometidaCalibre || '';

  const fasesRaw = String(cDt.fases || cDt.sistemaFases || brkPoles || '').toUpperCase();
  let fasesCount = 0;
  if (fasesRaw.includes('3') || fasesRaw.includes('TRI')) fasesCount = 3;
  else if (fasesRaw.includes('2') || fasesRaw.includes('BI')) fasesCount = 2;

  const parts = [
    polosTxt ? `P: ${polosTxt}` : '',
    breakerTxt,
    calibre ? String(calibre).trim() : ''
  ].filter(Boolean);

  if (parts.length === 0 && !breakerTxt) return null;
  return {
    polosTxt,
    breakerTxt,
    calibre,
    fasesCount,
    label: parts.join(' | ')
  };
}

function getNodeTechSubtitle(node) {
  const tipo = String(node?.tipoElemento || 'TABLERO').toUpperCase();
  const dt = typeof node?.datosTecnicos === 'string'
    ? (() => { try { return JSON.parse(node.datosTecnicos); } catch { return {}; } })()
    : (node?.datosTecnicos || {});

  if (tipo === 'TRANSFORMADOR') {
    const pot = dt.kva || dt.capacidadKva || dt.potenciaKva || dt.potencia || '';
    const vp = dt.voltajePrimario || dt.tensionPrimaria || '';
    const vs = dt.voltajeSecundario || dt.tensionSecundaria || '';
    const vStr = [vp, vs].filter(Boolean).join('/');
    return [pot ? `${pot}${/kva/i.test(String(pot)) ? '' : ' kVA'}` : '', vStr].filter(Boolean).join(' • ');
  }
  if (tipo === 'GENERADOR') {
    const pot = dt.kva || dt.potenciaKva || '';
    const v = dt.voltajeGeneracion || dt.voltaje || '';
    return [pot ? `${pot}${/kva/i.test(String(pot)) ? '' : ' kVA'}` : '', v].filter(Boolean).join(' • ');
  }
  if (tipo === 'TABLERO') {
    const poles = dt.maxPoles || node?.maxPoles || '';
    const v = dt.voltajeAcometida || dt.tensionNominal || node?.tensionNominal || '';
    const bp = node?.breakerPrincipal || dt.breakerPrincipal || {};
    const bpStr = bp.amp ? `BP: ${bp.polos ? `${bp.polos}×` : ''}${bp.amp}` : '';
    return [poles ? `${poles}P` : '', v, bpStr].filter(Boolean).join(' • ');
  }
  if (tipo === 'TRANSFER') {
    const t = dt.tipoTransferencia || 'ATS';
    const amp = dt.capacidadAmperios || dt.amperajeNominal || dt.amperaje || '';
    const v = dt.tensionNominal || '';
    return [`${/mts/i.test(t) ? 'MTS' : 'ATS'} ${amp ? `${amp}${/a$/i.test(String(amp)) ? '' : 'A'}` : ''}`.trim(), v].filter(Boolean).join(' • ');
  }
  if (tipo === 'PUNTO_SUMINISTRO' || tipo === 'PUNTO_MEDICION') {
    const marca = node?.marcaMedidor || dt.marcaMedidor || node?.marcaModeloMedidor || dt.marcaModeloMedidor || '';
    const num = node?.numeroMedidor || dt.numeroMedidor || node?.serialMedidor || dt.serialMedidor || node?.numeroSerieAno || dt.numeroSerieAno || '';
    return [marca, num].filter(Boolean).join(' ');
  }
  if (tipo === 'BANCO_CONDENSADOR') {
    const kvar = dt.potenciaReactivaTotal || dt.kvarTotal || '';
    const v = dt.tensionNominal || dt.tensionCondensador || '';
    return [kvar ? `${kvar}${/kvar/i.test(String(kvar)) ? '' : ' kVAR'}` : '', v].filter(Boolean).join(' • ');
  }
  if (tipo === 'VARIADOR_FRECUENCIA') {
    const vfd = dt.vfd || {};
    const hp = vfd.potenciaHp ? `${vfd.potenciaHp} HP` : (vfd.potenciaKw ? `${vfd.potenciaKw} kW` : '');
    const v = vfd.voltajeEntrada || '';
    const pulsos = vfd.pulsos && vfd.pulsos !== 'N/A' ? vfd.pulsos : '';
    return [hp, v, pulsos].filter(Boolean).join(' • ');
  }
  return dt.tensionNominal || node?.nivelTension || '';
}

function splitNodeNameLines(name, maxLen = 18) {
  const s = String(name || 'Equipo').trim();
  if (s.length <= maxLen) return [s];
  const words = s.split(/\s+/);
  const lines = [];
  let cur = '';
  for (const w of words) {
    const candidate = cur ? `${cur} ${w}` : w;
    if (candidate.length <= maxLen) {
      cur = candidate;
    } else {
      if (cur) lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  if (lines.length <= 3) return lines;
  const trimmed = lines.slice(0, 3);
  trimmed[2] = `${trimmed[2].slice(0, Math.max(4, maxLen - 1))}…`;
  return trimmed;
}

/**
 * Detecta las ramas independientes (componentes conexos) del diagrama,
 * agrupando también los Generadores unidos por emergencyLinks dentro de la rama de su ATS.
 */
export function detectDiagramBranches(nodes = [], emergencyLinks = []) {
  if (!Array.isArray(nodes) || nodes.length === 0) return [];
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const adj = new Map(nodes.map((n) => [n.id, new Set()]));

  nodes.forEach((n) => {
    if (n.parentId && nodeMap.has(n.parentId)) {
      adj.get(n.id).add(n.parentId);
      adj.get(n.parentId).add(n.id);
    }
  });

  (emergencyLinks || []).forEach((lnk) => {
    if (adj.has(lnk.sourceId) && adj.has(lnk.targetId)) {
      adj.get(lnk.sourceId).add(lnk.targetId);
      adj.get(lnk.targetId).add(lnk.sourceId);
    }
  });

  const visited = new Set();
  const branches = [];
  const sortedNodes = [...nodes].sort((a, b) => (a.level ?? 0) - (b.level ?? 0));

  sortedNodes.forEach((seed) => {
    if (visited.has(seed.id)) return;
    const compIds = [];
    const queue = [seed.id];
    visited.add(seed.id);
    while (queue.length > 0) {
      const cur = queue.shift();
      compIds.push(cur);
      (adj.get(cur) || []).forEach((nbr) => {
        if (!visited.has(nbr)) {
          visited.add(nbr);
          queue.push(nbr);
        }
      });
    }
    const compNodes = compIds.map((id) => nodeMap.get(id)).filter(Boolean);
    const rootNode = [...compNodes].sort((a, b) => (a.level ?? 0) - (b.level ?? 0))[0] || seed;
    branches.push({
      id: rootNode.id,
      rootName: rootNode.nombre || 'Rama',
      rootCode: getElementCode(rootNode, rootNode.tipoElemento),
      nodeIds: compIds,
      nodes: compNodes
    });
  });

  return branches;
}

export function normalizeSectorName(ubicacion) {
  if (!ubicacion || typeof ubicacion !== 'string') return '';
  const cleaned = ubicacion.replace(/\s+/g, ' ').trim();
  if (!cleaned || cleaned === '—' || cleaned === '-' || /^n\/?a$/i.test(cleaned) || /^sin ubicaci[oó]n$/i.test(cleaned)) {
    return '';
  }
  return cleaned.toUpperCase();
}

const SECTOR_PALETTE = [
  { color: '#38bdf8', printStroke: '#0284c7', printFill: '#e0f2fe' }, // Azul técnico
  { color: '#34d399', printStroke: '#059669', printFill: '#d1fae5' }, // Esmeralda
  { color: '#fbbf24', printStroke: '#d97706', printFill: '#fef3c7' }, // Ámbar
  { color: '#a78bfa', printStroke: '#7c3aed', printFill: '#ede9fe' }, // Violeta
  { color: '#22d3ee', printStroke: '#0891b2', printFill: '#cffafe' }, // Cian
  { color: '#fb7185', printStroke: '#e11d48', printFill: '#ffe4e6' }, // Rosa pálido
  { color: '#818cf8', printStroke: '#4f46e5', printFill: '#e0e7ff' }, // Índigo
  { color: '#2dd4bf', printStroke: '#0d9488', printFill: '#ccfbf1' }  // Teal
];

function getSectorStyle(sectorName, sectorIndexMap) {
  if (!sectorName) return null;
  const idx = sectorIndexMap?.has(sectorName) ? sectorIndexMap.get(sectorName) : 0;
  return SECTOR_PALETTE[idx % SECTOR_PALETTE.length];
}

/**
 * Agrupa nodos cercanos espacialmente que comparten el mismo sector para dibujar recuadros de zona limpios.
 */
export function computeSectorZones(nodes = [], getNodeCoords, sectorIndexMap) {
  const bySector = new Map();
  nodes.forEach((n) => {
    const sec = normalizeSectorName(n.ubicacion || n.datosTecnicos?.ubicacion);
    if (!sec) return;
    const pos = getNodeCoords(n.id);
    if (!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.y)) return;
    if (!bySector.has(sec)) bySector.set(sec, []);
    bySector.get(sec).push({ node: n, x: pos.x, y: pos.y });
  });

  const zones = [];
  bySector.forEach((items, sectorName) => {
    if (items.length < 2) return;
    // Clustering espacial por cercanía para evitar recuadros gigantes cruzando el plano
    const visited = new Set();
    const clusters = [];
    for (let i = 0; i < items.length; i++) {
      if (visited.has(i)) continue;
      visited.add(i);
      const cluster = [items[i]];
      const q = [items[i]];
      while (q.length > 0) {
        const cur = q.shift();
        for (let j = 0; j < items.length; j++) {
          if (visited.has(j)) continue;
          const dx = Math.abs(items[j].x - cur.x);
          const dy = Math.abs(items[j].y - cur.y);
          if (dx <= 340 && dy <= 280) {
            visited.add(j);
            cluster.push(items[j]);
            q.push(items[j]);
          }
        }
      }
      if (cluster.length >= 2) clusters.push(cluster);
    }

    const style = getSectorStyle(sectorName, sectorIndexMap);
    clusters.forEach((cl, ci) => {
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      cl.forEach(({ node, x, y }) => {
        const hasKids = Array.isArray(node.children) && node.children.length > 0;
        minX = Math.min(minX, x - 90);
        maxX = Math.max(maxX, hasKids ? x + 170 : x + 100);
        minY = Math.min(minY, y - 55);
        maxY = Math.max(maxY, hasKids ? y + 48 : y + 86);
      });
      zones.push({
        id: `zone-${sectorName}-${ci}`,
        sectorName,
        count: cl.length,
        style,
        x: Math.round(minX - 18),
        y: Math.round(minY - 24),
        width: Math.round(maxX - minX + 36),
        height: Math.round(maxY - minY + 38)
      });
    });
  });

  return zones;
}

/**
 * Motor de Auto-Compactación por Ramas para aprovechar ~1.45:1 de hoja horizontal,
 * agrupando hermanos por sector (ubicación) y orden numérico natural.
 */
export function computeCompactLayout(nodes = [], emergencyLinks = []) {
  if (!Array.isArray(nodes) || nodes.length === 0) return {};
  const branches = detectDiagramBranches(nodes, emergencyLinks);
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const minSiblingGap = 155;
  const levelGap = 145;

  const branchLayouts = branches.map((branch) => {
    const bSet = new Set(branch.nodeIds);
    const roots = branch.nodes
      .filter((n) => !n.parentId || !bSet.has(n.parentId))
      .sort((a, b) => (a.level ?? 0) - (b.level ?? 0));

    const widthMemo = new Map();
    const calcSubtreeWidth = (id, seen = new Set()) => {
      if (widthMemo.has(id)) return widthMemo.get(id);
      if (seen.has(id)) return minSiblingGap;
      seen.add(id);
      const n = nodeMap.get(id);
      const kids = (n?.children || [])
        .filter((cid) => bSet.has(cid))
        .sort((ca, cb) => {
          const na = nodeMap.get(ca);
          const nb = nodeMap.get(cb);
          const sa = normalizeSectorName(na?.ubicacion || na?.datosTecnicos?.ubicacion) || 'ZZZ';
          const sb = normalizeSectorName(nb?.ubicacion || nb?.datosTecnicos?.ubicacion) || 'ZZZ';
          if (sa !== sb) return sa.localeCompare(sb, 'es');
          return String(na?.codigo || na?.nombre || '').localeCompare(String(nb?.codigo || nb?.nombre || ''), 'es', { numeric: true, sensitivity: 'base' });
        });
      const baseW = kids.length > 0 ? 210 : minSiblingGap;
      if (kids.length === 0) {
        widthMemo.set(id, baseW);
        return baseW;
      }
      const sumKids = kids.reduce((acc, cid) => acc + calcSubtreeWidth(cid, new Set(seen)), 0);
      const total = Math.max(baseW, sumKids);
      widthMemo.set(id, total);
      return total;
    };

    const localCoords = {};
    const placeNode = (id, centerX, depthIdx, seen = new Set()) => {
      if (seen.has(id)) return;
      seen.add(id);
      localCoords[id] = {
        x: Math.round(centerX / 20) * 20,
        y: Math.round((depthIdx * levelGap) / 20) * 20
      };
      const n = nodeMap.get(id);
      const kids = (n?.children || [])
        .filter((cid) => bSet.has(cid))
        .sort((ca, cb) => {
          const na = nodeMap.get(ca);
          const nb = nodeMap.get(cb);
          const sa = normalizeSectorName(na?.ubicacion || na?.datosTecnicos?.ubicacion) || 'ZZZ';
          const sb = normalizeSectorName(nb?.ubicacion || nb?.datosTecnicos?.ubicacion) || 'ZZZ';
          if (sa !== sb) return sa.localeCompare(sb, 'es');
          return String(na?.codigo || na?.nombre || '').localeCompare(String(nb?.codigo || nb?.nombre || ''), 'es', { numeric: true, sensitivity: 'base' });
        });
      if (kids.length === 0) return;
      const totalW = kids.reduce((acc, cid) => acc + calcSubtreeWidth(cid), 0);
      let cursor = centerX - totalW / 2;
      kids.forEach((cid) => {
        const cw = calcSubtreeWidth(cid);
        placeNode(cid, cursor + cw / 2, depthIdx + 1, seen);
        cursor += cw;
      });
    };

    let rootCursor = 0;
    const seenAll = new Set();
    roots.forEach((r) => {
      const rw = calcSubtreeWidth(r.id);
      placeNode(r.id, rootCursor + rw / 2, 0, seenAll);
      rootCursor += rw + 60;
    });

    const xs = Object.values(localCoords).map((c) => c.x);
    const ys = Object.values(localCoords).map((c) => c.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);

    // Normalizar origen local a (0,0)
    Object.keys(localCoords).forEach((id) => {
      localCoords[id].x -= minX;
      localCoords[id].y -= minY;
    });

    return {
      localCoords,
      w: Math.max(minSiblingGap, maxX - minX + 180),
      h: Math.max(120, maxY - minY + 130)
    };
  });

  // Empaquetado inteligente: si lado a lado supera aspectRatio > 1.85, apilar verticalmente
  const sumW = branchLayouts.reduce((acc, b) => acc + b.w, 0) + Math.max(0, branchLayouts.length - 1) * 90;
  const maxH = Math.max(...branchLayouts.map((b) => b.h));
  const stackVertically = branchLayouts.length >= 2 && (sumW / Math.max(1, maxH)) > 1.85;

  const finalCoords = {};
  const startOffsetX = 180;
  const startOffsetY = 120;

  if (stackVertically) {
    const maxBranchW = Math.max(...branchLayouts.map((b) => b.w));
    let curY = startOffsetY;
    branchLayouts.forEach((b) => {
      const xShift = startOffsetX + Math.round(((maxBranchW - b.w) / 2) / 20) * 20;
      Object.entries(b.localCoords).forEach(([id, pt]) => {
        finalCoords[id] = {
          x: Math.round((pt.x + xShift) / 20) * 20,
          y: Math.round((pt.y + curY) / 20) * 20
        };
      });
      curY += b.h + 120;
    });
  } else {
    let curX = startOffsetX;
    branchLayouts.forEach((b) => {
      Object.entries(b.localCoords).forEach(([id, pt]) => {
        finalCoords[id] = {
          x: Math.round((pt.x + curX) / 20) * 20,
          y: Math.round((pt.y + startOffsetY) / 20) * 20
        };
      });
      curX += b.w + 90;
    });
  }

  return finalCoords;
}

export default function DiagramaUnifilarBlueprint({ 
  elementos = [], 
  companyName = 'EMPRESA', 
  projectName = 'PROYECTO',
  proyectoId = null,
  interactive = false,
  selectedNodeId = null,
  onNodeSelect = null,
  expandedNodeIds: propExpandedNodeIds = [],
  viewMode: propViewMode = null,
  printDensityBoost = null
}) {
  const containerRef = useRef(null);
  const updateElementoUnifilar = useStore((s) => s.updateElementoUnifilar);
  const batchUpdateUnifilarPositions = useStore((s) => s.batchUpdateUnifilarPositions);
  const resolvedProyectoId = proyectoId || elementos?.[0]?.proyectoId || null;

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [animateTransform, setAnimateTransform] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const [panStart, setPanStart] = useState({ x: 0, y: 0 });
  const [showTechLabels, setShowTechLabels] = useState(true);
  const [showSectors, setShowSectors] = useState(true);
  const [selectedSectorFilter, setSelectedSectorFilter] = useState('ALL');
  const [localViewMode, setLocalViewMode] = useState('schematic'); // 'schematic' | 'circuits'
  const activeViewMode = propViewMode || localViewMode;

  // Candado anti-movimiento accidental: bloqueado por defecto en tablet/touch (< 1024px o pointer: coarse)
  const [isNodesLocked, setIsNodesLocked] = useState(() => {
    if (typeof window === 'undefined') return false;
    const isCoarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    return isCoarse || window.innerWidth < 1024;
  });

  // Refs estables para evitar bucles en ResizeObserver y wheel/pinch nativos
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const panRef = useRef(pan);
  panRef.current = pan;
  const lastContainerSizeRef = useRef({ w: 0, h: 0 });
  const pinchStateRef = useRef(null); // { dist, midX, midY, startZoom, startPanX, startPanY }
  const dragThresholdMetRef = useRef(false);

  // Estados de arrastre de Nodos individuales
  const [activeDragNodeId, setActiveDragNodeId] = useState(null);
  const [dragStartMouse, setDragStartMouse] = useState({ x: 0, y: 0 });
  const [dragStartNodePos, setDragStartNodePos] = useState({ x: 0, y: 0 });
  const [tempNodePositions, setTempNodePositions] = useState({}); // { [nodeId]: { x, y } }

  // Estados del Marco de Encuadre / Recorte tipo Screenshot
  const [isCropMode, setIsCropMode] = useState(false);
  const [savedCrop, setSavedCrop] = useState(() => getSavedDiagramCrop(resolvedProyectoId));
  const [draftCrop, setDraftCrop] = useState(null);
  const [cropDragState, setCropDragState] = useState(null);

  useEffect(() => {
    setSavedCrop(getSavedDiagramCrop(resolvedProyectoId));
  }, [resolvedProyectoId]);

  useEffect(() => {
    const onCropUpdate = (e) => {
      if (!e.detail || String(e.detail.proyectoId) === String(resolvedProyectoId)) {
        setSavedCrop(e.detail?.crop ?? getSavedDiagramCrop(resolvedProyectoId));
      }
    };
    window.addEventListener('unifilar_crop_updated', onCropUpdate);
    return () => window.removeEventListener('unifilar_crop_updated', onCropUpdate);
  }, [resolvedProyectoId]);

  // 1. Procesar jerarquía, enlaces SSOT y fuentes de emergencia para ATS
  const { nodes, levels, maxNodesInLevel, depth, emergencyLinks } = useMemo(() => {
    if (!elementos || elementos.length === 0) {
      return { nodes: [], levels: {}, maxNodesInLevel: 0, depth: 0, emergencyLinks: [] };
    }

    const nameToNodeMap = new Map();
    const idToNodeMap = new Map();

    elementos.forEach((el) => {
      if (el.nombre) {
        nameToNodeMap.set(el.nombre.toLowerCase().trim(), el);
      }
      if (el.codigo) {
        const cleanCod = String(el.codigo).toLowerCase().trim();
        nameToNodeMap.set(cleanCod, el);
        idToNodeMap.set(cleanCod, el);
      }
      if (el.id) {
        idToNodeMap.set(el.id.toLowerCase().trim(), el);
        nameToNodeMap.set(el.id.toLowerCase().trim(), el);
      }
    });

    // Helper para extraer ID de un texto con formato "Nombre (ID: TAB-1)"
    const extractIdFromText = (text) => {
      if (!text || typeof text !== 'string') return null;
      const match = text.match(/\((?:ID:\s*)?([A-Z0-9_-]+)\)/i);
      return match ? match[1].toLowerCase().trim() : null;
    };

    // Mapa de enlaces derivados de circuitos (ej. Tablero Principal alimenta Tablero Hidroneumático)
    const circuitFeedsMap = new Map(); // childId -> parentId
    elementos.forEach((parentEl) => {
      const circuits = parentEl.circuits || parentEl.datosTecnicos?.circuits || [];
      if (Array.isArray(circuits)) {
        circuits.forEach((c) => {
          const destId = c.elementoDestinoId || c.vinculadoId || extractIdFromText(c.equipo);
          if (destId) {
            circuitFeedsMap.set(destId.toLowerCase().trim(), parentEl.id);
          }
          if (c.equipo && typeof c.equipo === 'string') {
            const cleanEquipo = c.equipo.toLowerCase().trim();
            const matchingNode = nameToNodeMap.get(cleanEquipo);
            if (matchingNode) {
              circuitFeedsMap.set(matchingNode.id.toLowerCase().trim(), parentEl.id);
            }
          }
        });
      }
    });

    const emergencyLinksList = [];

    const processedNodes = elementos.map((el) => {
      const dt = typeof el.datosTecnicos === 'string'
        ? JSON.parse(el.datosTecnicos || '{}')
        : (el.datosTecnicos || {});

      // Resolución jerárquica de alimentación primaria (SSOT)
      let resolvedParentId = null;

      // 1. Verificar si el elemento tiene ID de alimentador directo
      if (el.alimentadoPorId && idToNodeMap.has(el.alimentadoPorId.toLowerCase().trim())) {
        resolvedParentId = idToNodeMap.get(el.alimentadoPorId.toLowerCase().trim()).id;
      } else if (el.origenId && idToNodeMap.has(el.origenId.toLowerCase().trim())) {
        resolvedParentId = idToNodeMap.get(el.origenId.toLowerCase().trim()).id;
      }

      // 2. Verificar por campo alimentadoPor (tokens separados por coma, ID incrustado o nombre exacto)
      if (!resolvedParentId && el.alimentadoPor) {
        const tokens = String(el.alimentadoPor).split(/[,;\n]/).map(t => t.trim()).filter(Boolean);
        for (const token of tokens) {
          const idFromAlim = extractIdFromText(token);
          if (idFromAlim && idToNodeMap.has(idFromAlim)) {
            resolvedParentId = idToNodeMap.get(idFromAlim).id;
            break;
          }
          const cleanToken = token.toLowerCase();
          if (idToNodeMap.has(cleanToken)) {
            resolvedParentId = idToNodeMap.get(cleanToken).id;
            break;
          }
          if (nameToNodeMap.has(cleanToken)) {
            resolvedParentId = nameToNodeMap.get(cleanToken).id;
            break;
          }
        }
      }

      // 3. Para ATS/Transferencia: verificar fuente normal
      const isTransfer = el.tipoElemento === 'TRANSFER' || el.tipo === 'TRANSFER';
      if (isTransfer) {
        const fuenteNormalId = dt.fuenteNormalId ? String(dt.fuenteNormalId).toLowerCase().trim() : null;
        const fuenteNormal = dt.fuenteNormalNombre || dt.fuenteNormalId || el.fuenteNormal;
        if (fuenteNormalId && idToNodeMap.has(fuenteNormalId)) {
          resolvedParentId = idToNodeMap.get(fuenteNormalId).id;
        } else if (fuenteNormal) {
          const idFromNorm = extractIdFromText(fuenteNormal);
          if (idFromNorm && idToNodeMap.has(idFromNorm)) {
            resolvedParentId = idToNodeMap.get(idFromNorm).id;
          } else {
            const parentNorm = nameToNodeMap.get(String(fuenteNormal).toLowerCase().trim());
            if (parentNorm) resolvedParentId = parentNorm.id;
          }
        }

        // Resolución de la fuente de Emergencia (Generador -> ATS) (Observación 18)
        const fuenteEmergId = (dt.fuenteEmergenciaId || dt.generadorId) ? String(dt.fuenteEmergenciaId || dt.generadorId).toLowerCase().trim() : null;
        const fuenteEmergencia = dt.fuenteEmergenciaNombre || dt.fuenteEmergenciaId || dt.generadorId || dt.alimentacionGenerador1;
        let genNode = null;
        if (fuenteEmergId && idToNodeMap.has(fuenteEmergId)) {
          genNode = idToNodeMap.get(fuenteEmergId);
        } else if (fuenteEmergencia) {
          const idFromEmerg = extractIdFromText(fuenteEmergencia);
          if (idFromEmerg && idToNodeMap.has(idFromEmerg)) {
            genNode = idToNodeMap.get(idFromEmerg);
          } else {
            genNode = nameToNodeMap.get(String(fuenteEmergencia).toLowerCase().trim());
          }
        }

        // Fallback: Si no está explícito en el ATS, buscar si existe un Generador en el proyecto
        if (!genNode) {
          genNode = elementos.find(e => (e.tipoElemento === 'GENERADOR' || e.tipo === 'GENERADOR') && e.id !== el.id);
        }

        if (genNode && genNode.id !== el.id) {
          emergencyLinksList.push({
            id: `emerg-${genNode.id}-${el.id}`,
            sourceId: genNode.id,
            targetId: el.id,
            label: 'EMERGENCIA (GEN)'
          });
        }
      }

      // 4. Si aún no tiene padre, verificar si está derivado de un circuito aguas arriba (Obs 25 - Hidroneumático)
      if (!resolvedParentId && circuitFeedsMap.has(el.id.toLowerCase().trim())) {
        resolvedParentId = circuitFeedsMap.get(el.id.toLowerCase().trim());
      }

      // 5. Bidireccionalidad: Si aún no tiene alimentador, verificar si algún equipo declara este nodo en "alimentaAIds", "salidaCargaId" o "alimentaA"
      if (!resolvedParentId) {
        for (const candidate of elementos) {
          if (candidate.id === el.id) continue;
          const candDt = typeof candidate.datosTecnicos === 'string'
            ? JSON.parse(candidate.datosTecnicos || '{}')
            : (candidate.datosTecnicos || {});
          const candidateAlimentaIds = [
            ...(Array.isArray(candidate.alimentaAIds) ? candidate.alimentaAIds : []),
            ...(Array.isArray(candDt.alimentaAIds) ? candDt.alimentaAIds : []),
            ...(candDt.salidaCargaId ? [candDt.salidaCargaId] : [])
          ];
          if (candidateAlimentaIds.includes(el.id)) {
            resolvedParentId = candidate.id;
            break;
          }
          const candidateAlimentaText = candidate.alimentaA || candDt.alimentaA;
          if (candidateAlimentaText && el.nombre && String(candidateAlimentaText).toUpperCase().includes(String(el.nombre).toUpperCase())) {
            resolvedParentId = candidate.id;
            break;
          }
        }
      }

      // Evitar auto-referencias circulares
      if (resolvedParentId === el.id) {
        resolvedParentId = null;
      }

      return {
        ...el,
        datosTecnicos: dt,
        parentId: resolvedParentId,
        children: []
      };
    });

    const nodeMap = new Map(processedNodes.map(n => [n.id, n]));
    const roots = [];

    processedNodes.forEach((node) => {
      if (node.parentId && nodeMap.has(node.parentId)) {
        nodeMap.get(node.parentId).children.push(node.id);
      } else {
        roots.push(node.id);
      }
    });

    // BFS defensivo con Set visited para evitar que bucles circulares congelen el navegador
    const levelsMap = {};
    const nodeLevels = {};
    const visited = new Set();
    const queue = roots.map(id => ({ id, level: 0 }));

    while (queue.length > 0) {
      const { id, level } = queue.shift();
      if (visited.has(id)) continue;
      visited.add(id);

      const node = nodeMap.get(id);
      if (!node) continue;

      nodeLevels[id] = level;
      if (!levelsMap[level]) levelsMap[level] = [];
      levelsMap[level].push(id);

      node.children.forEach(childId => {
        if (!visited.has(childId)) {
          queue.push({ id: childId, level: level + 1 });
        }
      });
    }

    // Asegurar que todos los elementos registrados queden incluidos en el diagrama
    processedNodes.forEach((node) => {
      if (!visited.has(node.id)) {
        visited.add(node.id);
        nodeLevels[node.id] = 0;
        if (!levelsMap[0]) levelsMap[0] = [];
        levelsMap[0].push(node.id);
      }
    });

    const finalNodes = processedNodes.map(n => ({
      ...n,
      level: nodeLevels[n.id] !== undefined ? nodeLevels[n.id] : 0
    }));

    let maxCount = 0;
    Object.keys(levelsMap).forEach(lvl => {
      maxCount = Math.max(maxCount, levelsMap[lvl].length);
    });

    return {
      nodes: finalNodes,
      levels: levelsMap,
      maxNodesInLevel: maxCount,
      depth: Object.keys(levelsMap).length,
      emergencyLinks: emergencyLinksList
    };
  }, [elementos]);

  // Dimensiones del lienzo CAD para libre posicionamiento (espaciado generoso para evitar encimamientos)
  const width = Math.max(1600, maxNodesInLevel * 280 + 260);
  const height = Math.max(1200, depth * 230 + 240);

  // Prioridad jerárquica por tipo para raíces y orden limpio
  const HIERARCHY_TYPE_PRIORITY = {
    SUBESTACION: 1,
    PUNTO_SUMINISTRO: 2,
    PUNTO_MEDICION: 2,
    GENERADOR: 3,
    TRANSFORMADOR: 4,
    TRANSFER: 5,
    TABLERO: 6,
    CCM: 7,
    VARIADOR_FRECUENCIA: 7,
    BANCO_CONDENSADOR: 8,
    PUESTA_TIERRA: 9,
    OTRO: 10
  };

  // Coordenadas calculadas de auto-layout jerárquico limpio (sin encimamientos)
  const autoLayoutCoords = useMemo(() => {
    const coords = {};
    const orderedLevels = Object.keys(levels)
      .map((s) => parseInt(s, 10))
      .sort((a, b) => a - b);

    const nodeById = new Map(nodes.map((n) => [n.id, n]));

    orderedLevels.forEach((lvl) => {
      const rawIds = [...(levels[lvl] || [])];
      rawIds.sort((idA, idB) => {
        const nA = nodeById.get(idA);
        const nB = nodeById.get(idB);
        if (lvl > 0) {
          const pAx = nA?.parentId && coords[nA.parentId] ? coords[nA.parentId].x : 0;
          const pBx = nB?.parentId && coords[nB.parentId] ? coords[nB.parentId].x : 0;
          if (pAx !== pBx) return pAx - pBx;
        }
        const prioA = HIERARCHY_TYPE_PRIORITY[String(nA?.tipoElemento || 'TABLERO').toUpperCase()] ?? 99;
        const prioB = HIERARCHY_TYPE_PRIORITY[String(nB?.tipoElemento || 'TABLERO').toUpperCase()] ?? 99;
        if (prioA !== prioB) return prioA - prioB;
        return String(nA?.nombre || '').localeCompare(String(nB?.nombre || ''), 'es', { numeric: true, sensitivity: 'base' });
      });

      const count = rawIds.length || 1;
      const minSpacing = 260;
      const totalSpan = Math.max(width - 240, (count - 1) * minSpacing);
      const stepX = count > 1 ? totalSpan / (count - 1) : 0;
      const startX = count > 1 ? width / 2 - totalSpan / 2 : width / 2;
      const y = Math.round((130 + lvl * 210) / 20) * 20;

      rawIds.forEach((id, idx) => {
        const rawX = count === 1 ? width / 2 : startX + idx * stepX;
        const x = Math.round(rawX / 20) * 20;
        coords[id] = { x, y };
      });
    });

    return coords;
  }, [levels, nodes, width]);

  // Obtener coordenadas finales de un nodo (prioriza temp -> custom -> auto)
  const getNodeCoords = useCallback((nodeId, overrideCoordsMap = null) => {
    if (overrideCoordsMap && overrideCoordsMap[nodeId]) {
      return overrideCoordsMap[nodeId];
    }
    if (tempNodePositions[nodeId]) {
      return tempNodePositions[nodeId];
    }
    const node = nodes.find(n => n.id === nodeId);
    if (node && node.datosTecnicos?.positionX !== undefined && node.datosTecnicos?.positionY !== undefined) {
      return { 
        x: parseFloat(node.datosTecnicos.positionX), 
        y: parseFloat(node.datosTecnicos.positionY) 
      };
    }
    return autoLayoutCoords[nodeId] || { x: 200, y: 200 };
  }, [tempNodePositions, nodes, autoLayoutCoords]);

  // Bounding box real de los nodos, gabinetes expandidos y badges (sin rejilla)
  const contentBounds = useMemo(
    () => computeDiagramBounds(nodes, getNodeCoords, emergencyLinks, { viewMode: activeViewMode, expandedNodeIds: propExpandedNodeIds }),
    [nodes, getNodeCoords, emergencyLinks, activeViewMode, propExpandedNodeIds]
  );

  // Encajar todo (Centrar todo) usando el bounding box real o el marco de encuadre (con guardia de igualdad anti-bucle)
  const handleFitToScreen = useCallback((overrideCoordsMap = null, customBounds = null, animate = false) => {
    if (!interactive || !containerRef.current || nodes.length === 0) return;
    const rect = containerRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const bounds = customBounds || (
      overrideCoordsMap
        ? computeDiagramBounds(nodes, (id) => getNodeCoords(id, overrideCoordsMap), emergencyLinks, { viewMode: activeViewMode, expandedNodeIds: propExpandedNodeIds })
        : contentBounds
    );

    const bboxW = Math.max(240, bounds.width);
    const bboxH = Math.max(180, bounds.height);
    const availW = Math.max(200, rect.width - 56);
    const availH = Math.max(200, rect.height - 96);
    const nextZoom = Math.min(1.45, Math.max(0.18, Math.min(availW / bboxW, availH / bboxH)));

    const nextPanX = (width / 2 - bounds.cx) * nextZoom;
    const nextPanY = (height / 2 - bounds.cy) * nextZoom;

    const curZoom = zoomRef.current;
    const curPan = panRef.current;
    if (
      Math.abs(nextZoom - curZoom) > 0.005 ||
      Math.abs(nextPanX - curPan.x) > 1 ||
      Math.abs(nextPanY - curPan.y) > 1
    ) {
      setAnimateTransform(Boolean(animate));
      setZoom((prev) => (Math.abs(prev - nextZoom) < 0.005 ? prev : nextZoom));
      setPan((prev) =>
        Math.abs(prev.x - nextPanX) < 1 && Math.abs(prev.y - nextPanY) < 1
          ? prev
          : { x: nextPanX, y: nextPanY }
      );
    }
  }, [interactive, nodes, getNodeCoords, emergencyLinks, contentBounds, width, height, activeViewMode, propExpandedNodeIds]);

  const fitToScreenRef = useRef(handleFitToScreen);
  fitToScreenRef.current = handleFitToScreen;

  // Organizar automáticamente (1 solo set() atómico en lote + Fit to Screen)
  const handleAutoOrganize = useCallback(() => {
    if (!interactive || nodes.length === 0) return;
    setTempNodePositions((prev) => (Object.keys(prev).length === 0 ? prev : {}));
    const positionsById = {};
    nodes.forEach((node) => {
      const targetPos = autoLayoutCoords[node.id];
      if (!targetPos) return;
      const curX = node.datosTecnicos?.positionX;
      const curY = node.datosTecnicos?.positionY;
      if (curX !== targetPos.x || curY !== targetPos.y) {
        positionsById[node.id] = { positionX: targetPos.x, positionY: targetPos.y };
      }
    });
    if (Object.keys(positionsById).length > 0) {
      batchUpdateUnifilarPositions(resolvedProyectoId || nodes[0]?.proyectoId, positionsById);
    }
    requestAnimationFrame(() => {
      fitToScreenRef.current?.(autoLayoutCoords, null, true);
    });
  }, [interactive, nodes, autoLayoutCoords, batchUpdateUnifilarPositions, resolvedProyectoId]);

  // Compactar para plano (1 solo set() atómico en lote + empaquetado por ramas)
  const handleCompactLayout = useCallback(() => {
    if (!interactive || nodes.length === 0) return;
    const compactCoords = computeCompactLayout(nodes, emergencyLinks);
    setTempNodePositions((prev) => (Object.keys(prev).length === 0 ? prev : {}));
    const positionsById = {};
    nodes.forEach((node) => {
      const targetPos = compactCoords[node.id];
      if (!targetPos) return;
      const curX = node.datosTecnicos?.positionX;
      const curY = node.datosTecnicos?.positionY;
      if (curX !== targetPos.x || curY !== targetPos.y) {
        positionsById[node.id] = { positionX: targetPos.x, positionY: targetPos.y };
      }
    });
    if (Object.keys(positionsById).length > 0) {
      batchUpdateUnifilarPositions(resolvedProyectoId || nodes[0]?.proyectoId, positionsById);
    }
    requestAnimationFrame(() => {
      fitToScreenRef.current?.(compactCoords, null, true);
    });
  }, [interactive, nodes, emergencyLinks, batchUpdateUnifilarPositions, resolvedProyectoId]);

  const hasCustomPositions = useMemo(() => {
    if (Object.keys(tempNodePositions).length > 0) return true;
    return nodes.some((n) => n.datosTecnicos?.positionX !== undefined && n.datosTecnicos?.positionY !== undefined);
  }, [tempNodePositions, nodes]);

  // Fit inicial (solo una vez cuando aparecen nodos)
  const didInitialFitRef = useRef(false);
  useEffect(() => {
    if (!interactive || !containerRef.current) return;
    if (nodes.length === 0) {
      didInitialFitRef.current = false;
      return;
    }
    if (!didInitialFitRef.current) {
      didInitialFitRef.current = true;
      const timer = setTimeout(() => fitToScreenRef.current?.(), 40);
      return () => clearTimeout(timer);
    }
  }, [interactive, nodes.length]);

  const activeDragRef = useRef(false);
  activeDragRef.current = Boolean(activeDragNodeId || isPanning || cropDragState || pinchStateRef.current);

  // ResizeObserver instanciado UNA SOLA VEZ ([interactive]) con umbral >= 4px anti-bucle
  useEffect(() => {
    if (!interactive || !containerRef.current || typeof ResizeObserver === 'undefined') return;
    const el = containerRef.current;
    const ro = new ResizeObserver((entries) => {
      if (activeDragRef.current) return;
      const rect = entries?.[0]?.contentRect || el.getBoundingClientRect();
      const w = Math.round(rect.width);
      const h = Math.round(rect.height);
      const prev = lastContainerSizeRef.current;
      if (Math.abs(w - prev.w) < 4 && Math.abs(h - prev.h) < 4) return;
      lastContainerSizeRef.current = { w, h };
      fitToScreenRef.current?.();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [interactive]);

  // Listener nativo de wheel con { passive: false } para zoom suave hacia el cursor sin error de consola
  useEffect(() => {
    if (!interactive || !containerRef.current) return;
    const el = containerRef.current;
    const onNativeWheel = (e) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const curZoom = zoomRef.current;
      const curPan = panRef.current;
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      const nextZoom = Math.min(3.5, Math.max(0.2, curZoom * factor));
      if (Math.abs(nextZoom - curZoom) < 0.0005) return;

      // Zoom exactamente hacia la posición del cursor respecto al centro del contenedor
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = e.clientX - cx;
      const dy = e.clientY - cy;
      const ratio = nextZoom / curZoom;
      const nextPanX = dx - (dx - curPan.x) * ratio;
      const nextPanY = dy - (dy - curPan.y) * ratio;

      setAnimateTransform(false);
      setZoom(nextZoom);
      setPan({ x: nextPanX, y: nextPanY });
    };
    el.addEventListener('wheel', onNativeWheel, { passive: false });
    return () => el.removeEventListener('wheel', onNativeWheel);
  }, [interactive]);

  const startCropDrag = (e, mode) => {
    e.stopPropagation();
    if (!draftCrop) return;
    const pt = e.touches ? e.touches[0] : e;
    setCropDragState({
      mode,
      startMouseX: pt.clientX,
      startMouseY: pt.clientY,
      startRect: { ...draftCrop }
    });
  };

  // PANNING (Arrastrar lienzo completo — también si candado está activo sobre un nodo)
  const handleCanvasMouseDown = (e) => {
    if (!interactive) return;
    if (e.button !== 0) return; // solo click izquierdo
    if (e.target.closest('[data-crop-overlay="true"]')) return;
    if (!isNodesLocked && e.target.closest('.node-element')) return;

    setAnimateTransform(false);
    setIsPanning(true);
    setPanStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
  };

  const handleCanvasMouseMove = (e) => {
    if (interactive && cropDragState) {
      const dx = (e.clientX - cropDragState.startMouseX) / zoom;
      const dy = (e.clientY - cropDragState.startMouseY) / zoom;
      const s = cropDragState.startRect;
      const minW = 180;
      const minH = 140;
      let next = { ...s };

      if (cropDragState.mode === 'move') {
        next.x = s.x + dx;
        next.y = s.y + dy;
      } else {
        if (cropDragState.mode.includes('w')) {
          const newX = Math.min(s.x + s.width - minW, s.x + dx);
          next.width = s.width + (s.x - newX);
          next.x = newX;
        }
        if (cropDragState.mode.includes('e')) {
          next.width = Math.max(minW, s.width + dx);
        }
        if (cropDragState.mode.includes('n')) {
          const newY = Math.min(s.y + s.height - minH, s.y + dy);
          next.height = s.height + (s.y - newY);
          next.y = newY;
        }
        if (cropDragState.mode.includes('s')) {
          next.height = Math.max(minH, s.height + dy);
        }
      }
      setDraftCrop(next);
      return;
    }

    if (interactive && isPanning) {
      setPan({
        x: e.clientX - panStart.x,
        y: e.clientY - panStart.y
      });
    }

    // Manejar arrastre activo del nodo (exige > 8px antes de mover)
    if (interactive && activeDragNodeId && !isNodesLocked) {
      const rawDx = e.clientX - dragStartMouse.x;
      const rawDy = e.clientY - dragStartMouse.y;
      if (!dragThresholdMetRef.current && Math.hypot(rawDx, rawDy) < 8) return;
      dragThresholdMetRef.current = true;

      setTempNodePositions(prev => ({
        ...prev,
        [activeDragNodeId]: {
          x: dragStartNodePos.x + rawDx / zoom,
          y: dragStartNodePos.y + rawDy / zoom
        }
      }));
    }
  };

  const handleCanvasMouseUp = () => {
    setIsPanning(false);
    pinchStateRef.current = null;
    if (cropDragState) {
      setCropDragState(null);
    }

    // Finalizar arrastre de nodo y guardar solo si superó el umbral de movimiento
    if (activeDragNodeId) {
      const finalPos = dragThresholdMetRef.current ? tempNodePositions[activeDragNodeId] : null;
      if (finalPos) {
        const snappedX = Math.round(finalPos.x / 20) * 20;
        const snappedY = Math.round(finalPos.y / 20) * 20;

        const node = nodes.find(n => n.id === activeDragNodeId);
        if (node) {
          updateElementoUnifilar(node.proyectoId, activeDragNodeId, {
            datosTecnicos: {
              ...node.datosTecnicos,
              positionX: snappedX,
              positionY: snappedY
            }
          });
        }
      }
      dragThresholdMetRef.current = false;
      setActiveDragNodeId(null);
    }
  };

  // MULTI-TOUCH SUPPORT (Pinch-to-Zoom 2 dedos + Pan 1 dedo + Candado anti-movimiento)
  const handleTouchStart = (e) => {
    if (!interactive) return;
    setAnimateTransform(false);

    if (e.touches.length === 2) {
      // Cancelar pan/drag activo e iniciar pinch-to-zoom en el punto medio exacto
      setIsPanning(false);
      setActiveDragNodeId(null);
      dragThresholdMetRef.current = false;

      const t1 = e.touches[0];
      const t2 = e.touches[1];
      const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
      const midX = (t1.clientX + t2.clientX) / 2;
      const midY = (t1.clientY + t2.clientY) / 2;

      pinchStateRef.current = {
        dist: Math.max(10, dist),
        midX,
        midY,
        startZoom: zoomRef.current,
        startPanX: panRef.current.x,
        startPanY: panRef.current.y
      };
      return;
    }

    if (e.touches.length === 1) {
      pinchStateRef.current = null;
      const touch = e.touches[0];
      if (!isNodesLocked && e.target.closest('.node-element')) {
        const nodeEl = e.target.closest('.node-element');
        const nodeId = nodeEl.dataset.nodeid;
        const startPos = getNodeCoords(nodeId);

        dragThresholdMetRef.current = false;
        setActiveDragNodeId(nodeId);
        setDragStartMouse({ x: touch.clientX, y: touch.clientY });
        setDragStartNodePos(startPos);
      } else {
        setIsPanning(true);
        setPanStart({ x: touch.clientX - panRef.current.x, y: touch.clientY - panRef.current.y });
      }
    }
  };

  const handleTouchMove = (e) => {
    if (!interactive) return;

    if (e.touches.length === 2 && pinchStateRef.current && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      const t1 = e.touches[0];
      const t2 = e.touches[1];
      const dist = Math.max(10, Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY));
      const midX = (t1.clientX + t2.clientX) / 2;
      const midY = (t1.clientY + t2.clientY) / 2;

      const p = pinchStateRef.current;
      const nextZoom = Math.min(3.5, Math.max(0.2, p.startZoom * (dist / p.dist)));
      const ratio = nextZoom / p.startZoom;

      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const startDx = p.midX - cx;
      const startDy = p.midY - cy;
      const curDx = midX - cx;
      const curDy = midY - cy;

      const nextPanX = curDx - (startDx - p.startPanX) * ratio;
      const nextPanY = curDy - (startDy - p.startPanY) * ratio;

      setZoom(nextZoom);
      setPan({ x: nextPanX, y: nextPanY });
      return;
    }

    if (e.touches.length !== 1) return;
    const touch = e.touches[0];

    if (activeDragNodeId && !isNodesLocked) {
      const rawDx = touch.clientX - dragStartMouse.x;
      const rawDy = touch.clientY - dragStartMouse.y;
      if (!dragThresholdMetRef.current && Math.hypot(rawDx, rawDy) < 8) return;
      dragThresholdMetRef.current = true;

      setTempNodePositions(prev => ({
        ...prev,
        [activeDragNodeId]: {
          x: dragStartNodePos.x + rawDx / zoomRef.current,
          y: dragStartNodePos.y + rawDy / zoomRef.current
        }
      }));
    } else if (isPanning) {
      setPan({
        x: touch.clientX - panStart.x,
        y: touch.clientY - panStart.y
      });
    }
  };

  const resetView = () => {
    handleAutoOrganize();
  };

  // RENDERIZADO DE SÍMBOLOS ELÉCTRICOS CAD / COVENIN 200
  const renderNodeSymbol = (node, isPrint, isExpandedTablero = false) => {
    const type = String(node?.tipoElemento || 'TABLERO').toUpperCase();
    const dt = node?.datosTecnicos || {};
    const strokeMain = isPrint ? '#000000' : '#e2e8f0';
    const bgFill = isPrint ? '#ffffff' : '#020617';

    const accentColor = isPrint ? '#000000' : '#f59e0b';
    const trafoColor = isPrint ? '#000000' : '#a78bfa';
    const transferColor = isPrint ? '#000000' : '#34d399';
    const capacitorColor = isPrint ? '#000000' : '#22d3ee';
    const tableroColor = isPrint ? '#000000' : '#38bdf8';
    const meterColor = isPrint ? '#000000' : '#38bdf8';

    switch (type) {
      case 'PUNTO_SUMINISTRO':
      case 'PUNTO_MEDICION': {
        const tipoMed = String(node?.tipoMedicion || dt?.tipoMedicion || '').toUpperCase();
        const tcRel = node?.relacionTc || dt?.relacionTc || dt?.tcRelacion || '';
        const hasTc = tipoMed.includes('INDIRECTA') || tipoMed.includes('TC') || Boolean(tcRel);
        return (
          <g>
            <line x1="0" y1="-28" x2="0" y2="-20" stroke={meterColor} strokeWidth="2" />
            <line x1="0" y1="20" x2="0" y2="28" stroke={meterColor} strokeWidth="2" />
            {hasTc && (
              <g>
                <circle cx="0" cy="-24" r="4.5" fill="none" stroke={meterColor} strokeWidth="1.6" />
                <text x="8" y="-22" fontSize="6.5" fontWeight="bold" fill={meterColor} className="font-mono">
                  {tcRel ? `TC ${tcRel}` : 'TC'}
                </text>
              </g>
            )}
            <rect x="-16" y="-20" width="32" height="40" rx="2" fill={isPrint ? '#ffffff' : '#082f49'} stroke={meterColor} strokeWidth="2.2" />
            <line x1="-16" y1="-7" x2="16" y2="-7" stroke={meterColor} strokeWidth="1.6" />
            <text x="0" y="9" textAnchor="middle" fill={meterColor} fontSize="10.5" fontWeight="bold" className="font-mono">kWh</text>
          </g>
        );
      }
      case 'GENERADOR':
        return (
          <g>
            <circle cx="0" cy="0" r="19" fill={isPrint ? '#ffffff' : '#1e1b4b'} stroke={accentColor} strokeWidth="2.4" />
            <text x="0" y="4" textAnchor="middle" fill={accentColor} fontSize="14" fontWeight="bold" className="font-mono">G</text>
            <text x="0" y="13" textAnchor="middle" fill={accentColor} fontSize="9" fontWeight="bold" className="font-mono">~</text>
            <line x1="0" y1="19" x2="0" y2="26" stroke={accentColor} strokeWidth="2" />
          </g>
        );
      case 'TRANSFORMADOR': {
        const connRaw = String(dt?.tipoConexion || dt?.conexion || '').toUpperCase();
        let connTag = '';
        if (connRaw.includes('DELTA') && connRaw.includes('ESTRELLA')) connTag = 'Δ/Y';
        else if (connRaw.includes('DELTA')) connTag = 'Δ';
        else if (connRaw.includes('ESTRELLA')) connTag = 'Y';
        const hasGnd = connRaw.includes('ESTRELLA') || Boolean(dt?.spt?.conductorCalibre || dt?.spt?.electrodoCantidad);
        const alimText = `${node?.alimentadoPor || ''} ${dt?.voltajePrimario || dt?.tensionPrimaria || ''}`.toUpperCase();
        const isCorpoelecRoot = !node?.parentId && (alimText.includes('CORPOELEC') || alimText.includes('13.8'));
        return (
          <g>
            {isCorpoelecRoot && (
              <g>
                <rect x="-46" y="-44" width="92" height="13" rx="2" fill={isPrint ? '#ffffff' : '#1e1b4b'} stroke={trafoColor} strokeWidth="1.2" />
                <text x="0" y="-35" textAnchor="middle" fontSize="6.5" fontWeight="bold" fill={trafoColor} className="font-mono">CORPOELEC 13.8 kV</text>
                <line x1="0" y1="-31" x2="0" y2="-21" stroke={trafoColor} strokeWidth="1.8" />
              </g>
            )}
            <line x1="0" y1="-26" x2="0" y2="-21" stroke={trafoColor} strokeWidth="2" />
            <circle cx="0" cy="-8" r="13" fill="none" stroke={trafoColor} strokeWidth="2.3" />
            <circle cx="0" cy="8" r="13" fill="none" stroke={trafoColor} strokeWidth="2.3" />
            <line x1="0" y1="21" x2="0" y2="26" stroke={trafoColor} strokeWidth="2" />
            {(connTag || hasGnd) && (
              <g transform="translate(18, 2)">
                {connTag && (
                  <text x="0" y="-2" fontSize="7.5" fontWeight="bold" fill={trafoColor} className="font-mono">{connTag}</text>
                )}
                {hasGnd && (
                  <g transform="translate(2, 4)">
                    <line x1="0" y1="-4" x2="0" y2="3" stroke={trafoColor} strokeWidth="1.3" />
                    <line x1="-5" y1="3" x2="5" y2="3" stroke={trafoColor} strokeWidth="1.3" />
                    <line x1="-3" y1="5.5" x2="3" y2="5.5" stroke={trafoColor} strokeWidth="1.1" />
                    <line x1="-1.5" y1="8" x2="1.5" y2="8" stroke={trafoColor} strokeWidth="1" />
                  </g>
                )}
              </g>
            )}
          </g>
        );
      }
      case 'TRANSFER': {
        const tipoTr = String(dt?.tipoTransferencia || dt?.tipoTransferenciaOperativa || '').toUpperCase();
        const trLabel = tipoTr.includes('MANUAL') || tipoTr.includes('MTS') ? 'MTS' : 'ATS';
        return (
          <g>
            <line x1="-14" y1="-22" x2="-14" y2="-15" stroke={transferColor} strokeWidth="2" />
            <line x1="14" y1="-22" x2="14" y2="-15" stroke={transferColor} strokeWidth="2" />
            <rect x="-26" y="-15" width="52" height="30" rx="3" fill={isPrint ? '#ffffff' : '#022c22'} stroke={transferColor} strokeWidth="2.3" />
            <text x="0" y="4" textAnchor="middle" fill={transferColor} fontSize="10" fontWeight="bold" className="font-mono">{trLabel}</text>
            <line x1="0" y1="15" x2="0" y2="22" stroke={transferColor} strokeWidth="2" />
          </g>
        );
      }
      case 'PUESTA_TIERRA':
        return (
          <g>
            <line x1="0" y1="-18" x2="0" y2="4" stroke={transferColor} strokeWidth="2.3" />
            <line x1="-14" y1="4" x2="14" y2="4" stroke={transferColor} strokeWidth="2.3" />
            <line x1="-9" y1="10" x2="9" y2="10" stroke={transferColor} strokeWidth="2" />
            <line x1="-4" y1="16" x2="4" y2="16" stroke={transferColor} strokeWidth="1.6" />
          </g>
        );
      case 'BANCO_CONDENSADOR':
        return (
          <g>
            <rect x="-20" y="-18" width="40" height="36" rx="3" fill={isPrint ? '#ffffff' : '#083344'} stroke={capacitorColor} strokeWidth="2.2" />
            <line x1="0" y1="-24" x2="0" y2="-5" stroke={capacitorColor} strokeWidth="2" />
            <line x1="-10" y1="-5" x2="10" y2="-5" stroke={capacitorColor} strokeWidth="3" />
            <line x1="-10" y1="5" x2="10" y2="5" stroke={capacitorColor} strokeWidth="3" />
            <line x1="0" y1="5" x2="0" y2="24" stroke={capacitorColor} strokeWidth="2" />
          </g>
        );
      case 'VARIADOR_FRECUENCIA': {
        const dt = parseNodeDt(node);
        const filtro = dt.filtro || {};
        const linea = dt.lineaSalida || {};
        const motor = dt.motor || {};
        const hasFiltro = filtro.posee === 'Sí';
        const filtroTag = hasFiltro
          ? [
              String(filtro.tipo || '').toLowerCase().includes('senoidal')
                ? 'SINE'
                : String(filtro.tipo || '').toLowerCase().includes('dv/dt')
                  ? 'dV/dt'
                  : 'REACT',
              filtro.porcentajeReactor && filtro.porcentajeReactor !== 'N/A' ? filtro.porcentajeReactor : ''
            ].filter(Boolean).join(' ')
          : '';
        const cableTag = [
          linea.calibreFase ? `${linea.conductoresPorFase || '1x'}${linea.calibreFase}` : '',
          linea.distanciaMetros ? `${linea.distanciaMetros} m` : ''
        ].filter(Boolean).join(' • ');
        const motorTitle = motor.nombre || motor.aplicacion || 'Motor';
        const motorSub = [
          motor.potenciaHp ? `${motor.potenciaHp} HP` : (motor.potenciaKw ? `${motor.potenciaKw} kW` : ''),
          motor.voltaje || '',
          motor.claseAislamiento ? String(motor.claseAislamiento).split('(')[0].trim() : ''
        ].filter(Boolean).join(' • ');
        const vfdStroke = isPrint ? '#000000' : '#e879f9';
        const cableStroke = isPrint ? '#000000' : '#38bdf8';
        const motorStroke = isPrint ? '#000000' : '#34d399';
        const plateFill = isPrint ? '#ffffff' : '#020617';

        return (
          <g>
            {/* Borne de entrada superior */}
            <line x1="0" y1="-24" x2="0" y2="-18" stroke={vfdStroke} strokeWidth="2" />
            {/* Cuerpo VFD */}
            <rect x="-24" y="-18" width="48" height="34" rx="3" fill={isPrint ? '#ffffff' : '#1e1b4b'} stroke={vfdStroke} strokeWidth="2.2" />
            <line x1="-24" y1="16" x2="24" y2="-18" stroke={vfdStroke} strokeWidth="1" strokeDasharray="3,2" opacity="0.45" />
            <text x="0" y="-1" textAnchor="middle" fill={vfdStroke} fontSize="10.5" fontWeight="bold" className="font-mono">VFD</text>
            <text x="0" y="11" textAnchor="middle" fill={vfdStroke} fontSize="7.5" fontWeight="bold" className="font-mono">~ / f~</text>

            {/* Indicador de Filtro / Reactor (3 arcos en serie) */}
            {hasFiltro ? (
              <g>
                <path
                  d="M 0 16 A 3.5 3.5 0 0 1 0 21 A 3.5 3.5 0 0 1 0 26 A 3.5 3.5 0 0 1 0 31"
                  fill="none"
                  stroke={vfdStroke}
                  strokeWidth="2"
                />
                {filtroTag && (
                  <g transform="translate(-8, 25)">
                    <rect x="-44" y="-8" width="42" height="12" rx="2" fill={plateFill} opacity={isPrint ? 1 : 0.85} />
                    <text x="-4" y="1" textAnchor="end" fontSize="7.5" fontWeight="bold" fill={vfdStroke} className="font-mono">
                      {filtroTag}
                    </text>
                  </g>
                )}
                <line x1="0" y1="31" x2="0" y2="66" stroke={cableStroke} strokeWidth="2" strokeDasharray="5,2" />
              </g>
            ) : (
              <line x1="0" y1="16" x2="0" y2="66" stroke={cableStroke} strokeWidth="2" strokeDasharray="5,2" />
            )}

            {/* Punta de flecha llegando al Motor */}
            <polygon points="-4,62 4,62 0,68" fill={cableStroke} />

            {/* Etiqueta compacta de Cable / Distancia a la derecha del tramo */}
            {cableTag && (
              <g transform="translate(8, 46)">
                <rect x="-2" y="-9" width={Math.max(58, cableTag.length * 5.2 + 8)} height="13" rx="2" fill={plateFill} stroke={isPrint ? '#cbd5e1' : '#1e293b'} strokeWidth="0.7" />
                <text x="2" y="0.5" textAnchor="start" fontSize="8" fontWeight="bold" fill={cableStroke} className="font-mono">
                  {cableTag}
                </text>
              </g>
            )}

            {/* Símbolo del Motor (M) */}
            <circle cx="0" cy="84" r="16" fill={isPrint ? '#ffffff' : '#052e16'} stroke={motorStroke} strokeWidth="2.2" />
            <text x="0" y="84" textAnchor="middle" fill={motorStroke} fontSize="11" fontWeight="bold" className="font-mono">M</text>
            <text x="0" y="94" textAnchor="middle" fill={motorStroke} fontSize="7" fontWeight="bold" className="font-mono">3~</text>

            {/* Rótulo del Motor a la derecha sin pisar líneas */}
            <g transform="translate(22, 81)">
              <rect x="-2" y="-9" width="128" height={motorSub ? 22 : 12} rx="2" fill={plateFill} opacity={isPrint ? 1 : 0.85} />
              <text x="1" y="0" textAnchor="start" fontSize="8.5" fontWeight="bold" fill={isPrint ? '#0f172a' : '#e2e8f0'} className="font-sans">
                {String(motorTitle).slice(0, 22)}
              </text>
              {motorSub && (
                <text x="1" y="10" textAnchor="start" fontSize="7.5" fontWeight="bold" fill={motorStroke} className="font-mono">
                  {String(motorSub).slice(0, 26)}
                </text>
              )}
            </g>
          </g>
        );
      }
      case 'CCM':
        return (
          <g>
            <line x1="0" y1="-26" x2="0" y2="-20" stroke={strokeMain} strokeWidth="2" />
            <rect x="-20" y="-20" width="40" height="40" rx="2" fill={isPrint ? '#ffffff' : '#0f172a'} stroke={strokeMain} strokeWidth="2.2" />
            <line x1="-20" y1="-12" x2="20" y2="-12" stroke={strokeMain} strokeWidth="2.2" />
            <line x1="-20" y1="12" x2="20" y2="12" stroke={strokeMain} strokeWidth="2.2" />
            <text x="0" y="4" textAnchor="middle" fill={strokeMain} fontSize="10" fontWeight="bold" className="font-mono">MCC</text>
            <line x1="0" y1="20" x2="0" y2="26" stroke={strokeMain} strokeWidth="2" />
          </g>
        );
      case 'SUBESTACION':
      case 'OTRO': {
        const upName = String(node?.nombre || '').toUpperCase();
        if (upName.includes('UPS') || upName.includes('INVERSOR')) {
          return (
            <g>
              <rect x="-22" y="-15" width="44" height="30" rx="2" fill={bgFill} stroke={strokeMain} strokeWidth="2" />
              <line x1="-22" y1="15" x2="22" y2="-15" stroke={strokeMain} strokeWidth="1.5" />
              <text x="-11" y="-2" textAnchor="middle" fontSize="7" fontWeight="bold" fill={strokeMain} className="font-mono">DC</text>
              <text x="11" y="9" textAnchor="middle" fontSize="7" fontWeight="bold" fill={strokeMain} className="font-mono">AC</text>
              <rect x="24" y="-8" width="9" height="16" rx="1" fill="none" stroke={strokeMain} strokeWidth="1.5" />
              <line x1="26" y1="-2" x2="31" y2="-2" stroke={strokeMain} strokeWidth="1.5" />
              <line x1="27" y1="2" x2="30" y2="2" stroke={strokeMain} strokeWidth="1.5" />
            </g>
          );
        }
        return (
          <g>
            <rect x="-22" y="-16" width="44" height="32" rx="3" fill={bgFill} stroke={strokeMain} strokeWidth="2.2" />
            <text x="0" y="3" textAnchor="middle" fontSize="7.5" fontWeight="bold" fill={strokeMain} className="font-mono">
              {type === 'SUBESTACION' ? 'SUB' : 'EQP'}
            </text>
          </g>
        );
      }
      case 'TABLERO':
      default: {
        const cab = isExpandedTablero ? getExpandedCabinetMetrics(node) : null;
        if (cab) {
          const { boxW, boxH, activeCircuits } = cab;
          const halfW = boxW / 2;
          const bp = node?.breakerPrincipal || cab.dt?.breakerPrincipal || {};
          return (
            <g>
              <rect
                x={-halfW}
                y="-18"
                width={boxW}
                height={boxH}
                rx="4"
                fill={isPrint ? '#ffffff' : '#0b1526'}
                stroke={tableroColor}
                strokeWidth="1.8"
                strokeDasharray="6,4"
              />
              <text x={-halfW + 6} y="-6" fontSize="7.5" fontWeight="bold" fill={tableroColor} className="font-mono">
                {String(node?.nombre || 'TABLERO').slice(0, 26)}
              </text>
              {/* Acometida y Breaker Principal */}
              <line x1="0" y1="-26" x2="0" y2="-2" stroke={tableroColor} strokeWidth="2" />
              {bp.amp && (
                <path d="M -4 -10 A 5 5 0 0 1 4 -10" fill="none" stroke={tableroColor} strokeWidth="1.6" />
              )}
              {/* Barra colectora horizontal gruesa */}
              <line x1={-halfW + 10} y1="2" x2={halfW - 10} y2="2" stroke={tableroColor} strokeWidth="3.5" />
              {/* Derivaciones de circuitos */}
              {activeCircuits.map((c, ci) => {
                const ry = 16 + ci * 14;
                const polesTxt = Array.isArray(c.poles) && c.poles.length > 0 ? c.poles.join('-') : (c.posicionPolo || String(ci + 1));
                const brkTxt = c.breaker?.amp ? `${c.breaker.amp}A` : '';
                const calTxt = c.conductor || c.calibre || '';
                const loadTxt = String(c.equipo || c.descripcion || 'CARGA').slice(0, 20);
                const rowText = [polesTxt, brkTxt, calTxt, loadTxt].filter(Boolean).join(' | ');
                return (
                  <g key={`cab-ckt-${ci}`}>
                    <line x1={-halfW + 14} y1={ry - 3} x2={-halfW + 24} y2={ry - 3} stroke={tableroColor} strokeWidth="1.2" />
                    <path d={`M ${-halfW + 24} ${ry - 5} A 3 3 0 0 1 ${-halfW + 29} ${ry - 5}`} fill="none" stroke={tableroColor} strokeWidth="1.3" />
                    <text x={-halfW + 33} y={ry} fontSize="6.5" fill={isPrint ? '#0f172a' : '#cbd5e1'} className="font-mono">
                      {rowText}
                    </text>
                  </g>
                );
              })}
            </g>
          );
        }
        return (
          <g>
            <line x1="0" y1="-23" x2="0" y2="-16" stroke={tableroColor} strokeWidth="2" />
            <line x1="0" y1="16" x2="0" y2="23" stroke={tableroColor} strokeWidth="2" />
            <rect x="-24" y="-16" width="48" height="32" fill={isPrint ? '#ffffff' : '#082f49'} stroke={tableroColor} strokeWidth="2.2" />
            <polygon points="-24,16 24,16 24,-16" fill={tableroColor} />
            <line x1="-24" y1="16" x2="24" y2="-16" stroke={tableroColor} strokeWidth="1.8" />
          </g>
        );
      }
    }
  };

  const isDarkTheme = interactive;
  const activeCropRect = isCropMode && draftCrop ? draftCrop : savedCrop;
  const contentViewBoxStr = `${contentBounds.minX} ${contentBounds.minY} ${contentBounds.width} ${contentBounds.height}`;
  const cropViewBoxStr = activeCropRect
    ? `${Math.round(activeCropRect.x)} ${Math.round(activeCropRect.y)} ${Math.round(activeCropRect.width)} ${Math.round(activeCropRect.height)}`
    : null;
  const reportViewBoxStr = cropViewBoxStr || contentViewBoxStr;
  const reportW = activeCropRect ? activeCropRect.width : contentBounds.width;
  const reportH = activeCropRect ? activeCropRect.height : contentBounds.height;
  const reportAspect = Math.max(1.2, Math.min(2.6, reportW / Math.max(1, reportH)));

  const gridMinX = contentBounds.minX - 2000;
  const gridMinY = contentBounds.minY - 2000;
  const gridW = contentBounds.width + 4000;
  const gridH = contentBounds.height + 4000;

  const handleToggleCropMode = () => {
    if (isCropMode) {
      setIsCropMode(false);
      setDraftCrop(null);
      return;
    }
    const initRect = savedCrop || {
      x: contentBounds.minX,
      y: contentBounds.minY,
      width: contentBounds.width,
      height: contentBounds.height
    };
    setDraftCrop(initRect);
    setIsCropMode(true);
    handleFitToScreen(null, {
      ...initRect,
      cx: initRect.x + initRect.width / 2,
      cy: initRect.y + initRect.height / 2
    });
  };

  const handleSaveCrop = () => {
    if (!draftCrop || !resolvedProyectoId) return;
    saveDiagramCrop(resolvedProyectoId, draftCrop);
    setSavedCrop(draftCrop);
    setIsCropMode(false);
    setDraftCrop(null);
  };

  const handleResetCrop = () => {
    if (resolvedProyectoId) {
      clearDiagramCrop(resolvedProyectoId);
    }
    setSavedCrop(null);
    setDraftCrop(null);
    setIsCropMode(false);
    handleFitToScreen();
  };

  const branchesMeta = useMemo(() => {
    const branches = detectDiagramBranches(nodes, emergencyLinks);
    return branches.map((b) => {
      const bEmergency = emergencyLinks.filter((l) => b.nodeIds.includes(l.sourceId) && b.nodeIds.includes(l.targetId));
      const bBounds = computeDiagramBounds(b.nodes, getNodeCoords, bEmergency, {
        viewMode: activeViewMode,
        expandedNodeIds: propExpandedNodeIds
      });
      return {
        id: b.id,
        rootName: b.rootName,
        rootCode: b.rootCode,
        count: b.nodes.length,
        viewBox: `${bBounds.minX} ${bBounds.minY} ${bBounds.width} ${bBounds.height}`
      };
    });
  }, [nodes, emergencyLinks, getNodeCoords, activeViewMode, propExpandedNodeIds]);

  const scaleBoost = !isDarkTheme
    ? (printDensityBoost || Math.max(1.15, Math.min(2.1, Math.max(contentBounds.width, contentBounds.height) / 1450)))
    : 1;

  // Catálogo normalizado de sectores/ubicaciones + zonas espaciales
  const { sectorIndexMap, sectorList, sectorZones } = useMemo(() => {
    const counts = new Map();
    nodes.forEach((n) => {
      const sec = normalizeSectorName(n.ubicacion || n.datosTecnicos?.ubicacion);
      if (!sec) return;
      counts.set(sec, (counts.get(sec) || 0) + 1);
    });
    const list = Array.from(counts.entries())
      .sort((a, b) => a[0].localeCompare(b[0], 'es'))
      .map(([name, count], idx) => ({
        name,
        count,
        style: SECTOR_PALETTE[idx % SECTOR_PALETTE.length]
      }));
    const idxMap = new Map(list.map((s, idx) => [s.name, idx]));
    const zones = computeSectorZones(nodes, getNodeCoords, idxMap);
    return { sectorIndexMap: idxMap, sectorList: list, sectorZones: zones };
  }, [nodes, getNodeCoords]);

  const handleSelectSector = useCallback((sectorName) => {
    setSelectedSectorFilter(sectorName);
    if (!interactive || sectorName === 'ALL') {
      if (sectorName === 'ALL') handleFitToScreen(null, null, true);
      return;
    }
    const matching = nodes.filter(
      (n) => normalizeSectorName(n.ubicacion || n.datosTecnicos?.ubicacion) === sectorName
    );
    if (matching.length > 0) {
      const secBounds = computeDiagramBounds(matching, getNodeCoords, [], {
        viewMode: activeViewMode,
        expandedNodeIds: propExpandedNodeIds
      });
      handleFitToScreen(null, secBounds, true);
    }
  }, [interactive, nodes, getNodeCoords, activeViewMode, propExpandedNodeIds, handleFitToScreen]);

  return (
    <div 
      className={`w-full select-none ${
        isDarkTheme 
          ? 'bg-slate-950 text-slate-100 flex flex-col h-full' 
          : 'bg-white text-black p-3 border-2 border-black rounded-lg page-break'
      }`}
    >
      {/* Rejilla y Lienzo SVG */}
      <div 
        ref={containerRef}
        onMouseDown={handleCanvasMouseDown}
        onMouseMove={handleCanvasMouseMove}
        onMouseUp={handleCanvasMouseUp}
        onMouseLeave={handleCanvasMouseUp}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleCanvasMouseUp}
        onDoubleClick={() => handleFitToScreen(null, null, true)}
        style={!isDarkTheme ? { aspectRatio: `${reportAspect}` } : undefined}
        className={`relative overflow-hidden flex-1 flex items-center justify-center touch-none ${
          isDarkTheme
            ? 'bg-slate-950/95 cursor-grab active:cursor-grabbing'
            : 'bg-white p-1 w-full min-h-[260px] max-h-[560px] print:max-h-[155mm]'
        }`}
      >
        {/* Barra flotante compacta y táctil sobre el lienzo (siempre accesible aun con paneles ocultos) */}
        {isDarkTheme && (
          <div
            onMouseDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
            className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex flex-wrap items-center justify-center gap-1 sm:gap-1.5 bg-slate-900/95 backdrop-blur-md border border-slate-700/80 px-2.5 py-1.5 rounded-2xl shadow-2xl no-print max-w-[95%]"
          >
            <button
              type="button"
              onClick={() => {
                setAnimateTransform(true);
                setZoom(prev => Math.max(0.2, prev - 0.18));
              }}
              className="p-2 hover:bg-slate-800 text-slate-300 hover:text-white rounded-xl transition-colors cursor-pointer active:scale-95 min-w-[36px] min-h-[36px] flex items-center justify-center"
              title="Alejar (Zoom -)"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <span className="text-[11px] font-mono font-bold px-1.5 text-amber-400 min-w-[44px] text-center">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => {
                setAnimateTransform(true);
                setZoom(prev => Math.min(3.5, prev + 0.18));
              }}
              className="p-2 hover:bg-slate-800 text-slate-300 hover:text-white rounded-xl transition-colors cursor-pointer active:scale-95 min-w-[36px] min-h-[36px] flex items-center justify-center"
              title="Acercar (Zoom +)"
            >
              <ZoomIn className="w-4 h-4" />
            </button>

            <div className="w-px h-5 bg-slate-700/80 mx-0.5" />

            <button
              type="button"
              onClick={() => setIsNodesLocked((v) => !v)}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1.5 active:scale-95 min-h-[36px] border ${
                isNodesLocked
                  ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
                  : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
              }`}
              title={isNodesLocked ? 'Modo navegación: arrastrar mueve el plano sin mover equipos' : 'Modo edición: permite arrastrar equipos (> 8px)'}
            >
              {isNodesLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
              <span>{isNodesLocked ? 'Bloqueado' : 'Mover Equipos'}</span>
            </button>

            <button
              type="button"
              onClick={() => handleFitToScreen(null, null, true)}
              className="px-2.5 py-1.5 hover:bg-slate-800 text-slate-200 hover:text-amber-400 rounded-xl text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1.5 active:scale-95 min-h-[36px]"
              title="Ajustar zoom y centrado para ver todo el diagrama"
            >
              <Maximize className="w-3.5 h-3.5 text-amber-400" />
              <span>Centrar todo</span>
            </button>

            <button
              type="button"
              onClick={() => setShowSectors((v) => !v)}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1.5 active:scale-95 min-h-[36px] border ${
                showSectors
                  ? 'bg-violet-500/15 border-violet-500/40 text-violet-300'
                  : 'border-transparent hover:bg-slate-800 text-slate-300'
              }`}
              title="Mostrar u ocultar recuadros de zonas por ubicación/sector"
            >
              <MapPin className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Sectores</span>
            </button>

            {sectorList.length > 0 && (
              <div className="w-[175px]">
                <CustomCombobox
                  value={selectedSectorFilter}
                  onChange={(val) => handleSelectSector(val)}
                  allowCustom={false}
                  searchable={sectorList.length > 6}
                  sortMode="none"
                  options={[
                    { value: 'ALL', label: `Todos los sectores (${nodes.length})` },
                    ...sectorList.map((sec) => ({
                      value: sec.name,
                      label: `${sec.name} (${sec.count})`
                    }))
                  ]}
                  inputClassName="min-h-[36px] text-[11px] font-bold"
                />
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowTechLabels((v) => !v)}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1.5 active:scale-95 min-h-[36px] border ${
                showTechLabels
                  ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
                  : 'border-transparent hover:bg-slate-800 text-slate-300'
              }`}
              title="Mostrar u ocultar etiquetas técnicas sobre líneas de conexión"
            >
              <Tag className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Etiquetas técnicas</span>
            </button>

            <button
              type="button"
              onClick={() => setLocalViewMode((m) => (m === 'schematic' ? 'circuits' : 'schematic'))}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1.5 active:scale-95 min-h-[36px] border ${
                activeViewMode === 'circuits'
                  ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                  : 'border-transparent hover:bg-slate-800 text-slate-300'
              }`}
              title="Alternar entre Vista Esquemática compacta y Vista con Circuitos expandidos"
            >
              <Layers className="w-3.5 h-3.5" />
              <span className="hidden md:inline">{activeViewMode === 'circuits' ? 'Vista con Circuitos' : 'Vista Esquemática'}</span>
            </button>

            <button
              type="button"
              onClick={handleToggleCropMode}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1.5 active:scale-95 min-h-[36px] border ${
                isCropMode || savedCrop
                  ? 'bg-amber-500/20 border-amber-500/60 text-amber-300'
                  : 'border-transparent hover:bg-slate-800 text-slate-200 hover:text-amber-400'
              }`}
              title="Definir marco personalizado de recorte para PDF e Informe"
            >
              <Crop className="w-3.5 h-3.5 text-amber-400" />
              <span>{isCropMode ? 'Editando Marco' : 'Marco de impresión'}</span>
            </button>

            {isCropMode && (
              <>
                <button
                  type="button"
                  onClick={handleSaveCrop}
                  className="px-2.5 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-xl text-[11px] font-black transition-all cursor-pointer flex items-center gap-1 min-h-[36px]"
                  title="Guardar este encuadre para el PDF y el Informe"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Guardar encuadre</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetCrop}
                  className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1 min-h-[36px]"
                  title="Volver al encuadre automático total"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Restablecer automático</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={handleCompactLayout}
              className="px-2.5 py-1.5 bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-sky-300 rounded-xl text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1.5 active:scale-95 min-h-[36px]"
              title="Compactar ramas independientes para aprovechar al máximo la hoja horizontal"
            >
              <Minimize2 className="w-3.5 h-3.5" />
              <span>Compactar para plano</span>
            </button>

            <button
              type="button"
              onClick={handleAutoOrganize}
              className="px-2.5 py-1.5 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 rounded-xl text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1.5 active:scale-95 min-h-[36px]"
              title="Organizar automáticamente los nodos por niveles jerárquicos sin encimamientos"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Organizar automáticamente</span>
            </button>

            {hasCustomPositions && (
              <button
                type="button"
                onClick={handleAutoOrganize}
                className="px-2.5 py-1.5 hover:bg-slate-800 text-slate-300 hover:text-white rounded-xl text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1.5 active:scale-95 min-h-[36px]"
                title="Restablecer orden jerárquico limpio"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Restablecer orden</span>
              </button>
            )}
          </div>
        )}

        {nodes.length === 0 ? (
          <div className="text-center p-8 text-xs text-slate-600 font-mono">
            No hay elementos unifilares en el diagrama. Agrega algunos desde la barra lateral izquierda.
          </div>
        ) : (
          <div
            style={isDarkTheme ? {
              position: 'absolute',
              left: '50%',
              top: '50%',
              width: `${width}px`,
              height: `${height}px`,
              transform: `translate(calc(-50% + ${pan.x}px), calc(-50% + ${pan.y}px)) scale(${zoom})`,
              transformOrigin: 'center center',
              transition: animateTransform && !activeDragNodeId && !isPanning && !cropDragState ? 'transform 0.18s ease-out' : 'none'
            } : {
              width: '100%',
              height: '100%'
            }}
            className="flex items-center justify-center"
          >
            <svg 
              data-unifilar-svg="true"
              data-content-viewbox={contentViewBoxStr}
              data-crop-viewbox={cropViewBoxStr || ''}
              data-branches-meta={JSON.stringify(branchesMeta)}
              viewBox={isDarkTheme ? `0 0 ${width} ${height}` : reportViewBoxStr}
              preserveAspectRatio="xMidYMid meet"
              width={isDarkTheme ? width : '100%'}
              height={isDarkTheme ? height : '100%'}
              textRendering="geometricPrecision"
              className="overflow-visible font-mono select-none"
            >
              {/* Defs para Rejilla CAD y Marcadores */}
              <defs>
                {/* Rejilla CAD */}
                {isDarkTheme && (
                  <pattern id="cad-grid" width="40" height="40" patternUnits="userSpaceOnUse">
                    <circle cx="20" cy="20" r="1" fill="#1e293b" />
                    <line x1="0" y1="0" x2="40" y2="0" stroke="#0f172a" strokeWidth="0.5" />
                    <line x1="0" y1="0" x2="0" y2="40" stroke="#0f172a" strokeWidth="0.5" />
                  </pattern>
                )}

                {/* Flechas */}
                <marker 
                  id="arrow-black" 
                  viewBox="0 0 10 10" 
                  refX="22" 
                  refY="5" 
                  markerWidth="5" 
                  markerHeight="5" 
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="#000000" />
                </marker>
                <marker 
                  id="arrow-slate" 
                  viewBox="0 0 10 10" 
                  refX="22" 
                  refY="5" 
                  markerWidth="5" 
                  markerHeight="5" 
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="#64748b" />
                </marker>
                <marker 
                  id="arrow-amber" 
                  viewBox="0 0 10 10" 
                  refX="22" 
                  refY="5" 
                  markerWidth="5" 
                  markerHeight="5" 
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="#f59e0b" />
                </marker>
              </defs>

              {/* Fondo Rejilla CAD (cubre ampliamente incluso coordenadas negativas o muy grandes) */}
              {isDarkTheme && (
                <rect x={gridMinX} y={gridMinY} width={gridW} height={gridH} fill="url(#cad-grid)" />
              )}

              {/* 0. Recuadros de Zona / Sector por Ubicación (detrás de líneas y nodos) */}
              {showSectors && sectorZones.length > 0 && (
                <g data-sector-zones="true">
                  {sectorZones.map((z) => {
                    const isDimmed = selectedSectorFilter !== 'ALL' && selectedSectorFilter !== z.sectorName;
                    const strokeCol = isDarkTheme ? z.style.color : '#94a3b8';
                    const fillCol = isDarkTheme ? z.style.color : z.style.printFill;
                    const pillW = Math.min(240, z.sectorName.length * 6.2 + 26);
                    return (
                      <g key={z.id} opacity={isDimmed ? 0.18 : 1}>
                        <rect
                          x={z.x}
                          y={z.y}
                          width={z.width}
                          height={z.height}
                          rx="8"
                          fill={fillCol}
                          fillOpacity={isDarkTheme ? 0.08 : 0.28}
                          stroke={strokeCol}
                          strokeWidth={isDarkTheme ? '1.4' : '1.1'}
                          strokeDasharray="6,4"
                        />
                        <rect
                          x={z.x + 8}
                          y={z.y - 9}
                          width={pillW}
                          height="17"
                          rx="4"
                          fill={isDarkTheme ? '#0f172a' : '#ffffff'}
                          stroke={strokeCol}
                          strokeWidth="1"
                        />
                        <text
                          x={z.x + 15}
                          y={z.y + 3}
                          fontSize={isDarkTheme ? '8' : String(Math.round(8.5 * scaleBoost * 10) / 10)}
                          fontWeight="bold"
                          fill={isDarkTheme ? z.style.color : '#0f172a'}
                          className="font-mono select-none"
                        >
                          {`● ${z.sectorName} (${z.count})`}
                        </text>
                      </g>
                    );
                  })}
                </g>
              )}

              {/* 1. Líneas Conectoras Primarias / Normales (CAD Ortogonal con flechas, breaker y etiquetas) */}
              {nodes.map((node) => {
                if (!node.parentId) return null;
                const parentNode = nodes.find((n) => n.id === node.parentId);
                const parentCoords = getNodeCoords(node.parentId);
                const childCoords = getNodeCoords(node.id);
                const isChildTransfer = String(node.tipoElemento || '').toUpperCase() === 'TRANSFER';
                const targetX = isChildTransfer ? childCoords.x - 14 : childCoords.x;
                const targetY = isChildTransfer ? childCoords.y - 16 : childCoords.y - 20;
                const startY = parentCoords.y + 22;

                // Línea con ángulo de 90° (Ortogonal)
                const midY = (startY + targetY) / 2;
                const pathData = `M ${parentCoords.x} ${startY} L ${parentCoords.x} ${midY} L ${targetX} ${midY} L ${targetX} ${targetY}`;
                const meta = showTechLabels ? resolveLinkMetadata(parentNode, node) : null;
                const labelX = (parentCoords.x + targetX) / 2;
                const labelY = midY;
                const lineStroke = isDarkTheme ? '#64748b' : '#000000';
                const canvasBg = isDarkTheme ? '#020617' : '#ffffff';

                return (
                  <g key={`link-${node.id}`}>
                    <path
                      d={pathData}
                      fill="none"
                      stroke="transparent"
                      strokeWidth="10"
                    />
                    <path
                      d={pathData}
                      fill="none"
                      stroke={lineStroke}
                      strokeWidth={isDarkTheme ? '2.2' : String(Math.max(1.5, 1.35 * scaleBoost).toFixed(2))}
                      markerEnd={isDarkTheme ? 'url(#arrow-slate)' : 'url(#arrow-black)'}
                    />
                    {meta && (
                      <g>
                        {/* Arco semicircular de Breaker sobre el tramo saliente */}
                        {meta.breakerTxt && (
                          <path
                            d={`M ${parentCoords.x} ${startY + 8} A 6 6 0 0 1 ${parentCoords.x} ${startY + 20}`}
                            fill="none"
                            stroke={isDarkTheme ? '#f59e0b' : '#000000'}
                            strokeWidth={isDarkTheme ? '1.6' : String(Math.max(1.5, 1.4 * scaleBoost).toFixed(2))}
                          />
                        )}
                        {/* Trazos oblicuos de fases (2F o 3F) */}
                        {meta.fasesCount > 0 && Array.from({ length: meta.fasesCount }).map((_, fi) => {
                          const ty = targetY - 12 - fi * 5;
                          return (
                            <line
                              key={`ph-${fi}`}
                              x1={targetX - 5}
                              y1={ty + 3}
                              x2={targetX + 5}
                              y2={ty - 3}
                              stroke={lineStroke}
                              strokeWidth={isDarkTheme ? '1.2' : String(Math.max(1.2, 1.1 * scaleBoost).toFixed(2))}
                            />
                          );
                        })}
                        {/* Etiqueta técnica compacta con fondo sólido limpio */}
                        {meta.label && (() => {
                          const lblText = meta.label.slice(0, 32);
                          const lblFont = isDarkTheme ? 7.2 : Math.round(9 * scaleBoost * 10) / 10;
                          const boxW = lblText.length * (lblFont * 0.62) + 14;
                          const boxH = lblFont + 6;
                          return (
                            <g>
                              <rect
                                x={labelX - boxW / 2}
                                y={labelY - boxH / 2}
                                width={boxW}
                                height={boxH}
                                rx="3"
                                fill={canvasBg}
                                stroke={isDarkTheme ? '#334155' : '#94a3b8'}
                                strokeWidth="0.8"
                              />
                              <text
                                x={labelX}
                                y={labelY + lblFont * 0.35}
                                textAnchor="middle"
                                fontSize={lblFont}
                                fontWeight="bold"
                                fill={isDarkTheme ? '#e2e8f0' : '#0f172a'}
                                className="font-mono select-none"
                              >
                                {lblText}
                              </text>
                            </g>
                          );
                        })()}
                      </g>
                    )}
                  </g>
                );
              })}

              {/* 1.2 Líneas Conectoras de Emergencia (Generador -> borne superior derecho del ATS/MTS) */}
              {emergencyLinks.map((link) => {
                const genCoords = getNodeCoords(link.sourceId);
                const atsCoords = getNodeCoords(link.targetId);

                const startX = genCoords.x;
                const startY = genCoords.y + 24;
                const targetX = atsCoords.x + 14;
                const targetY = atsCoords.y - 16;
                const midY = (startY + targetY) / 2;
                const midX = (startX + targetX) / 2;
                const pathData = `M ${startX} ${startY} L ${startX} ${midY} L ${targetX} ${midY} L ${targetX} ${targetY}`;

                return (
                  <g key={link.id}>
                    <path
                      d={pathData}
                      fill="none"
                      stroke={isDarkTheme ? '#f59e0b' : '#b45309'}
                      strokeWidth={isDarkTheme ? '2.2' : '1.8'}
                      strokeDasharray="6,4"
                      markerEnd="url(#arrow-amber)"
                    />
                    <rect
                      x={midX - 38}
                      y={midY - 8}
                      width="76"
                      height="15"
                      rx="3"
                      fill={isDarkTheme ? '#1e1b4b' : '#fef3c7'}
                      stroke="#f59e0b"
                      strokeWidth="1"
                    />
                    <text
                      x={midX}
                      y={midY + 2.5}
                      textAnchor="middle"
                      fontSize="7"
                      fontWeight="bold"
                      fill={isDarkTheme ? '#f59e0b' : '#92400e'}
                      className="font-mono select-none"
                    >
                      EMERGENCIA (G)
                    </text>
                  </g>
                );
              })}

              {/* 2. Dibujar Nodos */}
              {nodes.map((node) => {
                const coords = getNodeCoords(node.id);
                const isSelected = selectedNodeId === node.id;
                const isExpandedTab =
                  String(node.tipoElemento || 'TABLERO').toUpperCase() === 'TABLERO' &&
                  (activeViewMode === 'circuits' || (Array.isArray(propExpandedNodeIds) && propExpandedNodeIds.includes(node.id)));
                const cabMetrics = isExpandedTab ? getExpandedCabinetMetrics(node) : null;
                const hasChildren = Array.isArray(node.children) && node.children.length > 0;
                const nameLines = splitNodeNameLines(node.nombre, 18);
                const techSub = getNodeTechSubtitle(node);

                const codeFont = isDarkTheme ? 8 : Math.round(9.5 * scaleBoost * 10) / 10;
                const nameFont = isDarkTheme ? 9.5 : Math.round(11 * scaleBoost * 10) / 10;
                const subFont = isDarkTheme ? 7.5 : Math.round(9 * scaleBoost * 10) / 10;
                const lineStep = Math.round(nameFont * 1.18);
                const labelPlateBg = isDarkTheme ? '#020617' : '#ffffff';

                const maxLineChars = Math.max(...nameLines.map((l) => l.length), techSub ? Math.min(34, techSub.length) * 0.72 : 0, 8);
                const plateW = Math.round(maxLineChars * (nameFont * 0.6) + 12);
                const plateH = nameLines.length * lineStep + (techSub ? subFont + 6 : 4);
                const labelBaseY = cabMetrics ? cabMetrics.boxH - 4 : 34;
                const nodeSector = normalizeSectorName(node.ubicacion || node.datosTecnicos?.ubicacion);
                const nodeSectorStyle = nodeSector ? getSectorStyle(nodeSector, sectorIndexMap) : null;
                const isSectorDimmed = selectedSectorFilter !== 'ALL' && nodeSector !== selectedSectorFilter;

                return (
                  <g
                    key={node.id}
                    transform={`translate(${coords.x}, ${coords.y})`}
                    data-nodeid={node.id}
                    opacity={isSectorDimmed ? 0.22 : 1}
                    className={`node-element group ${isNodesLocked ? 'cursor-grab active:cursor-grabbing' : 'cursor-move'}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (onNodeSelect) onNodeSelect(node);
                    }}
                    onMouseDown={(e) => {
                      if (!interactive || isNodesLocked) return;
                      e.stopPropagation();
                      dragThresholdMetRef.current = false;
                      setActiveDragNodeId(node.id);
                      setDragStartMouse({ x: e.clientX, y: e.clientY });
                      setDragStartNodePos(coords);
                    }}
                  >
                    {/* Outline de Selección (Estilo CAD fluorescente) */}
                    {isDarkTheme && isSelected && (
                      <rect
                        x={cabMetrics ? -cabMetrics.boxW / 2 - 6 : -34}
                        y="-26"
                        width={cabMetrics ? cabMetrics.boxW + 12 : 68}
                        height={cabMetrics ? cabMetrics.boxH + 16 : 52}
                        rx="6"
                        fill="none"
                        stroke="#f59e0b"
                        strokeWidth="2.5"
                        strokeDasharray="4,3"
                        className="animate-pulse"
                      />
                    )}

                    {/* Símbolo de Componente */}
                    {renderNodeSymbol(node, !isDarkTheme, isExpandedTab)}

                    {/* Identificador corto (ID) arriba del símbolo */}
                    <rect
                      x={-28}
                      y={-31 - codeFont}
                      width="56"
                      height={codeFont + 4}
                      rx="2"
                      fill={labelPlateBg}
                      opacity={isDarkTheme ? 0.75 : 1}
                    />
                    <text
                      x="0"
                      y="-30"
                      textAnchor="middle"
                      fontSize={codeFont}
                      fontWeight="bold"
                      fill={isDarkTheme ? '#94a3b8' : '#0f172a'}
                      className="font-mono select-none"
                    >
                      {getElementCode(node, node.tipoElemento)}
                    </text>

                    {/* Nombre real y subtítulo técnico: a la derecha si tiene hijos saliendo abajo o es VFD compuesto (cero colisión con cable) */}
                    {!cabMetrics && (hasChildren || node.tipoElemento === 'VARIADOR_FRECUENCIA') ? (
                      <g transform="translate(34, -6)">
                        <rect
                          x="-4"
                          y={-nameFont + 1}
                          width={plateW}
                          height={plateH + 4}
                          rx="3"
                          fill={labelPlateBg}
                          opacity={isDarkTheme ? 0.85 : 1}
                        />
                        <text
                          x="0"
                          y="0"
                          textAnchor="start"
                          fontSize={nameFont}
                          fontWeight="bold"
                          fill={isDarkTheme ? (isSelected ? '#f59e0b' : '#e2e8f0') : '#0f172a'}
                          className="font-sans select-none"
                        >
                          {nameLines.map((ln, li) => (
                            <tspan key={`nm-${li}`} x="0" dy={li === 0 ? 0 : lineStep}>{ln}</tspan>
                          ))}
                        </text>
                        {techSub && (
                          <text
                            x="0"
                            y={nameLines.length * lineStep + 1}
                            textAnchor="start"
                            fontSize={subFont}
                            fontWeight="bold"
                            fill={isDarkTheme ? '#38bdf8' : '#334155'}
                            className="font-mono select-none"
                          >
                            {String(techSub).slice(0, 34)}
                          </text>
                        )}
                      </g>
                    ) : !cabMetrics ? (
                      <g>
                        <rect
                          x={-plateW / 2}
                          y={labelBaseY - nameFont + 1}
                          width={plateW}
                          height={plateH + 4}
                          rx="3"
                          fill={labelPlateBg}
                          opacity={isDarkTheme ? 0.85 : 1}
                        />
                        <text
                          x="0"
                          y={labelBaseY}
                          textAnchor="middle"
                          fontSize={nameFont}
                          fontWeight="bold"
                          fill={isDarkTheme ? (isSelected ? '#f59e0b' : '#e2e8f0') : '#0f172a'}
                          className="font-sans select-none"
                        >
                          {nameLines.map((ln, li) => (
                            <tspan key={`nm-${li}`} x="0" dy={li === 0 ? 0 : lineStep}>{ln}</tspan>
                          ))}
                        </text>
                        {techSub && (
                          <text
                            x="0"
                            y={labelBaseY + nameLines.length * lineStep + 1}
                            textAnchor="middle"
                            fontSize={subFont}
                            fontWeight="bold"
                            fill={isDarkTheme ? '#38bdf8' : '#334155'}
                            className="font-mono select-none"
                          >
                            {String(techSub).slice(0, 34)}
                          </text>
                        )}
                      </g>
                    ) : (
                      techSub && (
                        <text
                          x="0"
                          y={labelBaseY + 2}
                          textAnchor="middle"
                          fontSize={subFont}
                          fontWeight="bold"
                          fill={isDarkTheme ? '#38bdf8' : '#334155'}
                          className="font-mono select-none"
                        >
                          {String(techSub).slice(0, 34)}
                        </text>
                      )
                    )}

                    {/* Micro-pastilla de sector / ubicación */}
                    {nodeSector && nodeSectorStyle && !cabMetrics && (() => {
                      const secY = hasChildren
                        ? Math.max(24, nameLines.length * lineStep + (techSub ? subFont + 6 : 4))
                        : labelBaseY + nameLines.length * lineStep + (techSub ? subFont + 8 : 6);
                      const secX = hasChildren ? 34 : 0;
                      const secAnchor = hasChildren ? 'start' : 'middle';
                      const secFont = isDarkTheme ? 6.5 : Math.round(7.5 * scaleBoost * 10) / 10;
                      const secShort = nodeSector.slice(0, 22);
                      return (
                        <text
                          x={secX}
                          y={secY}
                          textAnchor={secAnchor}
                          fontSize={secFont}
                          fontWeight="bold"
                          fill={isDarkTheme ? nodeSectorStyle.color : nodeSectorStyle.printStroke}
                          className="font-mono select-none"
                        >
                          {`● ${secShort}`}
                        </text>
                      );
                    })()}
                  </g>
                );
              })}

              {/* 3. Marco de Encuadre / Recorte tipo Screenshot (solo modo interactivo) */}
              {isDarkTheme && isCropMode && draftCrop && (() => {
                const handleR = Math.max(5, 7 / zoom);
                const strokeW = Math.max(1.5, 2.5 / zoom);
                const handles = [
                  { id: 'nw', x: draftCrop.x, y: draftCrop.y, cursor: 'nwse-resize' },
                  { id: 'n', x: draftCrop.x + draftCrop.width / 2, y: draftCrop.y, cursor: 'ns-resize' },
                  { id: 'ne', x: draftCrop.x + draftCrop.width, y: draftCrop.y, cursor: 'nesw-resize' },
                  { id: 'e', x: draftCrop.x + draftCrop.width, y: draftCrop.y + draftCrop.height / 2, cursor: 'ew-resize' },
                  { id: 'se', x: draftCrop.x + draftCrop.width, y: draftCrop.y + draftCrop.height, cursor: 'nwse-resize' },
                  { id: 's', x: draftCrop.x + draftCrop.width / 2, y: draftCrop.y + draftCrop.height, cursor: 'ns-resize' },
                  { id: 'sw', x: draftCrop.x, y: draftCrop.y + draftCrop.height, cursor: 'nesw-resize' },
                  { id: 'w', x: draftCrop.x, y: draftCrop.y + draftCrop.height / 2, cursor: 'ew-resize' }
                ];
                return (
                  <g data-crop-overlay="true">
                    {/* Oscurecimiento sutil fuera del marco */}
                    <rect x={gridMinX} y={gridMinY} width={gridW} height={Math.max(0, draftCrop.y - gridMinY)} fill="rgba(2, 6, 23, 0.55)" pointerEvents="none" />
                    <rect x={gridMinX} y={draftCrop.y + draftCrop.height} width={gridW} height={Math.max(0, gridMinY + gridH - (draftCrop.y + draftCrop.height))} fill="rgba(2, 6, 23, 0.55)" pointerEvents="none" />
                    <rect x={gridMinX} y={draftCrop.y} width={Math.max(0, draftCrop.x - gridMinX)} height={draftCrop.height} fill="rgba(2, 6, 23, 0.55)" pointerEvents="none" />
                    <rect x={draftCrop.x + draftCrop.width} y={draftCrop.y} width={Math.max(0, gridMinX + gridW - (draftCrop.x + draftCrop.width))} height={draftCrop.height} fill="rgba(2, 6, 23, 0.55)" pointerEvents="none" />

                    {/* Rectángulo arrastrable del marco */}
                    <rect
                      x={draftCrop.x}
                      y={draftCrop.y}
                      width={draftCrop.width}
                      height={draftCrop.height}
                      fill="rgba(245, 158, 11, 0.04)"
                      stroke="#f59e0b"
                      strokeWidth={strokeW}
                      strokeDasharray={`${8 / zoom},${5 / zoom}`}
                      className="cursor-move"
                      onMouseDown={(e) => startCropDrag(e, 'move')}
                    />

                    {/* Etiqueta superior del marco */}
                    <g
                      transform={`translate(${draftCrop.x}, ${draftCrop.y - 18 / zoom})`}
                      className="cursor-move"
                      onMouseDown={(e) => startCropDrag(e, 'move')}
                    >
                      <rect x="0" y="0" width={150 / zoom} height={16 / zoom} rx={4 / zoom} fill="#f59e0b" />
                      <text
                        x={75 / zoom}
                        y={11 / zoom}
                        textAnchor="middle"
                        fontSize={9 / zoom}
                        fontWeight="900"
                        fill="#020617"
                        className="font-mono select-none"
                      >
                        ENCUADRE PDF / INFORME
                      </text>
                    </g>

                    {/* 8 Manijas (4 esquinas + 4 lados) */}
                    {handles.map((h) => (
                      <rect
                        key={h.id}
                        x={h.x - handleR}
                        y={h.y - handleR}
                        width={handleR * 2}
                        height={handleR * 2}
                        rx={2 / zoom}
                        fill="#f59e0b"
                        stroke="#020617"
                        strokeWidth={1.5 / zoom}
                        style={{ cursor: h.cursor }}
                        onMouseDown={(e) => startCropDrag(e, h.id)}
                      />
                    ))}
                  </g>
                );
              })()}
            </svg>
          </div>
        )}
      </div>

      {/* Leyenda y Cajetín en la parte inferior para el Informe y PDF impreso */}
      {!isDarkTheme && (
        <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-4 border-t-2 border-black pt-4 font-mono text-black text-[10px] uppercase">
          
          {/* Columna 1 y 2: LEYENDA TÉCNICA */}
          <div className="md:col-span-2 border border-black p-3 rounded bg-white">
            <h4 className="font-black text-xs border-b border-black pb-1 mb-2">Leyenda Unifilar</h4>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <div className="flex items-center gap-2">
                <svg width="24" height="24" className="overflow-visible shrink-0">
                  <rect x="4" y="2" width="16" height="20" fill="none" stroke="black" strokeWidth="1.5" />
                  <line x1="4" y1="8" x2="20" y2="8" stroke="black" strokeWidth="1.2" />
                  <text x="12" y="17" textAnchor="middle" fontSize="6" fontWeight="bold">kWh</text>
                </svg>
                <span>Medidor (kWh)</span>
              </div>
              <div className="flex items-center gap-2">
                <svg width="24" height="24" className="overflow-visible shrink-0">
                  <circle cx="12" cy="8" r="6" fill="none" stroke="black" strokeWidth="1.5" />
                  <circle cx="12" cy="16" r="6" fill="none" stroke="black" strokeWidth="1.5" />
                </svg>
                <span>Transformador</span>
              </div>
              <div className="flex items-center gap-2">
                <svg width="24" height="24" className="overflow-visible shrink-0">
                  <circle cx="12" cy="12" r="9" fill="none" stroke="black" strokeWidth="1.5" />
                  <text x="12" y="15.5" textAnchor="middle" fontSize="10" fontWeight="bold">G</text>
                </svg>
                <span>Generador</span>
              </div>
              <div className="flex items-center gap-2">
                <svg width="24" height="24" className="overflow-visible shrink-0">
                  <rect x="2" y="5" width="20" height="14" fill="none" stroke="black" strokeWidth="1.5" />
                  <text x="12" y="14.5" textAnchor="middle" fontSize="6.5" fontWeight="bold">ATS</text>
                </svg>
                <span>Transferencia (ATS)</span>
              </div>
              <div className="flex items-center gap-2">
                <svg width="24" height="24" className="overflow-visible shrink-0">
                  <rect x="2" y="4" width="20" height="16" fill="none" stroke="black" strokeWidth="1.5" />
                  <polygon points="2,20 22,20 22,4" fill="black" />
                </svg>
                <span>Tablero Eléctrico</span>
              </div>
              <div className="flex items-center gap-2">
                <svg width="24" height="24" className="overflow-visible shrink-0">
                  <rect x="4" y="3" width="16" height="18" fill="none" stroke="black" strokeWidth="1.5" />
                  <line x1="7" y1="10" x2="17" y2="10" stroke="black" strokeWidth="2" />
                  <line x1="7" y1="14" x2="17" y2="14" stroke="black" strokeWidth="2" />
                </svg>
                <span>Banco Condens.</span>
              </div>
              <div className="flex items-center gap-2">
                <svg width="24" height="24" className="overflow-visible shrink-0">
                  <rect x="4" y="2" width="16" height="20" fill="none" stroke="black" strokeWidth="1.5" />
                  <line x1="4" y1="6" x2="20" y2="6" stroke="black" strokeWidth="1.2" />
                  <line x1="4" y1="18" x2="20" y2="18" stroke="black" strokeWidth="1.2" />
                  <text x="12" y="14" textAnchor="middle" fontSize="5.5" fontWeight="bold">MCC</text>
                </svg>
                <span>CCM (MCC)</span>
              </div>
              <div className="flex items-center gap-2">
                <svg width="24" height="24" className="overflow-visible shrink-0">
                  <rect x="2" y="5" width="20" height="14" rx="2" fill="none" stroke="black" strokeWidth="1.5" />
                  <text x="12" y="14.5" textAnchor="middle" fontSize="6" fontWeight="bold">VFD</text>
                </svg>
                <span>Variador (VFD)</span>
              </div>
              <div className="flex items-center gap-2">
                <svg width="24" height="24" className="overflow-visible shrink-0">
                  <circle cx="12" cy="12" r="9" fill="none" stroke="black" strokeWidth="1.5" />
                  <text x="12" y="15.5" textAnchor="middle" fontSize="9.5" fontWeight="bold">M</text>
                </svg>
                <span>Motor (M)</span>
              </div>
              <div className="flex items-center gap-2">
                <svg width="24" height="24" className="overflow-visible shrink-0">
                  <line x1="12" y1="2" x2="12" y2="22" stroke="black" strokeWidth="1.5" />
                  <path d="M 12 7 A 5 5 0 0 1 12 17" fill="none" stroke="black" strokeWidth="1.5" />
                </svg>
                <span>Breaker</span>
              </div>
              <div className="flex items-center gap-2">
                <svg width="24" height="24" className="overflow-visible shrink-0">
                  <line x1="12" y1="2" x2="12" y2="14" stroke="black" strokeWidth="1.5" />
                  <line x1="4" y1="14" x2="20" y2="14" stroke="black" strokeWidth="1.5" />
                  <line x1="8" y1="18" x2="16" y2="18" stroke="black" strokeWidth="1.5" />
                </svg>
                <span>Puesta a Tierra</span>
              </div>
            </div>
          </div>

          {/* Columna 3: CAJETÍN DE DATOS */}
          <div className="border border-black p-3 rounded bg-white flex flex-col justify-between space-y-1">
            <div>
              <div className="border-b border-black pb-1 mb-1.5 flex justify-between items-center">
                <h4 className="font-black text-xs">Datos del Plano</h4>
                <span className="text-[8px] bg-black text-white px-1.5 py-0.5 rounded font-sans">CAD</span>
              </div>
              <p className="truncate"><strong className="text-slate-600">Empresa:</strong> {companyName}</p>
              <p className="line-clamp-2 leading-tight"><strong className="text-slate-600">Proyecto:</strong> {projectName}</p>
              <p className="truncate"><strong className="text-slate-600">Contenido:</strong> Diagrama Unifilar</p>
            </div>
            
            <div className="border-t border-black/30 pt-1.5 text-[8px] flex justify-between items-center text-slate-600 font-sans">
              <span>Fecha: {new Date().toLocaleDateString('es-ES')}</span>
              <span className="font-mono text-black font-bold text-[9px] border border-black px-1">PLANO N° IE-01</span>
            </div>
          </div>

        </div>
      )}
    </div>
  );
}
