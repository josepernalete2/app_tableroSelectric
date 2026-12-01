import { getElementCode, cleanElementName } from '../store/useStore';

function parseDtSafe(dt) {
  if (!dt) return {};
  if (typeof dt === 'string') {
    try {
      const parsed = JSON.parse(dt);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }
  return typeof dt === 'object' ? dt : {};
}

export function formatPolosLista(polos = []) {
  const nums = Array.from(
    new Set(
      (Array.isArray(polos) ? polos : [])
        .map((n) => parseInt(n, 10))
        .filter((n) => Number.isInteger(n) && n > 0)
    )
  ).sort((a, b) => a - b);

  if (nums.length === 0) return '';
  if (nums.length === 1) return String(nums[0]);
  if (nums.length === 2) return `${nums[0]} y ${nums[1]}`;
  return `${nums.slice(0, -1).join(', ')} y ${nums[nums.length - 1]}`;
}

export function parsePolosInput(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return Array.from(
      new Set(raw.map((n) => parseInt(n, 10)).filter((n) => Number.isInteger(n) && n > 0))
    ).sort((a, b) => a - b);
  }
  const str = String(raw);
  const matches = str.match(/\d+/g);
  if (!matches) return [];
  return Array.from(
    new Set(matches.map((m) => parseInt(m, 10)).filter((n) => Number.isInteger(n) && n > 0 && n <= 120))
  ).sort((a, b) => a - b);
}

function samePolos(a = [], b = []) {
  if (a.length !== b.length || a.length === 0) return false;
  return a.every((val, idx) => val === b[idx]);
}

function getAllProjectElements(proyecto) {
  if (!proyecto || typeof proyecto !== 'object') return [];
  const map = new Map();
  const pushList = (arr, fallbackTipo) => {
    if (!Array.isArray(arr)) return;
    arr.forEach((item) => {
      if (!item || !item.id || item.deletedAt) return;
      const key = String(item.id);
      if (!map.has(key)) {
        map.set(key, {
          ...item,
          tipoElemento: item.tipoElemento || item.tipoPlantilla || fallbackTipo || 'ELEMENTO'
        });
      }
    });
  };

  pushList(proyecto.elementosUnifilares, 'TABLERO');
  pushList(proyecto.tableros, 'TABLERO');
  pushList(proyecto.inspeccionesSubestacion || proyecto.subestaciones, 'SUBESTACION');
  pushList(proyecto.ccms, 'CCM');
  pushList(proyecto.puntosMedicion, 'PUNTO_MEDICION');
  pushList(proyecto.alimentadores, 'ALIMENTADOR');

  return Array.from(map.values());
}

function getShortCode(el) {
  if (!el) return 'EQ';
  const code = getElementCode(el, el.tipoElemento);
  return String(code || el.id || 'EQ').toUpperCase();
}

function getLabel(el) {
  if (!el) return 'Elemento';
  const code = getShortCode(el);
  const clean = cleanElementName(el.nombre || el.titulo || code, el.id, code);
  return clean || code;
}

function getCircuitPoles(c) {
  if (!c || typeof c !== 'object') return [];
  if (Array.isArray(c.poles) && c.poles.length > 0) {
    return parsePolosInput(c.poles);
  }
  const start = parseInt(c.posicionPolo, 10);
  const count = parseInt(c.numPolos, 10) || 1;
  if (Number.isInteger(start) && start > 0) {
    return Array.from({ length: count }, (_, idx) => start + idx * 2);
  }
  return [];
}

function extractCircuitTargets(c) {
  if (!c || typeof c !== 'object') return [];
  const ids = new Set();
  const rawDest = c.elementoDestinoId || c.vinculadoId || '';
  if (rawDest) {
    String(rawDest)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .forEach((id) => ids.add(id));
  }
  const lista = Array.isArray(c.elementosConectados)
    ? c.elementosConectados
    : (Array.isArray(c.destinos) ? c.destinos : []);
  lista.forEach((item) => {
    if (item && !item.esArtefacto && item.id) {
      ids.add(String(item.id).trim());
    }
  });
  return Array.from(ids);
}

function extractChildParents(el) {
  const dt = parseDtSafe(el.datosTecnicos || el.parametrosElectricos || el.estadoEntorno);
  const ids = new Set();
  const pushId = (val) => {
    if (!val || typeof val !== 'string') return;
    const clean = val.trim();
    if (clean && clean !== String(el.id)) ids.add(clean);
  };

  pushId(el.alimentadoPorId);
  pushId(dt.alimentadoPorId);
  pushId(dt.alimentadorId);
  if (Array.isArray(dt.alimentadoPorIds)) {
    dt.alimentadoPorIds.forEach(pushId);
  }
  if (Array.isArray(dt.alimentadoresIds)) {
    dt.alimentadoresIds.forEach(pushId);
  }
  pushId(dt.fuenteNormalId);
  pushId(dt.fuenteEmergenciaId);

  return Array.from(ids);
}

function extractChildPolesForParent(childEl, parentEl) {
  const dt = parseDtSafe(childEl.datosTecnicos || childEl.parametrosElectricos || childEl.estadoEntorno);
  const parentId = String(parentEl.id);
  const parentCode = getShortCode(parentEl);

  // 1. Campos explícitos de arreglo/objeto
  const explicitOrigenPolos = childEl.origenPolos ?? dt.origenPolos ?? dt.alimentadoPorPolos ?? childEl.alimentadoPorPolos;
  if (explicitOrigenPolos) {
    if (Array.isArray(explicitOrigenPolos) || typeof explicitOrigenPolos === 'string') {
      const parsed = parsePolosInput(explicitOrigenPolos);
      if (parsed.length > 0) return parsed;
    } else if (typeof explicitOrigenPolos === 'object' && explicitOrigenPolos[parentId]) {
      const parsed = parsePolosInput(explicitOrigenPolos[parentId]);
      if (parsed.length > 0) return parsed;
    }
  }

  // 2. Campo estructurado alimentadoPorDetalle
  const detalle = childEl.alimentadoPorDetalle ?? dt.alimentadoPorDetalle;
  if (detalle) {
    if (Array.isArray(detalle)) {
      const match = detalle.find((d) => d && String(d.origenId || d.id) === parentId);
      if (match?.polos) {
        const parsed = parsePolosInput(match.polos);
        if (parsed.length > 0) return parsed;
      }
    } else if (typeof detalle === 'object') {
      if (!detalle.origenId || String(detalle.origenId) === parentId) {
        const parsed = parsePolosInput(detalle.polos || detalle.origenPolos);
        if (parsed.length > 0) return parsed;
      }
    } else if (typeof detalle === 'string') {
      const poloMatch = detalle.match(/polos?\s*[:#]?\s*([0-9,\sy-]+)/i);
      if (poloMatch) {
        const parsed = parsePolosInput(poloMatch[1]);
        if (parsed.length > 0) return parsed;
      }
    }
  }

  // 3. Texto en alimentadoPor (ej: "TAB-1 • Polos 3 y 4")
  const textRaw = String(childEl.alimentadoPor || dt.alimentadoPor || '');
  if (textRaw && (textRaw.toUpperCase().includes(parentCode) || textRaw.toUpperCase().includes(getLabel(parentEl).toUpperCase()))) {
    const poloMatch = textRaw.match(/polos?\s*[:#]?\s*([0-9,\sy-]+)/i);
    if (poloMatch) {
      const parsed = parsePolosInput(poloMatch[1]);
      if (parsed.length > 0) return parsed;
    }
  }

  return [];
}

/**
 * Motor puro de auditoría topológica de incongruencias eléctricas en un proyecto.
 */
export function detectarIncongruenciasProyecto(proyecto) {
  if (!proyecto) return [];

  const elements = getAllProjectElements(proyecto);
  if (elements.length === 0) return [];

  const byId = new Map(elements.map((e) => [String(e.id), e]));
  const alerts = [];
  const seenKeys = new Set();

  const pushAlert = (alerta) => {
    if (!alerta || !alerta.id || seenKeys.has(alerta.id)) return;
    seenKeys.add(alerta.id);
    alerts.push(alerta);
  };

  // Índice de circuitos salientes por tablero: parentId -> [{ circuit, poles, targetIds }]
  const tableroCircuitsIndex = new Map();

  // 1. Auditar circuitos de cada Tablero (Polos solapados + índice de salidas)
  elements.forEach((el) => {
    const dt = parseDtSafe(el.datosTecnicos);
    const circuits = Array.isArray(el.circuits) ? el.circuits : (Array.isArray(dt.circuits) ? dt.circuits : []);
    if (circuits.length === 0) return;

    const poleOwners = new Map();
    const indexedList = [];

    circuits.forEach((c) => {
      if (!c) return;
      const rawEq = String(c.equipo || '').trim().toUpperCase();
      const hasTargets = extractCircuitTargets(c).length > 0;
      const hasData = hasTargets || (rawEq && rawEq !== 'RESERVA' && rawEq !== 'DISPONIBLE') || (c.breaker && (c.breaker.amp || c.breaker.marca));
      const poles = getCircuitPoles(c);

      if (hasData && poles.length > 0) {
        poles.forEach((p) => {
          if (!poleOwners.has(p)) poleOwners.set(p, []);
          poleOwners.get(p).push(c);
        });
      }

      const targets = extractCircuitTargets(c);
      if (targets.length > 0) {
        indexedList.push({ circuit: c, poles, targets });
      }
    });

    tableroCircuitsIndex.set(String(el.id), indexedList);

    // 4. POLOS_SOLAPADOS (CRÍTICA)
    poleOwners.forEach((owners, poleNum) => {
      if (owners.length > 1) {
        const codeA = getShortCode(el);
        const names = owners.map((o) => o.equipo || o.id).join(' vs ');
        pushAlert({
          id: `SOLAPADO_${el.id}_${poleNum}`,
          severidad: 'CRITICA',
          tipo: 'POLOS_SOLAPADOS',
          titulo: `Polo ${poleNum} duplicado en ${codeA}`,
          descripcion: `El Polo ${poleNum} en ${codeA} (${getLabel(el)}) está reclamado por ${owners.length} circuitos distintos: ${names}.`,
          elementoA: { id: el.id, codigo: codeA, nombre: getLabel(el), tipo: el.tipoElemento },
          elementoB: null,
          sugerencia: `Abre ${codeA} y reasigna o separa uno de los circuitos en conflicto.`,
          polos: [poleNum]
        });
      }
    });
  });

  // 2 y 3. Auditar vínculos Tablero -> Hijo (Polos no coinciden, Origen contradictorio, Vínculo unidireccional)
  elements.forEach((parentEl) => {
    const salidas = tableroCircuitsIndex.get(String(parentEl.id)) || [];
    const codeA = getShortCode(parentEl);

    salidas.forEach(({ circuit, poles: polosA, targets }) => {
      targets.forEach((childId) => {
        const childEl = byId.get(String(childId));
        if (!childEl) return;

        const codeB = getShortCode(childEl);
        const childParents = extractChildParents(childEl);
        const hasParentA = childParents.includes(String(parentEl.id));

        if (!hasParentA) {
          if (childParents.length > 0) {
            // 2. ORIGEN_CONTRADICTORIO (CRÍTICA)
            const otherLabels = childParents
              .map((pid) => byId.get(pid))
              .filter(Boolean)
              .map((p) => `${getShortCode(p)} (${getLabel(p)})`);
            pushAlert({
              id: `CONTRADICCION_${parentEl.id}_${childEl.id}`,
              severidad: 'CRITICA',
              tipo: 'ORIGEN_CONTRADICTORIO',
              titulo: `Origen contradictorio hacia ${codeB}`,
              descripcion: `${codeA} indica en sus circuitos (Polos ${formatPolosLista(polosA) || 'S/N'}) que alimenta a ${codeB}, pero ${codeB} indica estar alimentado por ${otherLabels.join(', ') || 'otro equipo'} (sin incluir a ${codeA}).`,
              elementoA: { id: parentEl.id, codigo: codeA, nombre: getLabel(parentEl), tipo: parentEl.tipoElemento },
              elementoB: { id: childEl.id, codigo: codeB, nombre: getLabel(childEl), tipo: childEl.tipoElemento },
              sugerencia: `Verifica en campo qué equipo alimenta realmente a ${codeB} y corrige el vínculo en ${codeA} o ${codeB}.`,
              syncData: { parentId: parentEl.id, childId: childEl.id, circuitId: circuit.id, polosPadre: polosA }
            });
          } else {
            // 3a. VINCULO_UNIDIRECCIONAL (ADVERTENCIA)
            pushAlert({
              id: `UNIDIR_A_${parentEl.id}_${childEl.id}`,
              severidad: 'ADVERTENCIA',
              tipo: 'VINCULO_UNIDIRECCIONAL',
              titulo: `Vínculo unidireccional ${codeA} → ${codeB}`,
              descripcion: `${codeA} (Polos ${formatPolosLista(polosA) || 'S/N'}) apunta hacia ${codeB}, pero ${codeB} no tiene registrado a ${codeA} en su campo "Alimentado por".`,
              elementoA: { id: parentEl.id, codigo: codeA, nombre: getLabel(parentEl), tipo: parentEl.tipoElemento },
              elementoB: { id: childEl.id, codigo: codeB, nombre: getLabel(childEl), tipo: childEl.tipoElemento },
              sugerencia: `Sincroniza desde ${codeA} para completar automáticamente el campo "Alimentado por" de ${codeB}.`,
              syncData: { parentId: parentEl.id, childId: childEl.id, circuitId: circuit.id, polosPadre: polosA }
            });
          }
          return;
        }

        // Ambos se referencian mutuamente -> Verificar coincidencia de polos (Caso 1: POLOS_NO_COINCIDEN)
        const polosB = extractChildPolesForParent(childEl, parentEl);
        if (polosA.length > 0 && polosB.length > 0 && !samePolos(polosA, polosB)) {
          pushAlert({
            id: `POLOS_${parentEl.id}_${childEl.id}`,
            severidad: 'CRITICA',
            tipo: 'POLOS_NO_COINCIDEN',
            titulo: `Incongruencia de polos: ${codeA} vs ${codeB}`,
            descripcion: `Incongruencia de polos: ${codeA} indica Polos ${formatPolosLista(polosA)} hacia ${codeB}, pero ${codeB} indica Polos ${formatPolosLista(polosB)} desde ${codeA}`,
            elementoA: { id: parentEl.id, codigo: codeA, nombre: getLabel(parentEl), tipo: parentEl.tipoElemento },
            elementoB: { id: childEl.id, codigo: codeB, nombre: getLabel(childEl), tipo: childEl.tipoElemento },
            sugerencia: `Elige cuál lectura es la real en campo: "Sincronizar desde Padre" (${codeA}: Polos ${formatPolosLista(polosA)}) o "Sincronizar desde Hijo" (${codeB}: Polos ${formatPolosLista(polosB)}).`,
            syncData: {
              parentId: parentEl.id,
              childId: childEl.id,
              circuitId: circuit.id,
              polosPadre: polosA,
              polosHijo: polosB
            }
          });
        }
      });
    });
  });

  // 3b. Auditar vínculos inversos: Hijo dice ser alimentado por Tablero A, pero Tablero A no tiene circuito hacia Hijo
  elements.forEach((childEl) => {
    const childParents = extractChildParents(childEl);
    const codeB = getShortCode(childEl);

    childParents.forEach((pid) => {
      const parentEl = byId.get(String(pid));
      if (!parentEl) return;

      const isTablero = String(parentEl.tipoElemento || '').toUpperCase() === 'TABLERO' || tableroCircuitsIndex.has(String(parentEl.id));
      if (!isTablero) return;

      const salidas = tableroCircuitsIndex.get(String(parentEl.id)) || [];
      const pointsToChild = salidas.some((s) => s.targets.includes(String(childEl.id)));
      if (!pointsToChild) {
        const codeA = getShortCode(parentEl);
        const polosB = extractChildPolesForParent(childEl, parentEl);
        const polosTxt = polosB.length > 0 ? ` (Polos ${formatPolosLista(polosB)})` : '';
        pushAlert({
          id: `UNIDIR_B_${childEl.id}_${parentEl.id}`,
          severidad: 'ADVERTENCIA',
          tipo: 'VINCULO_UNIDIRECCIONAL',
          titulo: `Vínculo huérfano en ${codeB}`,
          descripcion: `${codeB} indica ser alimentado por ${codeA}${polosTxt}, pero en ${codeA} ningún circuito referencia a ${codeB}.`,
          elementoA: { id: parentEl.id, codigo: codeA, nombre: getLabel(parentEl), tipo: parentEl.tipoElemento },
          elementoB: { id: childEl.id, codigo: codeB, nombre: getLabel(childEl), tipo: childEl.tipoElemento },
          sugerencia: `Abre ${codeA} para asignar el circuito correspondiente hacia ${codeB}, o corrige el origen en ${codeB}.`,
          syncData: { parentId: parentEl.id, childId: childEl.id, polosHijo: polosB }
        });
      }
    });
  });

  // Ordenar: CRITICA primero, luego ADVERTENCIA
  return alerts.sort((a, b) => {
    if (a.severidad === b.severidad) return 0;
    return a.severidad === 'CRITICA' ? -1 : 1;
  });
}
