import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { ZoomIn, ZoomOut, RotateCcw, Maximize, Sparkles, Crop, Check, X } from 'lucide-react';
import useStore, { getElementCode } from '../store/useStore';

const CROP_STORAGE_PREFIX = 'selectric_unifilar_crop_';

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
 * Calcula el Bounding Box exacto de los nodos reales y badges de emergencia,
 * excluyendo la rejilla de fondo (cad-grid) y el lienzo vacío.
 */
export function computeDiagramBounds(nodes = [], getNodeCoords, emergencyLinks = []) {
  if (!Array.isArray(nodes) || nodes.length === 0 || typeof getNodeCoords !== 'function') {
    return { minX: 0, minY: 0, maxX: 800, maxY: 500, width: 800, height: 500, cx: 400, cy: 250 };
  }

  let rawMinX = Infinity;
  let rawMaxX = -Infinity;
  let rawMinY = Infinity;
  let rawMaxY = -Infinity;

  nodes.forEach((n) => {
    const pos = getNodeCoords(n.id);
    if (!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.y)) return;
    rawMinX = Math.min(rawMinX, pos.x - 95);
    rawMaxX = Math.max(rawMaxX, pos.x + 95);
    rawMinY = Math.min(rawMinY, pos.y - 45);
    rawMaxY = Math.max(rawMaxY, pos.y + 58);
  });

  (emergencyLinks || []).forEach((link) => {
    const gen = getNodeCoords(link.sourceId);
    const ats = getNodeCoords(link.targetId);
    if (!gen || !ats) return;
    const midX = (gen.x + ats.x) / 2;
    const midY = (gen.y + ats.y) / 2;
    if (Number.isFinite(midX) && Number.isFinite(midY)) {
      rawMinX = Math.min(rawMinX, midX - 45);
      rawMaxX = Math.max(rawMaxX, midX + 45);
      rawMinY = Math.min(rawMinY, midY - 16);
      rawMaxY = Math.max(rawMaxY, midY + 16);
    }
  });

  if (!Number.isFinite(rawMinX) || !Number.isFinite(rawMaxX)) {
    return { minX: 0, minY: 0, maxX: 800, maxY: 500, width: 800, height: 500, cx: 400, cy: 250 };
  }

  const padX = 65;
  const padY = 55;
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

export default function DiagramaUnifilarBlueprint({ 
  elementos = [], 
  companyName = 'EMPRESA', 
  projectName = 'PROYECTO',
  proyectoId = null,
  interactive = false,
  selectedNodeId = null,
  onNodeSelect = null
}) {
  const containerRef = useRef(null);
  const { updateElementoUnifilar } = useStore();
  const resolvedProyectoId = proyectoId || elementos?.[0]?.proyectoId || null;

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [panStart, setPanStart] = useState({ x: 0, y: 0 });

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

  // Bounding box real de los nodos y badges (sin rejilla)
  const contentBounds = useMemo(
    () => computeDiagramBounds(nodes, getNodeCoords, emergencyLinks),
    [nodes, getNodeCoords, emergencyLinks]
  );

  // Encajar todo (Centrar todo) usando el bounding box real o el marco de encuadre
  const handleFitToScreen = useCallback((overrideCoordsMap = null, customBounds = null) => {
    if (!interactive || !containerRef.current || nodes.length === 0) return;
    const rect = containerRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const bounds = customBounds || (
      overrideCoordsMap
        ? computeDiagramBounds(nodes, (id) => getNodeCoords(id, overrideCoordsMap), emergencyLinks)
        : contentBounds
    );

    const bboxW = Math.max(240, bounds.width);
    const bboxH = Math.max(180, bounds.height);
    const availW = Math.max(200, rect.width - 56);
    const availH = Math.max(200, rect.height - 96);
    const nextZoom = Math.min(1.45, Math.max(0.18, Math.min(availW / bboxW, availH / bboxH)));

    const nextPanX = (width / 2 - bounds.cx) * nextZoom;
    const nextPanY = (height / 2 - bounds.cy) * nextZoom;

    setZoom(nextZoom);
    setPan({ x: nextPanX, y: nextPanY });
  }, [interactive, nodes, getNodeCoords, emergencyLinks, contentBounds, width, height]);

  // Organizar automáticamente (Auto-Layout jerárquico limpio + Fit to Screen)
  const handleAutoOrganize = useCallback(() => {
    if (!interactive || nodes.length === 0) return;
    setTempNodePositions({});
    nodes.forEach((node) => {
      const targetPos = autoLayoutCoords[node.id];
      if (!targetPos) return;
      const curX = node.datosTecnicos?.positionX;
      const curY = node.datosTecnicos?.positionY;
      if (curX !== targetPos.x || curY !== targetPos.y) {
        updateElementoUnifilar(node.proyectoId, node.id, {
          datosTecnicos: {
            ...(node.datosTecnicos || {}),
            positionX: targetPos.x,
            positionY: targetPos.y
          }
        });
      }
    });
    requestAnimationFrame(() => {
      handleFitToScreen(autoLayoutCoords);
    });
  }, [interactive, nodes, autoLayoutCoords, updateElementoUnifilar, handleFitToScreen]);

  const hasCustomPositions = useMemo(() => {
    if (Object.keys(tempNodePositions).length > 0) return true;
    return nodes.some((n) => n.datosTecnicos?.positionX !== undefined && n.datosTecnicos?.positionY !== undefined);
  }, [tempNodePositions, nodes]);

  // Fit inicial y observación de redimensionamiento del contenedor (al ocultar/mostrar paneles)
  const didInitialFitRef = useRef(false);
  useEffect(() => {
    if (!interactive || !containerRef.current) return;
    if (nodes.length === 0) {
      didInitialFitRef.current = false;
      return;
    }
    if (!didInitialFitRef.current) {
      didInitialFitRef.current = true;
      const timer = setTimeout(() => handleFitToScreen(), 40);
      return () => clearTimeout(timer);
    }
  }, [interactive, nodes.length, handleFitToScreen]);

  const activeDragRef = useRef(false);
  activeDragRef.current = Boolean(activeDragNodeId || isPanning || cropDragState);

  useEffect(() => {
    if (!interactive || !containerRef.current || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      if (!activeDragRef.current && nodes.length > 0) {
        handleFitToScreen();
      }
    });
    ro.observe(containerRef.current);
    return () => ro.disconnect();
  }, [interactive, nodes.length, handleFitToScreen]);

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

  // PANNING (Arrastrar lienzo completo)
  const handleCanvasMouseDown = (e) => {
    if (!interactive) return;
    if (e.button !== 0) return; // solo click izquierdo
    if (e.target.closest('.node-element') || e.target.closest('[data-crop-overlay="true"]')) return;
    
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

    // Manejar arrastre activo del nodo
    if (interactive && activeDragNodeId) {
      const deltaX = (e.clientX - dragStartMouse.x) / zoom;
      const deltaY = (e.clientY - dragStartMouse.y) / zoom;
      
      setTempNodePositions(prev => ({
        ...prev,
        [activeDragNodeId]: {
          x: dragStartNodePos.x + deltaX,
          y: dragStartNodePos.y + deltaY
        }
      }));
    }
  };

  const handleCanvasMouseUp = () => {
    setIsPanning(false);
    if (cropDragState) {
      setCropDragState(null);
    }

    // Finalizar arrastre de nodo y guardar
    if (activeDragNodeId) {
      const finalPos = tempNodePositions[activeDragNodeId];
      if (finalPos) {
        // Snapping a la rejilla de 20px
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
      setActiveDragNodeId(null);
    }
  };

  // TOUCH SUPPORT para móviles e iPads
  const handleTouchStart = (e) => {
    if (!interactive) return;
    const touch = e.touches[0];
    if (e.target.closest('.node-element')) {
      const nodeEl = e.target.closest('.node-element');
      const nodeId = nodeEl.dataset.nodeid;
      const startPos = getNodeCoords(nodeId);
      
      setActiveDragNodeId(nodeId);
      setDragStartMouse({ x: touch.clientX, y: touch.clientY });
      setDragStartNodePos(startPos);
    } else {
      setIsPanning(true);
      setPanStart({ x: touch.clientX - pan.x, y: touch.clientY - pan.y });
    }
  };

  const handleTouchMove = (e) => {
    if (!interactive) return;
    const touch = e.touches[0];

    if (activeDragNodeId) {
      const deltaX = (touch.clientX - dragStartMouse.x) / zoom;
      const deltaY = (touch.clientY - dragStartMouse.y) / zoom;
      setTempNodePositions(prev => ({
        ...prev,
        [activeDragNodeId]: {
          x: dragStartNodePos.x + deltaX,
          y: dragStartNodePos.y + deltaY
        }
      }));
    } else if (isPanning) {
      setPan({
        x: touch.clientX - panStart.x,
        y: touch.clientY - panStart.y
      });
    }
  };

  // WHEEL ZOOM
  const handleWheel = (e) => {
    if (!interactive) return;
    e.preventDefault();
    const scaleFactor = 1.1;
    if (e.deltaY < 0) {
      setZoom(prev => Math.min(3, prev * scaleFactor));
    } else {
      setZoom(prev => Math.max(0.3, prev / scaleFactor));
    }
  };

  const resetView = () => {
    handleAutoOrganize();
  };

  // RENDERIZADO DE SÍMBOLOS ELÉCTRICOS
  const renderNodeSymbol = (type, isPrint) => {
    const accentColor = isPrint ? '#000000' : '#f59e0b';
    const trafoColor = isPrint ? '#000000' : '#8b5cf6';
    const transferColor = isPrint ? '#000000' : '#10b981';
    const capacitorColor = isPrint ? '#000000' : '#06b6d4';
    const subColor = isPrint ? '#000000' : '#ec4899';
    const activeFill = isPrint ? 'none' : undefined;

    switch (type) {
      case 'GENERADOR':
        return (
          <g>
            <circle cx="0" cy="0" r="20" fill={activeFill || '#1e1b4b'} stroke={accentColor} strokeWidth="2.5" />
            <text x="0" y="5" textAnchor="middle" fill={accentColor} className="text-sm font-black font-mono">G</text>
          </g>
        );
      case 'TRANSFORMADOR':
        return (
          <g transform="scale(1)">
            <circle cx="0" cy="-8" r="14" fill="none" stroke={trafoColor} strokeWidth="2.5" />
            <circle cx="0" cy="8" r="14" fill="none" stroke={trafoColor} strokeWidth="2.5" />
          </g>
        );
      case 'TRANSFER':
        return (
          <g>
            <rect x="-24" y="-14" width="48" height="28" rx="5" fill={activeFill || '#022c22'} stroke={transferColor} strokeWidth="2.5" />
            <text x="0" y="4" textAnchor="middle" fill={transferColor} className="text-[9px] font-black font-mono">ATS</text>
          </g>
        );
      case 'PUESTA_TIERRA':
        return (
          <g transform="scale(0.9)">
            <line x1="0" y1="-18" x2="0" y2="4" stroke={transferColor} strokeWidth="2.5" />
            <line x1="-14" y1="4" x2="14" y2="4" stroke={transferColor} strokeWidth="2.5" />
            <line x1="-9" y1="10" x2="9" y2="10" stroke={transferColor} strokeWidth="2" />
            <line x1="-4" y1="16" x2="4" y2="16" stroke={transferColor} strokeWidth="1.5" />
          </g>
        );
      case 'SUBESTACION':
        return (
          <g>
            <polygon points="0,-20 18,-6 11,16 -11,16 -18,-6" fill={activeFill || '#311042'} stroke={subColor} strokeWidth="2.5" />
            <rect x="-6" y="-6" width="12" height="12" fill="none" stroke={subColor} strokeWidth="1.5" />
          </g>
        );
      case 'BANCO_CONDENSADOR':
      case 'OTRO':
        return (
          <g>
            <circle cx="0" cy="0" r="18" fill={activeFill || '#083344'} stroke={capacitorColor} strokeWidth="2.5" />
            <line x1="-5" y1="-8" x2="-5" y2="8" stroke={capacitorColor} strokeWidth="2" />
            <line x1="5" y1="-8" x2="5" y2="8" stroke={capacitorColor} strokeWidth="2" />
            <line x1="-12" y1="0" x2="-5" y2="0" stroke={capacitorColor} strokeWidth="1.5" />
            <line x1="5" y1="0" x2="12" y2="0" stroke={capacitorColor} strokeWidth="1.5" />
          </g>
        );
      case 'TABLERO':
      default:
        return (
          <g>
            <rect x="-26" y="-18" width="52" height="36" rx="4" fill={activeFill || '#082f49'} stroke={isPrint ? '#000000' : '#0ea5e9'} strokeWidth="2.5" />
            <line x1="0" y1="-14" x2="0" y2="14" stroke={isPrint ? '#000000' : '#0ea5e9'} strokeWidth="1" strokeDasharray="3,3" />
            <rect x="-18" y="-11" width="8" height="5" fill={isPrint ? '#000000' : '#0ea5e9'} />
            <rect x="10" y="-3" width="8" height="5" fill={isPrint ? '#000000' : '#0ea5e9'} />
            <rect x="-18" y="5" width="8" height="5" fill={isPrint ? '#000000' : '#0ea5e9'} />
          </g>
        );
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
        onWheel={handleWheel}
        onDoubleClick={() => handleFitToScreen()}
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
              onClick={() => setZoom(prev => Math.max(0.2, prev - 0.15))}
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
              onClick={() => setZoom(prev => Math.min(3, prev + 0.15))}
              className="p-2 hover:bg-slate-800 text-slate-300 hover:text-white rounded-xl transition-colors cursor-pointer active:scale-95 min-w-[36px] min-h-[36px] flex items-center justify-center"
              title="Acercar (Zoom +)"
            >
              <ZoomIn className="w-4 h-4" />
            </button>

            <div className="w-px h-5 bg-slate-700/80 mx-0.5" />

            <button
              type="button"
              onClick={() => handleFitToScreen()}
              className="px-2.5 py-1.5 hover:bg-slate-800 text-slate-200 hover:text-amber-400 rounded-xl text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1.5 active:scale-95 min-h-[36px]"
              title="Ajustar zoom y centrado para ver todo el diagrama"
            >
              <Maximize className="w-3.5 h-3.5 text-amber-400" />
              <span>Centrar todo</span>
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
              transition: activeDragNodeId || isPanning || cropDragState ? 'none' : 'transform 0.15s ease-out'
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
              viewBox={isDarkTheme ? `0 0 ${width} ${height}` : reportViewBoxStr}
              preserveAspectRatio="xMidYMid meet"
              width={isDarkTheme ? width : '100%'}
              height={isDarkTheme ? height : '100%'}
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

              {/* 1. Líneas Conectoras Primarias / Normales (CAD Ortogonal con flechas) */}
              {nodes.map((node) => {
                if (!node.parentId) return null;
                const parentCoords = getNodeCoords(node.parentId);
                const childCoords = getNodeCoords(node.id);

                // Línea con ángulo de 90° (Ortogonal)
                const midY = (parentCoords.y + childCoords.y) / 2;
                const pathData = `M ${parentCoords.x} ${parentCoords.y} L ${parentCoords.x} ${midY} L ${childCoords.x} ${midY} L ${childCoords.x} ${childCoords.y}`;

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
                      stroke={isDarkTheme ? '#475569' : '#000000'} 
                      strokeWidth={isDarkTheme ? '2.5' : '1.5'} 
                      markerEnd={isDarkTheme ? 'url(#arrow-slate)' : 'url(#arrow-black)'}
                    />
                  </g>
                );
              })}

              {/* 1.2 Líneas Conectoras de Emergencia (Generador -> ATS/MTS) (Observación 18) */}
              {emergencyLinks.map((link) => {
                const genCoords = getNodeCoords(link.sourceId);
                const atsCoords = getNodeCoords(link.targetId);
                
                // Conectar desde el lado derecho del Generador hacia la entrada de emergencia del ATS
                const midX = (genCoords.x + atsCoords.x) / 2;
                const midY = (genCoords.y + atsCoords.y) / 2;
                const pathData = `M ${genCoords.x} ${genCoords.y} L ${midX} ${genCoords.y} L ${midX} ${atsCoords.y} L ${atsCoords.x} ${atsCoords.y}`;

                return (
                  <g key={link.id}>
                    {/* Línea discontinua de emergencia */}
                    <path 
                      d={pathData} 
                      fill="none" 
                      stroke={isDarkTheme ? '#f59e0b' : '#d97706'} 
                      strokeWidth={isDarkTheme ? '2.5' : '2'} 
                      strokeDasharray="6,4"
                      markerEnd="url(#arrow-amber)"
                    />
                    {/* Badge de Emergencia */}
                    <rect 
                      x={midX - 38} 
                      y={midY - 8} 
                      width="76" 
                      height="16" 
                      rx="4" 
                      fill={isDarkTheme ? '#1e1b4b' : '#fef3c7'} 
                      stroke="#f59e0b" 
                      strokeWidth="1" 
                    />
                    <text 
                      x={midX} 
                      y={midY + 3} 
                      textAnchor="middle" 
                      fontSize="7.5" 
                      fontWeight="black" 
                      fill="#f59e0b" 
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

                return (
                  <g 
                    key={node.id} 
                    transform={`translate(${coords.x}, ${coords.y})`}
                    data-nodeid={node.id}
                    className="node-element group cursor-grab active:cursor-grabbing"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (onNodeSelect) onNodeSelect(node);
                    }}
                    onMouseDown={(e) => {
                      if (!interactive) return;
                      e.stopPropagation();
                      setActiveDragNodeId(node.id);
                      setDragStartMouse({ x: e.clientX, y: e.clientY });
                      setDragStartNodePos(coords);
                    }}
                  >
                    {/* Outline de Selección (Estilo CAD fluorescente) */}
                    {isDarkTheme && isSelected && (
                      <rect 
                        x="-34" 
                        y="-26" 
                        width="68" 
                        height="52" 
                        rx="8" 
                        fill="none" 
                        stroke="#f59e0b" 
                        strokeWidth="2.5" 
                        strokeDasharray="4,3" 
                        className="animate-pulse" 
                      />
                    )}

                    {/* Símbolo de Componente */}
                    {renderNodeSymbol(node.tipoElemento, !isDarkTheme)}

                    {/* Texto del Nombre del Equipo */}
                    <text 
                      x="0" 
                      y="36" 
                      textAnchor="middle" 
                      fontSize={!isDarkTheme && nodes.length > 10 ? '10.5' : '9.5'}
                      fontWeight="black"
                      fill={isDarkTheme ? (isSelected ? '#f59e0b' : '#cbd5e1') : '#0f172a'}
                      className="font-sans select-none tracking-wide"
                    >
                      {node.nombre.length > 22 ? `${node.nombre.slice(0, 20)}...` : node.nombre}
                    </text>

                    {/* Identificador (ID) del Equipo */}
                    <text 
                      x="0" 
                      y="-28" 
                      textAnchor="middle" 
                      fontSize={!isDarkTheme && nodes.length > 10 ? '8.5' : '8'}
                      fontWeight="bold"
                      fill={isDarkTheme ? '#64748b' : '#0f172a'}
                      className="font-mono select-none"
                    >
                      {getElementCode(node, node.tipoElemento)}
                    </text>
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
                  <rect x="2" y="2" width="20" height="20" fill="none" stroke="black" strokeWidth="1.5" />
                  <line x1="12" y1="2" x2="12" y2="22" stroke="black" strokeWidth="1" strokeDasharray="1,1" />
                </svg>
                <span>Tablero / Panel</span>
              </div>
              <div className="flex items-center gap-2">
                <svg width="24" height="24" className="overflow-visible shrink-0">
                  <circle cx="12" cy="7" r="8" fill="none" stroke="black" strokeWidth="1.5" />
                  <circle cx="12" cy="17" r="8" fill="none" stroke="black" strokeWidth="1.5" />
                </svg>
                <span>Transformador</span>
              </div>
              <div className="flex items-center gap-2">
                <svg width="24" height="24" className="overflow-visible shrink-0">
                  <circle cx="12" cy="12" r="10" fill="none" stroke="black" strokeWidth="1.5" />
                  <text x="12" y="15" textAnchor="middle" fontSize="10" fontWeight="bold">G</text>
                </svg>
                <span>Generador</span>
              </div>
              <div className="flex items-center gap-2">
                <svg width="24" height="24" className="overflow-visible shrink-0">
                  <rect x="2" y="5" width="20" height="14" fill="none" stroke="black" strokeWidth="1.5" />
                  <text x="12" y="15" textAnchor="middle" fontSize="7" fontWeight="bold">ATS</text>
                </svg>
                <span>Transfer (ATS)</span>
              </div>
              <div className="flex items-center gap-2">
                <svg width="24" height="24" className="overflow-visible shrink-0">
                  <circle cx="12" cy="12" r="9" fill="none" stroke="black" strokeWidth="1.5" />
                  <line x1="9" y1="8" x2="9" y2="16" stroke="black" strokeWidth="1.5" />
                  <line x1="15" y1="8" x2="15" y2="16" stroke="black" strokeWidth="1.5" />
                </svg>
                <span>Banco Condens.</span>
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
