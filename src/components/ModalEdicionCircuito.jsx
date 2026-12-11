import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  X, 
  ArrowLeft, 
  Camera, 
  Check, 
  Search, 
  PlusCircle, 
  AlertCircle, 
  Settings, 
  ClipboardList, 
  Cpu, 
  Zap, 
  Activity, 
  ShieldCheck, 
  Layers, 
  Building2, 
  Gauge, 
  Radio,
  RotateCcw,
  Trash2,
  Save
} from 'lucide-react';
import { AMP_OPTIONS, COND_OPTIONS, MARCA_OPTIONS, TIPO_OPTIONS } from '../utils/constants';
import {
  UNIVERSAL_TENSIONES_MT,
  UNIVERSAL_TENSIONES_BT,
  UNIVERSAL_CANALIZACIONES
} from '../utils/universalLists';
import { getCustomOptions, saveCustomOption } from '../utils/customPresets';
import CustomCombobox from './CustomCombobox';
import { validatePoleOccupancy, getRequiredPoles } from '../utils/poleValidation';
import { useConfirm } from '../context/ConfirmContext';
import DualPhotoUploader from './DualPhotoUploader';
import ModalCrearElementoPendiente from './ModalCrearElementoPendiente';
import CensoArtefactosEditor from './CensoArtefactosEditor';
import { calcularCensoCarga } from '../utils/calculoCensoCarga';
import useStore, { getElementCode, getSimpleElementCode, assignSimpleHierarchyCodes, cleanElementName } from '../store/useStore';

const hydrateCensoItemsFromCircuit = (circuitData, defaultArea = 'General') => {
  if (!circuitData) return [];
  const fallbackArea = String(defaultArea || 'General').trim() || 'General';
  const rawSource = Array.isArray(circuitData.censoItems) && circuitData.censoItems.length > 0
    ? circuitData.censoItems
    : (Array.isArray(circuitData.elementosConectados) && circuitData.elementosConectados.length > 0
        ? circuitData.elementosConectados
        : (Array.isArray(circuitData.destinos) ? circuitData.destinos : [])
      ).filter((i) => i && i.esArtefacto);

  if (!Array.isArray(rawSource) || rawSource.length === 0) return [];

  const normalized = rawSource
    .filter((i) => i && String(i.nombre || '').trim() !== '')
    .map((item, idx) => ({
      id: item.id || `ci_init_${Date.now()}_${idx}`,
      esArtefacto: true,
      tipo: 'ARTEFACTO',
      codigo: item.codigo || '',
      catalogoSlug: item.catalogoSlug || '',
      nombre: String(item.nombre || '').trim(),
      categoria: item.categoria || 'General',
      area: String(item.area || '').trim() || fallbackArea,
      cantidad: item.cantidad !== undefined && item.cantidad !== null && item.cantidad !== '' ? Number(item.cantidad) : 1,
      watts: item.watts !== undefined && item.watts !== null && item.watts !== '' ? item.watts : '',
      horasDia: item.horasDia !== undefined && item.horasDia !== null && item.horasDia !== '' ? item.horasDia : 8,
      diasMes: item.diasMes !== undefined && item.diasMes !== null && item.diasMes !== '' ? item.diasMes : 30,
      incluirEnRespaldo: item.incluirEnRespaldo !== false
    }));

  const calc = calcularCensoCarga({ items: normalized, diasMes: 30 });
  return calc.itemsCalculados.map((it, idx) => ({
    ...it,
    watts: normalized[idx]?.watts === '' ? '' : it.watts,
    diasMes: Number(normalized[idx]?.diasMes) > 0 ? Number(normalized[idx].diasMes) : 30
  }));
};

const buildCensoSummaryText = (items = []) => {
  if (!Array.isArray(items) || items.length === 0) return '';
  return items
    .filter((i) => i && String(i.nombre || '').trim())
    .map((i) => {
      const qty = Number(i.cantidad) || 1;
      const nm = String(i.nombre || '').trim();
      return qty > 1 ? `${qty}× ${nm}` : nm;
    })
    .join(' + ');
};

const normalizeText = (str) => {
  if (typeof str !== 'string' || !str) return str || '';
  return str.trim().replace(/\s+/g, ' ').toUpperCase();
};

const MOCK_ELEMENTOS_CREADOS = [
  { id: 'tab-1', nombre: 'TABLERO PRINCIPAL DE BAJA TENSIÓN', tipo: 'TABLERO' },
  { id: 'sub-1', nombre: 'SUBESTACIÓN PRINCIPAL 13.8KV', tipo: 'SUBESTACION' },
  { id: 'trs-1', nombre: 'TRANSFERENCIA (ATS/MTS) SÓTANO', tipo: 'TRANSFER' },
  { id: 'ccm-1', nombre: 'CCM BOMBAS DE AGUA', tipo: 'CCM' }
];

export const isCircuitEmptyReserve = (circuitData) => {
  if (!circuitData) return true;
  const isAutoPole = !circuitData.id || String(circuitData.id).startsWith('auto_');
  const rawEquipo = (circuitData.equipo || circuitData.nombre || '').trim();
  const isReservaPlaceholder = !rawEquipo || rawEquipo === 'RESERVA' || rawEquipo === 'DISPONIBLE';

  const hasBreaker = Boolean(
    circuitData.breaker && (circuitData.breaker.amp || circuitData.breaker.marca || circuitData.breaker.tipo)
  );
  const hasConductor = Boolean(
    circuitData.conductor && 
    circuitData.conductor !== 'N/A' && 
    circuitData.conductor !== 'N/D' && 
    circuitData.conductor !== '-- Sin especificar --' &&
    circuitData.conductor !== 'null' &&
    circuitData.conductor !== 'undefined' &&
    circuitData.conductor.trim() !== ''
  );
  const hasCustomName = !isReservaPlaceholder && rawEquipo !== '';
  const hasFicha = Boolean(
    (circuitData.ficha?.descripcion && String(circuitData.ficha.descripcion).trim()) ||
    (circuitData.observaciones && String(circuitData.observaciones).trim()) ||
    (circuitData.descripcion && String(circuitData.descripcion).trim()) ||
    (circuitData.ficha?.potenciaWatts && String(circuitData.ficha.potenciaWatts).trim() !== '' && String(circuitData.ficha.potenciaWatts) !== '0') ||
    (circuitData.potenciaWatts && String(circuitData.potenciaWatts).trim() !== '' && String(circuitData.potenciaWatts) !== '0') ||
    (circuitData.watts && String(circuitData.watts).trim() !== '' && String(circuitData.watts) !== '0')
  );
  const hasFoto = Boolean(circuitData.fotografia || circuitData.foto);
  const prevDestinoId = circuitData.elementoDestinoId || circuitData.vinculadoId || '';
  const hasDestino = Boolean(
    prevDestinoId || 
    (circuitData.tipoDestino && circuitData.tipoDestino !== 'RESERVA' && circuitData.tipoDestino !== 'DISPONIBLE') ||
    circuitData.tipoElementoDestino ||
    circuitData.tipoElementoProvisional ||
    circuitData.nombreProvisional
  );
  const isMultiPole = Boolean(
    (Array.isArray(circuitData.poles) && circuitData.poles.length > 1) || 
    (circuitData.numPolos && circuitData.numPolos > 1)
  );
  const isCustomActive = Boolean(!isAutoPole && circuitData.estado === 'ACTIVO');

  const hasData = hasBreaker || hasConductor || hasCustomName || hasFicha || hasFoto || hasDestino || isMultiPole || isCustomActive;
  return !hasData;
};

export const getCircuitInitialStep = (circuitData, isTablero, tipoOrigen, modo) => {
  if (!isTablero) {
    if (tipoOrigen === 'TRANSFORMADOR') {
      if (modo === 'ENTRADA' || modo === 'PRIMARIA') return 'PREGUNTA_ORIGEN_MT';
      return 'VINCULAR_EXISTENTE';
    } else if (tipoOrigen === 'GENERADOR') {
      return 'PREGUNTA_DESTINO_GEN';
    } else if (tipoOrigen === 'TRANSFER') {
      if (modo === 'ENTRADA_1' || modo === 'ENTRADA') return 'PREGUNTA_FUENTE_ATS1';
      if (modo === 'ENTRADA_2') return 'PREGUNTA_FUENTE_ATS2';
      return 'PREGUNTA_DESTINO_ATS';
    } else if (tipoOrigen === 'CCM') {
      return 'PREGUNTA_CARGA_CCM';
    } else if (tipoOrigen === 'PUNTO_MEDICION') {
      return 'PREGUNTA_ORIGEN_MEDICION';
    } else if (tipoOrigen === 'PUESTA_TIERRA') {
      return 'PREGUNTA_CONEXION_TIERRA';
    }
    return 'VINCULAR_EXISTENTE';
  }

  // 1. Si está virgen / reserva sin configurar: vista inicial de decisión
  if (isCircuitEmptyReserve(circuitData)) {
    return 'PREGUNTA_ES_ARTEFACTO';
  }

  const prevDestinoId = circuitData?.elementoDestinoId || circuitData?.vinculadoId || '';
  const t = circuitData?.tipoDestino;

  // 2. Elemento pendiente por crear
  if (t === 'SUB_TABLERO_PENDIENTE' || t === 'ELEMENTO_PENDIENTE' || Boolean(circuitData?.tipoElementoProvisional) || Boolean(circuitData?.nombreProvisional)) {
    return 'ALIMENTAR_POR_CREAR';
  }

  // 3. Elemento existente vinculado
  if (t === 'SUB_TABLERO' || t === 'ELEMENTO_VINCULADO' || Boolean(prevDestinoId)) {
    return 'VINCULAR_EXISTENTE';
  }

  // 4. No es artefacto (Carga directa / Rotulado / Manual)
  if (t === 'CARGA_DIRECTA' || t === 'ROTULAR_Y_FOTO' || t === 'MANUAL' || t === 'NO_ARTEFACTO') {
    return 'ROTULAR_Y_FOTO';
  }

  // 5. Artefacto por defecto si ya tiene datos
  return 'FORMULARIO_ARTEFACTO';
};

export const ModalEdicionCircuito = ({
  isOpen,
  onClose,
  circuitData,
  onSave,
  elementosCreados = MOCK_ELEMENTOS_CREADOS,
  tableroCircuits = [],
  maxPolos = 42,
  onAgregarPorCrear,
  tipoOrigen = 'TABLERO',
  modo = 'SALIDA',
  proyectoId = null,
  parentElement = null
}) => {
  const { confirm, alert: customAlert } = useConfirm();
  const { registrarConflictoCircuito, showToast, setPanelConflictosOpen, companies } = useStore();
  const isTablero = !tipoOrigen || tipoOrigen === 'TABLERO';
  const [showCreatePendingModal, setShowCreatePendingModal] = useState(false);
  const [extraCreatedElements, setExtraCreatedElements] = useState([]);

  const resolvedProyectoId = useMemo(() => {
    if (proyectoId) return proyectoId;
    if (parentElement?.proyectoId) return parentElement.proyectoId;
    if (circuitData?.proyectoId) return circuitData.proyectoId;
    const fromList = (elementosCreados || []).find((el) => el?.proyectoId)?.proyectoId;
    if (fromList) return fromList;
    return null;
  }, [proyectoId, parentElement, circuitData, elementosCreados]);

  const normalizedElementos = useMemo(() => {
    const merged = [...(elementosCreados || [])];
    extraCreatedElements.forEach((ex) => {
      if (ex?.id && !merged.some((m) => String(m.id) === String(ex.id))) {
        merged.push(ex);
      }
    });
    return assignSimpleHierarchyCodes(merged);
  }, [elementosCreados, extraCreatedElements]);

  const [step, setStep] = useState(() => getCircuitInitialStep(circuitData, isTablero, tipoOrigen, modo));
  const [categoriaInicial, setCategoriaInicial] = useState(null); // null | 'ARTEFACTO' | 'NO_ARTEFACTO'
  const [alimentaOtro, setAlimentaOtro] = useState(() => {
    const t = circuitData?.tipoDestino;
    return t === 'SUB_TABLERO' || t === 'ELEMENTO_VINCULADO' || t === 'SUB_TABLERO_PENDIENTE' || t === 'ELEMENTO_PENDIENTE' || Boolean(circuitData?.elementoDestinoId || circuitData?.vinculadoId);
  });

  // Campos Tablero / Artefacto
  const [breakerAmp, setBreakerAmp] = useState(() => circuitData?.breaker?.amp || '');
  const [breakerMarca, setBreakerMarca] = useState(() => circuitData?.breaker?.marca || '');
  const [breakerTipo, setBreakerTipo] = useState(() => circuitData?.breaker?.tipo || '');
  const [conductor, setConductor] = useState(() => circuitData?.conductor || '');
  const [nombreArtefacto, setNombreArtefacto] = useState(() => {
    const raw = circuitData?.equipo || circuitData?.nombre || '';
    if (!raw || raw === 'RESERVA' || raw === 'DISPONIBLE') return '';
    return cleanElementName(raw, circuitData?.elementoDestinoId || circuitData?.vinculadoId);
  });
  const [descArtefacto, setDescArtefacto] = useState(() => circuitData?.ficha?.descripcion || circuitData?.observaciones || circuitData?.descripcion || '');
  const [initialDesc, setInitialDesc] = useState(() => circuitData?.ficha?.descripcion || circuitData?.observaciones || circuitData?.descripcion || '');
  const [potenciaWatts, setPotenciaWatts] = useState(() => circuitData?.ficha?.potenciaWatts || circuitData?.potenciaWatts || circuitData?.watts || '');

  // Extracción segura a nivel de componente para evitar ReferenceError bajo cualquier circunstancia
  const safeCircuitDesc = circuitData?.ficha?.descripcion || circuitData?.observaciones || circuitData?.descripcion || '';
  const safeCircuitPotencia = circuitData?.ficha?.potenciaWatts || circuitData?.potenciaWatts || circuitData?.watts || '';
  const safeCircuitFoto = circuitData?.fotografia || circuitData?.foto || null;

  // Parámetros Físicos Tablero
  const [numPolos, setNumPolos] = useState(() => {
    const n = circuitData?.numPolos !== undefined ? circuitData.numPolos : (circuitData?.poles?.length || 1);
    return parseInt(n, 10) || 1;
  });
  const [posicionPolo, setPosicionPolo] = useState(() => {
    const p = circuitData?.posicionPolo !== undefined ? circuitData.posicionPolo : (circuitData?.poles?.[0] || 1);
    return parseInt(p, 10) || 1;
  });
  const [estado, setEstado] = useState(() => {
    if (circuitData?.estado === 'RESERVA') return 'RESERVA';
    if (circuitData?.estado === 'DISPONIBLE') return 'DISPONIBLE';
    if (circuitData?.estado === 'ACTIVO') return 'ACTIVO';
    const raw = circuitData?.equipo || circuitData?.nombre || '';
    const hasBreaker = circuitData?.breaker?.amp || circuitData?.breaker?.marca;
    const hasCond = circuitData?.conductor;
    if (raw === 'RESERVA' && !hasBreaker && !hasCond) return 'RESERVA';
    return 'ACTIVO';
  });

  // Búsqueda y vinculación
  const [searchQuery, setSearchQuery] = useState(() => {
    const prevId = circuitData?.elementoDestinoId || circuitData?.vinculadoId;
    if (prevId && normalizedElementos) {
      const found = normalizedElementos.find(el => String(el.id) === String(prevId));
      if (found) return cleanElementName(found.nombre, found.id, found.simpleCode);
    }
    return '';
  });
  const [selectedLink, setSelectedLink] = useState(() => {
    const prevId = circuitData?.elementoDestinoId || circuitData?.vinculadoId;
    if (prevId && normalizedElementos) {
      return normalizedElementos.find(el => String(el.id) === String(prevId)) || null;
    }
    return null;
  });
  const [selectedLinks, setSelectedLinks] = useState([]);
  const [selectedElementoDestinoId, setSelectedElementoDestinoId] = useState(() => circuitData?.elementoDestinoId || circuitData?.vinculadoId || '');
  const [selectedTipoElementoDestino, setSelectedTipoElementoDestino] = useState(() => circuitData?.tipoElementoDestino || circuitData?.tipoDestino || '');
  const [selectorValue, setSelectorValue] = useState(() => circuitData?.elementoDestinoId || circuitData?.vinculadoId || '');

  // Lista múltiple de elementos y/o artefactos conectados al circuito (compatible hacia atrás)
  const [elementosConectados, setElementosConectados] = useState(() => {
    const existingList = Array.isArray(circuitData?.elementosConectados)
      ? circuitData.elementosConectados
      : (Array.isArray(circuitData?.destinos) ? circuitData.destinos : null);
    if (existingList && existingList.length > 0) {
      return existingList;
    }

    const items = [];
    const rawDestId = circuitData?.elementoDestinoId || circuitData?.vinculadoId || '';
    if (rawDestId) {
      String(rawDestId)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .forEach((id) => {
          const found = normalizedElementos.find(
            (el) => String(el.id) === String(id) || String(el.simpleCode || '').toLowerCase() === String(id).toLowerCase()
          );
          if (found) {
            items.push({
              id: found.id,
              nombre: cleanElementName(found.nombre, found.id, found.simpleCode),
              codigo: found.simpleCode || '',
              tipo: found.tipo || found.tipoElemento || 'TABLERO',
              esArtefacto: false
            });
          } else {
            const tipoGuess = circuitData?.tipoElementoDestino || circuitData?.tipoDestino || 'TABLERO';
            items.push({
              id,
              nombre: cleanElementName(circuitData?.equipo || id, id),
              codigo: getSimpleElementCode(id, tipoGuess),
              tipo: tipoGuess,
              esArtefacto: false
            });
          }
        });
    } else {
      const rawEq = (circuitData?.equipo || circuitData?.nombre || '').trim();
      if (rawEq && rawEq !== 'RESERVA' && rawEq !== 'DISPONIBLE') {
        items.push({
          id: `art_init_${Date.now()}`,
          nombre: rawEq,
          codigo: '',
          tipo: 'ARTEFACTO',
          esArtefacto: true,
          detalle: circuitData?.ficha?.descripcion || ''
        });
      }
    }
    return items;
  });
  const defaultCensoArea = String(parentElement?.ubicacion || 'General').trim() || 'General';
  const [censoItems, setCensoItems] = useState(() => hydrateCensoItemsFromCircuit(circuitData, defaultCensoArea));
  const [nuevoArtefactoInput, setNuevoArtefactoInput] = useState('');
  const [equipoAAgregarId, setEquipoAAgregarId] = useState('');
  const [isCreatingNewProvisional, setIsCreatingNewProvisional] = useState(() => {
    const t = circuitData?.tipoDestino;
    return t === 'SUB_TABLERO_PENDIENTE' || t === 'ELEMENTO_PENDIENTE';
  });
  const [provisionalCustomName, setProvisionalCustomName] = useState(() => circuitData?.nombreProvisional || '');
  const [provisionalTipo, setProvisionalTipo] = useState(() => circuitData?.tipoElementoProvisional || 'TABLERO');

  const isMultiSelect = tipoOrigen === 'TRANSFORMADOR' && (modo === 'SECUNDARIA' || modo === 'SALIDA');

  // Rótulo y foto
  const [rotulo, setRotulo] = useState(() => {
    const raw = circuitData?.equipo || circuitData?.nombre || '';
    return (raw === 'RESERVA' || raw === 'DISPONIBLE') ? '' : raw;
  });
  const [fotoUrl, setFotoUrl] = useState(() => circuitData?.fotografia || circuitData?.foto || null);

  // Agrupación universal de elementos creados
  const groupedElements = useMemo(() => {
    const groups = {
      TABLERO: [],
      TRANSFER: [],
      CCM: [],
      GENERADOR: [],
      SUBESTACION: [],
      TRANSFORMADOR: [],
      PUNTO_MEDICION: [],
      OTROS: []
    };
    normalizedElementos.forEach(el => {
      const type = (el.tipo || el.tipoElemento || '').toUpperCase();
      if (type.includes('TRANSFER') || type.includes('ATS') || type.includes('MTS')) {
        groups.TRANSFER.push(el);
      } else if (type.includes('GENERADOR') || type.includes('GEN') || type.includes('PLANTA')) {
        groups.GENERADOR.push(el);
      } else if (type.includes('CCM') || type.includes('MOTOR')) {
        groups.CCM.push(el);
      } else if (type.includes('SUBESTACION') || type.includes('SE')) {
        groups.SUBESTACION.push(el);
      } else if (type.includes('TRANSFO') || type.includes('TRAFO')) {
        groups.TRANSFORMADOR.push(el);
      } else if (type.includes('MEDICION') || type.includes('MEDIDA') || type.includes('PUNTO')) {
        groups.PUNTO_MEDICION.push(el);
      } else if (type.includes('TABLERO') || type === 'SUB_TABLERO' || type === 'PANEL') {
        groups.TABLERO.push(el);
      } else {
        groups.OTROS.push(el);
      }
    });
    return groups;
  }, [normalizedElementos]);

  // Manejar cambio en el selector universal con autocompletado editable
  const handleUniversalElementChange = (e) => {
    const val = e.target.value;
    setSelectorValue(val);

    if (!val || val === 'DIRECTO' || val === 'NINGUNO') {
      setSelectedElementoDestinoId('');
      setSelectedTipoElementoDestino('');
      setSelectedLink(null);
      setIsCreatingNewProvisional(false);
      setProvisionalCustomName('');
      return;
    }

    if (val.startsWith('NEW_')) {
      setIsCreatingNewProvisional(true);
      setSelectedLink(null);
      setSelectedElementoDestinoId('');

      const requiredList = validation?.requiredPoles || getPolesArray(posicionPolo, numPolos);
      const polesStr = requiredList.join(', ');
      let mappedType = 'TABLERO';
      let typeLabel = 'Sub-Tablero';

      if (val === 'NEW_TRANSFER') {
        mappedType = 'TRANSFER';
        typeLabel = 'Transferencia (ATS/MTS)';
      } else if (val === 'NEW_CCM') {
        mappedType = 'CCM';
        typeLabel = 'Centro de Control de Motores (CCM)';
      } else if (val === 'NEW_GENERADOR') {
        mappedType = 'GENERADOR';
        typeLabel = 'Generador / Planta de Emergencia';
      } else if (val === 'NEW_TRANSFORMADOR') {
        mappedType = 'TRANSFORMADOR';
        typeLabel = 'Transformador de Potencia';
      } else if (val === 'NEW_SUBESTACION') {
        mappedType = 'SUBESTACION';
        typeLabel = 'Subestación Eléctrica';
      } else if (val === 'NEW_PUNTO_MEDICION') {
        mappedType = 'PUNTO_MEDICION';
        typeLabel = 'Punto de Medición / Analizador';
      } else if (val === 'NEW_CARGA') {
        mappedType = 'CARGA_DIRECTA';
        typeLabel = 'Carga Directa';
      }

      setProvisionalTipo(mappedType);
      setSelectedTipoElementoDestino(mappedType);

      const defaultProvisionalName = `Nuevo ${typeLabel} (Polo ${polesStr})`;
      setProvisionalCustomName(defaultProvisionalName);

      const autoDesc = `Reserva para ${typeLabel}: ${defaultProvisionalName}`;
      setNombreArtefacto(autoDesc);
      setRotulo(autoDesc);
      if (!descArtefacto) {
        setDescArtefacto(`Reserva proyectada para alimentar ${typeLabel} desde Polo(s) [${polesStr}]`);
      }
      return;
    }

    // Elemento existente ya registrado
    setIsCreatingNewProvisional(false);
    setProvisionalCustomName('');
    const found = normalizedElementos.find(el => String(el.id) === String(val));
    if (found) {
      setSelectedElementoDestinoId(found.id);
      const t = found.tipo || found.tipoElemento || 'TABLERO';
      setSelectedTipoElementoDestino(t);
      setSelectedLink(found);

      const tipoLabel = t === 'CCM' ? 'CCM' :
                        t === 'TRANSFER' ? 'Transferencia (ATS/MTS)' :
                        t === 'GENERADOR' ? 'Generador' :
                        t === 'SUBESTACION' ? 'Subestación' :
                        t === 'TRANSFORMADOR' ? 'Transformador' :
                        t === 'PUNTO_MEDICION' ? 'Equipo de Medida' :
                        t === 'TABLERO' ? 'Tablero' : (t || 'Elemento');
      const autoDesc = `Alimentación a ${tipoLabel}: ${cleanElementName(found.nombre, found.id, found.simpleCode)}`;
      setNombreArtefacto(autoDesc);
      setRotulo(autoDesc);
      if (!descArtefacto) {
        setDescArtefacto(`Alimentación directa hacia ${cleanElementName(found.nombre, found.id, found.simpleCode)} (${found.simpleCode})`);
      }
    }
  };

  // Campos Equipos de Potencia / Trafo / Gen / ATS / CCM / Punto Medicion / Puesta Tierra
  const [nivelMT, setNivelMT] = useState('');
  const [fusibleMT, setFusibleMT] = useState('');
  const [pararrayos, setPararrayos] = useState('');
  const [canalizacion, setCanalizacion] = useState('');
  const [esquemaArranque, setEsquemaArranque] = useState('');
  const [hpKw, setHpKw] = useState('');
  const [corrienteNominal, setCorrienteNominal] = useState('');
  const [proteccion, setProteccion] = useState('');
  const [redComms, setRedComms] = useState('');
  const [tipoConmutador, setTipoConmutador] = useState('');
  const [relacionTc, setRelacionTc] = useState('');
  const [relacionTp, setRelacionTp] = useState('');
  const [resistenciaOhms, setResistenciaOhms] = useState('');
  const [senalArranque, setSenalArranque] = useState('');
  const [potenciaKvaKw, setPotenciaKvaKw] = useState('');
  const [tensionSecundaria, setTensionSecundaria] = useState('');
  const [interruptorAguasAbajo, setInterruptorAguasAbajo] = useState('');

  // Eliminación / Reversión explícita a Reserva
  const handleEliminarCircuito = async () => {
    if (!circuitData) return;
    const targetPoles = (Array.isArray(circuitData?.poles) && circuitData.poles.length > 0)
      ? circuitData.poles
      : (circuitData?.posicionPolo ? [circuitData.posicionPolo] : (validation?.requiredPoles || [posicionPolo || 1]));
    const polesStr = targetPoles.join(', ');
    const circuitName = circuitData.equipo && circuitData.equipo !== 'RESERVA' ? `"${circuitData.equipo}"` : `en polo(s) [${polesStr}]`;

    const isConfirmed = await confirm({
      title: 'Eliminar Circuito / Carga',
      message: `¿Estás seguro de que deseas eliminar el circuito ${circuitName} (Polos: [${polesStr}]) y restablecerlo como RESERVA disponible?`,
      confirmText: 'Sí, Eliminar Circuito',
      cancelText: 'Cancelar',
      type: 'danger'
    });

    if (isConfirmed) {
      setAlimentaOtro(false);
      setIsCreatingNewProvisional(false);
      setProvisionalCustomName('');
      setCensoItems([]);
      onSave(circuitData.id, null, targetPoles);
      showToast(`Circuito en polo(s) [${polesStr}] eliminado y restablecido a reserva`, 'info');
      onClose();
    }
  };

  const handleRevertirAReserva = handleEliminarCircuito;

  const hydratedSessionKeyRef = useRef(null);

  // Cargar datos UNA SOLA VEZ al abrir el modal para este circuito/polo (inmune a polling de 25s o cambios en elementos)
  useEffect(() => {
    if (!isOpen || !circuitData) {
      hydratedSessionKeyRef.current = null;
      return;
    }

    const poleKey = Array.isArray(circuitData.poles) && circuitData.poles.length > 0
      ? circuitData.poles.join('_')
      : (circuitData.posicionPolo || '1');
    const sessionKey = `${isOpen}-${circuitData.tableroId || parentElement?.id || 'tab'}-${circuitData.id || poleKey}-${poleKey}`;

    if (hydratedSessionKeyRef.current === sessionKey) {
      return;
    }
    hydratedSessionKeyRef.current = sessionKey;

    if (circuitData && isOpen) {
      setCategoriaInicial(null);
      const isAutoPole = !circuitData.id || String(circuitData.id).startsWith('auto_');
      const rawEquipo = circuitData.equipo || circuitData.nombre || '';
      const isReservaPlaceholder = !rawEquipo || rawEquipo === 'RESERVA' || rawEquipo === 'DISPONIBLE';

      // 1. Breaker & Conductor: Precargar siempre datos existentes
      const initialAmp = circuitData.breaker?.amp || '';
      const initialMarca = circuitData.breaker?.marca || '';
      const initialTipo = circuitData.breaker?.tipo || '';
      const initialConductor = circuitData.conductor || '';

      setBreakerAmp(initialAmp);
      setBreakerMarca(initialMarca);
      setBreakerTipo(initialTipo);
      setConductor(initialConductor);

      // 2. Nombre del Artefacto y Rótulo: Precargar siempre nombre guardado
      const cleanName = isReservaPlaceholder ? '' : cleanElementName(rawEquipo, circuitData.elementoDestinoId || circuitData.vinculadoId);
      setNombreArtefacto(cleanName);
      setRotulo(isReservaPlaceholder ? '' : rawEquipo);

      // 3. Ficha Técnica / Observaciones / Potencia: Precargar siempre
      const currentDesc = circuitData.ficha?.descripcion || circuitData.observaciones || circuitData.descripcion || safeCircuitDesc || '';
      const initialDesc = currentDesc;
      const initialPotencia = circuitData.ficha?.potenciaWatts || circuitData.potenciaWatts || circuitData.watts || safeCircuitPotencia || '';
      setInitialDesc(initialDesc);
      setDescArtefacto(initialDesc);
      const hydratedCenso = hydrateCensoItemsFromCircuit(circuitData, parentElement?.ubicacion || 'General');
      setCensoItems(hydratedCenso);
      const hydratedCensoWatts = hydratedCenso.reduce((acc, it) => acc + ((Number(it.cantidad) || 0) * (Number(it.watts) || 0)), 0);
      setPotenciaWatts(hydratedCensoWatts > 0 ? String(Math.round(hydratedCensoWatts * 100) / 100) : initialPotencia);

      // 4. Fotografía de evidencia
      const initialFoto = circuitData.fotografia || circuitData.foto || null;
      setFotoUrl(initialFoto);

      setSelectedLinks([]);
      setProvisionalCustomName(circuitData.nombreProvisional || '');
      setProvisionalTipo(circuitData.tipoElementoProvisional || 'TABLERO');

      // 5. Destino vinculado previamente
      const prevDestinoId = circuitData.elementoDestinoId || circuitData.vinculadoId || '';
      const prevTipoDestino = circuitData.tipoElementoDestino || circuitData.tipoDestino || '';
      setSelectedElementoDestinoId(prevDestinoId);
      setSelectedTipoElementoDestino(prevTipoDestino);

      if (prevDestinoId) {
        setSelectorValue(prevDestinoId);
        const found = normalizedElementos.find(el => String(el.id) === String(prevDestinoId) || el.nombre === circuitData.equipo);
        if (found) {
          setSelectedLink(found);
          setSearchQuery(cleanElementName(found.nombre, found.id, found.simpleCode));
        } else {
          setSelectedLink(null);
          setSearchQuery(circuitData.equipo || '');
        }
      } else {
        setSelectorValue('');
        setSelectedLink(null);
        setSearchQuery('');
      }

      // 6. Parámetros físicos de polos para tableros
      const initPolo = circuitData.posicionPolo !== undefined ? circuitData.posicionPolo : (circuitData.poles && circuitData.poles.length > 0 ? circuitData.poles[0] : 1);
      const initNum = circuitData.numPolos !== undefined ? circuitData.numPolos : (circuitData.poles && circuitData.poles.length > 0 ? circuitData.poles.length : 1);
      setPosicionPolo(parseInt(initPolo, 10) || 1);
      setNumPolos(parseInt(initNum, 10) || 1);

      // 7. Estado: ACTIVO por defecto para nuevos o circuitos con datos/carga.
      // Solo RESERVA si el usuario lo guardó expresamente o el equipo es RESERVA sin breaker ni conductor.
      let initialEstado = 'ACTIVO';
      if (circuitData.estado === 'RESERVA') {
        initialEstado = 'RESERVA';
      } else if (circuitData.estado === 'DISPONIBLE') {
        initialEstado = 'DISPONIBLE';
      } else if (circuitData.estado === 'ACTIVO') {
        initialEstado = 'ACTIVO';
      } else if (rawEquipo === 'RESERVA' && !initialAmp && !initialConductor && !initialMarca) {
        initialEstado = 'RESERVA';
      } else {
        initialEstado = 'ACTIVO';
      }
      setEstado(initialEstado);

      // Cargar otros campos técnicos si existen
      const dt = circuitData.detallesTecnicos || {};
      if (dt.nivelMT) setNivelMT(dt.nivelMT);
      if (dt.fusibleMT !== undefined) setFusibleMT(dt.fusibleMT);
      if (dt.pararrayos) setPararrayos(dt.pararrayos);
      if (dt.canalizacion) setCanalizacion(dt.canalizacion);
      if (dt.esquemaArranque) setEsquemaArranque(dt.esquemaArranque);
      if (dt.hpKw) setHpKw(dt.hpKw);
      if (dt.corrienteNominal) setCorrienteNominal(dt.corrienteNominal);
      if (dt.proteccion) setProteccion(dt.proteccion);
      if (dt.redComms) setRedComms(dt.redComms);
      if (dt.tipoConmutador) setTipoConmutador(dt.tipoConmutador);
      if (dt.relacionTc) setRelacionTc(dt.relacionTc);
      if (dt.relacionTp) setRelacionTp(dt.relacionTp);
      if (dt.resistenciaOhms) setResistenciaOhms(dt.resistenciaOhms);
      if (dt.senalArranque) setSenalArranque(dt.senalArranque);
      if (dt.potenciaKvaKw) setPotenciaKvaKw(dt.potenciaKvaKw);
      if (dt.tensionSecundaria) setTensionSecundaria(dt.tensionSecundaria);
      if (dt.interruptorAguasAbajo) setInterruptorAguasAbajo(dt.interruptorAguasAbajo);

      // Selección de paso según tipoOrigen y modo
      if (isTablero) {
        const nextStep = getCircuitInitialStep(circuitData, isTablero, tipoOrigen, modo);
        setStep(nextStep);
        setAlimentaOtro(nextStep === 'VINCULAR_EXISTENTE' || nextStep === 'ALIMENTAR_POR_CREAR');
        setIsCreatingNewProvisional(nextStep === 'ALIMENTAR_POR_CREAR');
        if (nextStep === 'ALIMENTAR_POR_CREAR') {
          setProvisionalCustomName(circuitData.nombreProvisional || circuitData.equipo || '');
          setProvisionalTipo(circuitData.tipoElementoProvisional || 'TABLERO');
        }
      } else {
        if (tipoOrigen === 'TRANSFORMADOR') {
          if (modo === 'ENTRADA' || modo === 'PRIMARIA') setStep('PREGUNTA_ORIGEN_MT');
          else setStep('VINCULAR_EXISTENTE');
        } else if (tipoOrigen === 'GENERADOR') {
          setStep('PREGUNTA_DESTINO_GEN');
        } else if (tipoOrigen === 'TRANSFER') {
          if (modo === 'ENTRADA_1' || modo === 'ENTRADA') setStep('PREGUNTA_FUENTE_ATS1');
          else if (modo === 'ENTRADA_2') setStep('PREGUNTA_FUENTE_ATS2');
          else setStep('PREGUNTA_DESTINO_ATS');
        } else if (tipoOrigen === 'CCM') {
          setStep('PREGUNTA_CARGA_CCM');
        } else if (tipoOrigen === 'PUNTO_MEDICION') {
          setStep('PREGUNTA_ORIGEN_MEDICION');
        } else if (tipoOrigen === 'PUESTA_TIERRA') {
          setStep('PREGUNTA_CONEXION_TIERRA');
        } else {
          setStep('VINCULAR_EXISTENTE');
        }
      }
    }
  }, [isOpen, circuitData, isTablero, tipoOrigen, modo, parentElement?.id]);

  // Validación de colisión y ocupación de polos en tiempo real
  const validation = useMemo(() => {
    if (!isOpen || !circuitData || !isTablero) {
      return {
        isValid: true,
        requiredPoles: [1, 2, 3],
        exceedsMax: false,
        conflicts: [],
        conflictMessages: []
      };
    }
    return validatePoleOccupancy({
      posicionPolo,
      numPolos,
      maxPolos,
      circuits: tableroCircuits,
      excludeCircuitId: circuitData?.id
    });
  }, [isOpen, circuitData?.id, isTablero, posicionPolo, numPolos, maxPolos, tableroCircuits]);

  if (!isOpen || !circuitData) return null;

  const filteredElements = normalizedElementos.filter((el) => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return true;
    return (
      cleanElementName(el.nombre, el.id, el.simpleCode).toLowerCase().includes(q) ||
      (el.simpleCode || el.codigo || '').toLowerCase().includes(q) ||
      (el.tipo || el.tipoElemento || '').toLowerCase().includes(q)
    );
  });

  const getPolesArray = (startPole, n) => {
    const arr = [];
    for (let i = 0; i < n; i++) {
      arr.push(startPole + i * 2);
    }
    return arr;
  };

  const getHeaderTitle = () => {
    if (isTablero) {
      return modo === 'ENTRADA' ? 'Configurar Fuente de Alimentación' : 'Configurar Salida / Circuito';
    }
    if (tipoOrigen === 'TRANSFORMADOR') {
      return (modo === 'ENTRADA' || modo === 'PRIMARIA')
        ? 'Configurar Alimentación Primaria MT (Lado Primario)'
        : 'Configurar Salida / Distribución BT (Lado Secundario)';
    }
    if (tipoOrigen === 'GENERADOR') {
      return 'Configurar Salida de Generación / Respaldo';
    }
    if (tipoOrigen === 'TRANSFER') {
      if (modo === 'ENTRADA_1' || modo === 'ENTRADA') return 'Configurar Fuente 1 (Red Principal / Normal)';
      if (modo === 'ENTRADA_2') return 'Configurar Fuente 2 (Emergencia / Generador)';
      return 'Configurar Salida / Cargas Respaldo';
    }
    if (tipoOrigen === 'CCM') {
      return 'Configurar Gaveta / Bucket CCM';
    }
    if (tipoOrigen === 'PUNTO_MEDICION') {
      return 'Configurar Entrada de Acometida / Suministro';
    }
    if (tipoOrigen === 'PUESTA_TIERRA') {
      return 'Configurar Conexión a Malla / Puesta a Tierra';
    }
    return `Configurar Conexión - ${tipoOrigen}`;
  };

  const handleAgregarArtefactoRapido = () => {
    const clean = normalizeText(nuevoArtefactoInput);
    if (!clean) return;
    setElementosConectados((prev) => [
      ...prev,
      {
        id: `art_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        nombre: clean,
        codigo: '',
        tipo: 'ARTEFACTO',
        esArtefacto: true,
        detalle: ''
      }
    ]);
    setNuevoArtefactoInput('');
    setEstado('ACTIVO');
  };

  const handleAgregarEquipoRapido = (elId) => {
    if (!elId) return;
    const found = normalizedElementos.find((el) => String(el.id) === String(elId));
    if (!found) return;
    setElementosConectados((prev) => {
      if (prev.some((x) => !x.esArtefacto && String(x.id) === String(found.id))) return prev;
      return [
        ...prev,
        {
          id: found.id,
          nombre: cleanElementName(found.nombre, found.id, found.simpleCode),
          codigo: found.simpleCode || '',
          tipo: found.tipo || found.tipoElemento || 'TABLERO',
          esArtefacto: false
        }
      ];
    });
    setEquipoAAgregarId('');
    setEstado('ACTIVO');
  };

  const handleQuitarElementoConectado = (itemId) => {
    setElementosConectados((prev) => prev.filter((item) => String(item.id) !== String(itemId)));
  };

  // MODO ARTEFACTO: 100% exclusivo para artefactos/cargas de texto libre (sin equipos del sistema ni pendientes)
  const renderArtefactosSection = () => {
    const artefactosList = elementosConectados.filter((item) => item && item.esArtefacto);
    return (
      <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
            <ClipboardList className="w-3.5 h-3.5 shrink-0" />
            Artefactos / Cargas Alimentadas ({artefactosList.length})
          </span>
        </div>

        {artefactosList.length > 0 ? (
          <div className="max-h-48 overflow-y-auto pr-1 flex flex-wrap gap-1.5">
            {artefactosList.map((item) => (
              <div
                key={item.id}
                title={item.nombre}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs max-w-full bg-slate-900 border-slate-700 text-slate-200"
              >
                <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 font-mono text-[9px] font-bold uppercase shrink-0">
                  Carga
                </span>
                <span className="truncate max-w-[200px] font-medium">{item.nombre}</span>
                <button
                  type="button"
                  onClick={() => handleQuitarElementoConectado(item.id)}
                  className="p-0.5 text-slate-400 hover:text-rose-400 rounded hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
                  title="Quitar de este circuito"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-[11px] text-slate-500 italic py-1">
            Aún no hay artefactos agregados. Escribe uno abajo y pulsa "+ Agregar artefacto".
          </div>
        )}

        <div className="flex items-center gap-2">
          <input
            type="text"
            value={nuevoArtefactoInput}
            onChange={(e) => setNuevoArtefactoInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAgregarArtefactoRapido();
              }
            }}
            placeholder="Ej. Aire Acondicionado 5 TR, Tomacorrientes..."
            className="flex-1 min-w-0 px-3 py-2 text-xs border border-slate-700 rounded-lg bg-slate-900 text-white placeholder-slate-500 focus:ring-1 focus:ring-amber-500 focus:border-amber-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={handleAgregarArtefactoRapido}
            disabled={!nuevoArtefactoInput.trim()}
            className="px-3 py-2 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 disabled:opacity-40 disabled:cursor-not-allowed border border-amber-500/40 text-amber-300 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            + Agregar artefacto
          </button>
        </div>
      </div>
    );
  };

  // MODO ELEMENTO: Una sola sección unificada (Lista vinculados + 1 buscador + 1 botón "+ Crear equipo pendiente")
  const renderElementosVinculadosSection = () => {
    const vinculadosList = elementosConectados.filter((item) => item && !item.esArtefacto);
    const linkedIds = new Set(vinculadosList.map((i) => String(i.id)));
    const availableOptions = normalizedElementos
      .filter((el) => !linkedIds.has(String(el.id)))
      .map((el) => ({
        value: el.id,
        label: `${cleanElementName(el.nombre, el.id, el.simpleCode)} (${el.simpleCode})${el.tipo || el.tipoElemento ? ` • ${el.tipo || el.tipoElemento}` : ''}`
      }));

    return (
      <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-bold text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 shrink-0" />
            Elementos Vinculados a este Polo ({vinculadosList.length})
          </span>
          {resolvedProyectoId && (
            <button
              type="button"
              onClick={() => setShowCreatePendingModal(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-[10px] font-bold transition-colors cursor-pointer shrink-0"
            >
              <PlusCircle className="w-3.5 h-3.5 shrink-0" />
              <span>+ Crear equipo pendiente</span>
            </button>
          )}
        </div>

        {/* 1. Lista de elementos vinculados */}
        {vinculadosList.length > 0 ? (
          <div className="max-h-48 overflow-y-auto pr-1 flex flex-wrap gap-1.5">
            {vinculadosList.map((item) => (
              <div
                key={item.id}
                title={item.codigo ? `${item.nombre} (${item.codigo}) • ${item.tipo || ''}` : item.nombre}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs max-w-full bg-amber-500/10 border-amber-500/30 text-amber-200"
              >
                {item.codigo && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-mono text-[10px] font-bold lowercase shrink-0">
                    {item.codigo}
                  </span>
                )}
                <span className="truncate max-w-[180px] font-medium">{item.nombre}</span>
                {item.tipo && (
                  <span className="text-[9px] text-slate-400 font-mono uppercase shrink-0">
                    {item.tipo}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => handleQuitarElementoConectado(item.id)}
                  className="p-0.5 text-slate-400 hover:text-rose-400 rounded hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
                  title="Quitar de este circuito"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-[11px] text-slate-500 italic py-1">
            Aún no hay elementos vinculados. Selecciona uno abajo o crea un equipo pendiente.
          </div>
        )}

        {/* 2. Único buscador / selector de elementos registrados */}
        <div>
          <CustomCombobox
            value={equipoAAgregarId}
            onChange={(val) => handleAgregarEquipoRapido(val)}
            allowCustom={false}
            searchable={true}
            placeholder="Buscar por nombre o ID corto (tab-1, ccm-1) para vincular..."
            options={availableOptions}
            inputClassName="min-h-[38px] text-xs font-sans"
          />
        </div>
      </div>
    );
  };

  const handleSaveEquipment = (equipoName, tipoDestinoVal, extra = {}) => {
    const finalEstado = extra.estado || estado;
    const isReservaOEstadoLibre = finalEstado === 'RESERVA' || finalEstado === 'DISPONIBLE';
    const isArtefactoMode = (extra.tipoDestino || tipoDestinoVal) === 'ARTEFACTO';

    const enrichedCensoItems = (!isReservaOEstadoLibre && isArtefactoMode && Array.isArray(censoItems) && censoItems.length > 0)
      ? calcularCensoCarga({ items: censoItems, diasMes: 30 }).itemsCalculados.map((it) => ({
          id: it.id,
          esArtefacto: true,
          tipo: 'ARTEFACTO',
          codigo: '',
          catalogoSlug: it.catalogoSlug || '',
          nombre: it.nombre,
          categoria: it.categoria || 'General',
          area: it.area || defaultCensoArea,
          cantidad: it.cantidad,
          watts: it.watts,
          horasDia: it.horasDia,
          diasMes: Number(it.diasMes) > 0 ? Number(it.diasMes) : (Number(it.diasMesEfectivos) || 30),
          cargaTotalW: it.cargaTotalW,
          horasMes: it.horasMes,
          kwhDia: it.kwhDia,
          kwhMes: it.kwhMes,
          incluirEnRespaldo: it.incluirEnRespaldo !== false
        }))
      : [];

    let finalElementosConectados = isReservaOEstadoLibre
      ? []
      : isArtefactoMode
        ? (enrichedCensoItems.length > 0 ? enrichedCensoItems : elementosConectados.filter((item) => item && item.esArtefacto))
        : [...elementosConectados];
    let finalTipoDestino = tipoDestinoVal || selectedTipoElementoDestino || 'SUB_TABLERO';
    let finalDestinoId = isArtefactoMode
      ? null
      : (selectedElementoDestinoId || extra.elementoDestinoId || extra.vinculadoId || selectedLink?.id || null);

    if (!isReservaOEstadoLibre && finalElementosConectados.length === 0) {
      if (!isArtefactoMode && finalDestinoId && !isCreatingNewProvisional) {
        const matched = normalizedElementos.find((el) => String(el.id) === String(finalDestinoId));
        if (matched) {
          finalElementosConectados = [{
            id: matched.id,
            nombre: cleanElementName(matched.nombre, matched.id, matched.simpleCode),
            codigo: matched.simpleCode || '',
            tipo: matched.tipo || matched.tipoElemento || 'TABLERO',
            esArtefacto: false
          }];
        }
      } else if (equipoName && equipoName !== 'RESERVA' && equipoName !== 'DISPONIBLE') {
        finalElementosConectados = [{
          id: `art_${Date.now()}`,
          nombre: normalizeText(equipoName),
          codigo: '',
          tipo: 'ARTEFACTO',
          esArtefacto: true,
          detalle: descArtefacto || ''
        }];
      }
    }

    const systemItems = isArtefactoMode ? [] : finalElementosConectados.filter((item) => !item.esArtefacto && item.id);
    if (!isReservaOEstadoLibre && systemItems.length > 0) {
      finalDestinoId = systemItems.map((item) => item.id).join(',');
      if (!selectedTipoElementoDestino && systemItems[0]?.tipo) {
        finalTipoDestino = systemItems[0].tipo === 'TABLERO' ? 'SUB_TABLERO' : 'ELEMENTO_VINCULADO';
      }
    } else if (isArtefactoMode) {
      finalDestinoId = null;
    }

    if (isCreatingNewProvisional) {
      finalTipoDestino = 'SUB_TABLERO_PENDIENTE';
    }

    const summaryFromList = isArtefactoMode && enrichedCensoItems.length > 0
      ? buildCensoSummaryText(enrichedCensoItems)
      : (finalElementosConectados.length > 0
          ? finalElementosConectados.map((item) => (item.codigo ? `${item.nombre} (${item.codigo})` : item.nombre)).join(' + ')
          : '');

    const manualArtefactoOverride = isArtefactoMode && extra.manualEquipoName ? extra.manualEquipoName : '';
    const finalEquipo = normalizeText(manualArtefactoOverride || summaryFromList || equipoName || extra.equipo || provisionalCustomName || rotulo || 'EQUIPO DE POTENCIA');

    const totalWattsFromCenso = enrichedCensoItems.reduce((acc, it) => acc + (Number(it.cargaTotalW) || 0), 0);
    const resolvedPotenciaWatts = isReservaOEstadoLibre
      ? null
      : (totalWattsFromCenso > 0 ? totalWattsFromCenso : (potenciaWatts ? parseFloat(potenciaWatts) : null));

    if (isTablero && !validation.isValid && validation.conflicts && validation.conflicts.length > 0) {
      validation.conflicts.forEach(conf => {
        registrarConflictoCircuito({
          tableroId: circuitData?.tableroId || circuitData?.id || 'TABLERO',
          tableroNombre: circuitData?.tableroNombre || 'Tablero Eléctrico',
          polos: [conf.pole],
          circuitoId: circuitData.id,
          circuitoNombre: finalEquipo,
          equipoExistente: conf.occupiedBy?.descripcion,
          equipoNuevo: finalEquipo,
          descripcion: `Polo ${conf.pole} ocupado por "${conf.occupiedBy?.descripcion || 'Circuito existente'}". Asignado a "${finalEquipo}".`,
          tipo: 'SOLAPAMIENTO_POLOS'
        });
      });
      showToast(
        `Conflicto en Polo(s) [${validation.requiredPoles.join(', ')}]. Incidencia registrada en la cola.`,
        'warning',
        {
          label: 'Ver Conflicto',
          onClick: () => setPanelConflictosOpen(true)
        }
      );
    }

    onSave(circuitData.id, {
      equipo: finalEquipo,
      elementosConectados: finalElementosConectados,
      destinos: finalElementosConectados,
      censoItems: enrichedCensoItems,
      potenciaWatts: resolvedPotenciaWatts,
      tipoDestino: extra.tipoDestino || finalTipoDestino,
      vinculadoId: finalDestinoId,
      elementoDestinoId: finalDestinoId,
      tipoElementoDestino: isCreatingNewProvisional ? provisionalTipo : (selectedTipoElementoDestino || finalTipoDestino),
      tipoElementoProvisional: isCreatingNewProvisional ? provisionalTipo : undefined,
      nombreProvisional: isCreatingNewProvisional ? (provisionalCustomName || finalEquipo) : undefined,
      breaker: {
        amp: normalizeText(breakerAmp || extra.breakerAmp),
        marca: normalizeText(breakerMarca),
        tipo: normalizeText(breakerTipo)
      },
      conductor: normalizeText(conductor || extra.conductor),
      poles: isTablero ? validation.requiredPoles : [1, 2, 3],
      numPolos: isTablero ? numPolos : 3,
      posicionPolo: isTablero ? posicionPolo : 1,
      codigoPolo: circuitData?.codigoPolo || circuitData?.polo_label || extra.codigoPolo || '',
      polo_label: circuitData?.polo_label || circuitData?.codigoPolo || extra.polo_label || '',
      estado: extra.estado || estado,
      ficha: {
        descripcion: descArtefacto,
        potenciaWatts: resolvedPotenciaWatts,
      },
      fotografia: fotoUrl,
      detallesTecnicos: {
        nivelMT,
        fusibleMT,
        pararrayos,
        canalizacion,
        esquemaArranque,
        hpKw,
        corrienteNominal,
        proteccion,
        redComms,
        tipoConmutador,
        relacionTc,
        relacionTp,
        resistenciaOhms,
        senalArranque,
        potenciaKvaKw,
        tensionSecundaria,
        interruptorAguasAbajo,
        ...extra
      }
    });

    if (breakerAmp) saveCustomOption('breaker_amperios', breakerAmp, AMP_OPTIONS);
    if (breakerMarca) saveCustomOption('marcas_breaker', breakerMarca, MARCA_OPTIONS);
    if (breakerTipo) saveCustomOption('tipos_breaker', breakerTipo, TIPO_OPTIONS);
    if (conductor) saveCustomOption('conductores', conductor, COND_OPTIONS);

    onClose();
  };

  const handleSaveArtefacto = () => {
    const typedName = normalizeText(nombreArtefacto || '');
    const censoSummary = normalizeText(buildCensoSummaryText(censoItems));
    const hasCenso = Array.isArray(censoItems) && censoItems.length > 0;
    const isManualDistinct = Boolean(typedName && typedName !== censoSummary && typedName !== 'RESERVA' && typedName !== 'DISPONIBLE');

    if (estado !== 'RESERVA' && typedName && !hasCenso) {
      handleSaveEquipment(typedName, 'ARTEFACTO', { tipoDestino: 'ARTEFACTO', vinculadoId: null, elementoDestinoId: null });
      return;
    }
    const finalName = isManualDistinct
      ? typedName
      : (hasCenso ? censoSummary : (typedName || (estado === 'RESERVA' ? 'RESERVA' : 'CARGA DIRECTA')));
    handleSaveEquipment(finalName, estado === 'RESERVA' ? 'RESERVA' : 'ARTEFACTO', {
      tipoDestino: estado === 'RESERVA' ? 'RESERVA' : 'ARTEFACTO',
      vinculadoId: null,
      elementoDestinoId: null,
      manualEquipoName: isManualDistinct ? typedName : ''
    });
  };

  const handleSaveInitialConfig = () => {
    if (isTablero && !validation.isValid) return;
    if (estado === 'RESERVA' || estado === 'DISPONIBLE') {
      handleSaveEquipment(estado, estado, {
        estado,
        tipoDestino: estado,
        vinculadoId: null,
        elementoDestinoId: null,
        tipoElementoDestino: null,
        equipo: estado
      });
      return;
    }
    if (categoriaInicial === 'ARTEFACTO') {
      handleSaveEquipment((nombreArtefacto || '').trim() || 'CARGA DIRECTA', 'ARTEFACTO', {
        estado: 'ACTIVO',
        tipoDestino: 'ARTEFACTO'
      });
      return;
    }
    if (categoriaInicial === 'NO_ARTEFACTO') {
      handleSaveEquipment((rotulo || nombreArtefacto || '').trim() || 'DERIVACIÓN / SALIDA', 'NO_ARTEFACTO', {
        estado,
        tipoDestino: 'NO_ARTEFACTO'
      });
      return;
    }
    handleSaveEquipment((nombreArtefacto || rotulo || 'CIRCUITO ACTIVO').trim(), 'CARGA_DIRECTA', {
      estado,
      tipoDestino: 'CARGA_DIRECTA'
    });
  };

  const handleContinueFromInitial = () => {
    if (isTablero && !validation.isValid) return;
    if (categoriaInicial === 'ARTEFACTO') {
      setEstado('ACTIVO');
      setStep('FORMULARIO_ARTEFACTO');
    } else if (categoriaInicial === 'NO_ARTEFACTO') {
      setStep('PREGUNTA_ALIMENTA_OTRO');
    } else if (estado === 'RESERVA' || estado === 'DISPONIBLE') {
      handleSaveInitialConfig();
    }
  };

  const handleSaveVinculo = (linkElement) => {
    if (isTablero && !linkElement) {
      const vinculadosOnly = elementosConectados.filter((item) => item && !item.esArtefacto);
      if (vinculadosOnly.length > 0) {
        const names = vinculadosOnly.map((i) => (i.codigo ? `${i.nombre} (${i.codigo})` : i.nombre)).join(' + ');
        const ids = vinculadosOnly.map((i) => i.id).join(',');
        const firstType = vinculadosOnly[0]?.tipo || 'TABLERO';
        handleSaveEquipment(names, firstType === 'TABLERO' ? 'SUB_TABLERO' : 'ELEMENTO_VINCULADO', {
          vinculadoId: ids,
          elementoDestinoId: ids,
          tipoElementoDestino: firstType
        });
        return;
      }
    }
    if (isMultiSelect) {
      if (selectedLinks.length === 0) return customAlert('Por favor, selecciona al menos un elemento para vincular.');
      const names = selectedLinks.map(el => `${cleanElementName(el.nombre, el.id, el.simpleCode || el.codigo)} (${el.simpleCode || getSimpleElementCode(el, el.tipo || 'SUB_TABLERO')})`).join(', ');
      const ids = selectedLinks.map(el => el.id).join(', ');
      handleSaveEquipment(names, 'SUB_TABLERO', { vinculadoId: ids, elementoDestinoId: ids, tipoElementoDestino: 'SUB_TABLERO', vinculados: selectedLinks });
      return;
    }
    const el = linkElement || selectedLink;
    if (!el) return customAlert('Por favor, selecciona un elemento para vincular.');
    const simpleCode = el.simpleCode || getSimpleElementCode(el, el.tipo || el.tipoElemento || 'SUB_TABLERO');
    handleSaveEquipment(`${cleanElementName(el.nombre, el.id, simpleCode)} (${simpleCode})`, el.tipo || el.tipoElemento || 'SUB_TABLERO', { vinculadoId: el.id, elementoDestinoId: el.id, tipoElementoDestino: el.tipo || el.tipoElemento || 'SUB_TABLERO' });
  };

  const handleSavePorCrear = () => {
    const calculatedPoles = validation?.requiredPoles || getPolesArray(posicionPolo, numPolos);
    const defaultPendingName = `Nuevo ${provisionalTipo === 'CCM' ? 'CCM' : provisionalTipo === 'TRANSFER' ? 'ATS' : 'Sub-Tablero'} (${isTablero ? `Polo ${calculatedPoles.join(', ')}` : 'Provisional'})`;
    const pendingName = provisionalCustomName?.trim() || defaultPendingName;

    if (onAgregarPorCrear) {
      onAgregarPorCrear({
        nombre: pendingName,
        tipo: provisionalTipo || 'TABLERO',
        circuitoId: circuitData.id,
        polos: isTablero ? (validation?.requiredPoles || calculatedPoles) : [1, 2, 3]
      });
    }

    handleSaveEquipment(pendingName, 'SUB_TABLERO_PENDIENTE', {
      nombreProvisional: pendingName,
      tipoElementoProvisional: provisionalTipo || 'TABLERO',
      poles: isTablero ? (validation?.requiredPoles || calculatedPoles) : [1, 2, 3]
    });
  };

  const handleSaveRotuloFoto = () => {
    const isReserve = estado === 'RESERVA';
    const finalRotulo = rotulo?.trim() || (isReserve ? 'RESERVA' : 'CARGA DIRECTA');
    handleSaveEquipment(finalRotulo, isReserve ? 'RESERVA' : 'CARGA_DIRECTA', {
      estado: isReserve ? 'RESERVA' : 'ACTIVO',
      tipoDestino: isReserve ? 'RESERVA' : 'CARGA_DIRECTA',
      vinculadoId: null,
      elementoDestinoId: null,
      tipoElementoDestino: null,
      equipo: finalRotulo
    });
  };

  const simularCapturaFoto = () => {
    const mockPhotos = [
      'https://images.unsplash.com/photo-1621905252507-b354bc25edac?auto=format&fit=crop&w=400&q=80',
      'https://images.unsplash.com/photo-1558346490-a72e53ae2d4f?auto=format&fit=crop&w=400&q=80',
    ];
    const randomPhoto = mockPhotos[Math.floor(Math.random() * mockPhotos.length)];
    setFotoUrl(randomPhoto);
  };

  const renderUniversalElementSelector = (showCreateOptions = false) => (
    <div className="bg-slate-950/80 p-3.5 border border-slate-800 rounded-xl space-y-2.5 text-xs font-sans">
      <div className="flex items-center justify-between">
        <label className="text-slate-300 font-bold uppercase tracking-wider text-[10px] flex items-center gap-1.5">
          <Zap className="w-3.5 h-3.5 text-amber-500" />
          Destino / Vinculación de la Reserva o Salida:
        </label>
        {selectedElementoDestinoId ? (() => {
          const matched = normalizedElementos.find(
            el => String(el.id) === String(selectedElementoDestinoId) || String(el.simpleCode || '').toLowerCase() === String(selectedElementoDestinoId).toLowerCase()
          );
          const displayCode = matched?.simpleCode || getSimpleElementCode(selectedElementoDestinoId, selectedTipoElementoDestino || 'TABLERO');
          return (
            <span className="text-[9px] font-mono lowercase font-bold text-amber-400 bg-amber-500/10 border border-amber-500/20 px-1.5 py-0.5 rounded">
              {displayCode}
            </span>
          );
        })() : isCreatingNewProvisional && showCreateOptions ? (
          <span className="text-[9px] font-mono font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-1.5 py-0.5 rounded">
            NUEVO ({provisionalTipo})
          </span>
        ) : null}
      </div>

      <CustomCombobox
        value={selectorValue}
        onChange={(val) => handleUniversalElementChange({ target: { value: val } })}
        allowCustom={false}
        searchable={true}
        options={[
          { value: '', label: '-- Carga directa / Sin vinculación específica --' },
          ...(showCreateOptions
            ? [
                { value: 'NEW_TABLERO', label: '➕ Crear Nuevo Sub-Tablero / Panel' },
                { value: 'NEW_TRANSFER', label: '➕ Crear Nueva Transferencia (ATS/MTS)' },
                { value: 'NEW_CCM', label: '➕ Crear Nuevo Centro de Control de Motores (CCM)' },
                { value: 'NEW_GENERADOR', label: '➕ Crear Nuevo Generador / Planta Eléctrica' },
                { value: 'NEW_TRANSFORMADOR', label: '➕ Crear Nuevo Transformador de Potencia' },
                { value: 'NEW_SUBESTACION', label: '➕ Crear Nueva Subestación Eléctrica' },
                { value: 'NEW_PUNTO_MEDICION', label: '➕ Crear Nuevo Punto de Medición / Analizador' },
                { value: 'NEW_CARGA', label: '➕ Crear Carga Directa (Bomba, Motor, etc.)' }
              ]
            : []),
          ...groupedElements.TABLERO.map((el) => ({
            value: el.id,
            label: `🏢 ${cleanElementName(el.nombre, el.id, el.simpleCode)} (${el.simpleCode})`
          })),
          ...groupedElements.TRANSFER.map((el) => ({
            value: el.id,
            label: `🔄 ${cleanElementName(el.nombre, el.id, el.simpleCode)} (${el.simpleCode})`
          })),
          ...groupedElements.CCM.map((el) => ({
            value: el.id,
            label: `⚙️ ${cleanElementName(el.nombre, el.id, el.simpleCode)} (${el.simpleCode})`
          })),
          ...groupedElements.GENERADOR.map((el) => ({
            value: el.id,
            label: `⚡ ${cleanElementName(el.nombre, el.id, el.simpleCode)} (${el.simpleCode})`
          })),
          ...groupedElements.SUBESTACION.map((el) => ({
            value: el.id,
            label: `🏛️ ${cleanElementName(el.nombre, el.id, el.simpleCode)} (${el.simpleCode})`
          })),
          ...groupedElements.TRANSFORMADOR.map((el) => ({
            value: el.id,
            label: `🔌 ${cleanElementName(el.nombre, el.id, el.simpleCode)} (${el.simpleCode})`
          })),
          ...groupedElements.PUNTO_MEDICION.map((el) => ({
            value: el.id,
            label: `📊 ${cleanElementName(el.nombre, el.id, el.simpleCode)} (${el.simpleCode})`
          })),
          ...groupedElements.OTROS.map((el) => ({
            value: el.id,
            label: `📦 ${cleanElementName(el.nombre, el.id, el.simpleCode)} (${el.simpleCode})`
          }))
        ]}
        inputClassName="min-h-[38px] font-sans font-medium"
      />

      {/* Input contextual si se elige crear un elemento nuevo como reserva futura */}
      {showCreateOptions && isCreatingNewProvisional && (
        <div className="pt-2 border-t border-slate-800/80 space-y-1.5 animate-in fade-in duration-200">
          <label className="block text-[10px] font-bold text-emerald-400 uppercase tracking-wider flex items-center gap-1">
            <span>📝</span> Nombre / Rótulo provisional para el nuevo elemento ({provisionalTipo}):
          </label>
          <input
            type="text"
            value={provisionalCustomName}
            onChange={(e) => {
              const v = e.target.value;
              setProvisionalCustomName(v);
              setNombreArtefacto(v);
              setRotulo(v);
            }}
            placeholder={`Ej. ${provisionalTipo}-01 (Planta Principal)`}
            className="w-full bg-slate-900 border border-emerald-500/40 rounded-lg px-3 py-1.5 text-slate-100 text-xs focus:outline-none focus:border-emerald-400 font-medium"
          />
          <p className="text-[10px] text-slate-400">
            Se registrará un elemento provisional de tipo <strong className="text-emerald-300">{provisionalTipo}</strong> en el proyecto y quedará vinculado a este interruptor.
          </p>
        </div>
      )}
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div 
        className="absolute inset-0 bg-slate-950/70 backdrop-blur-md transition-opacity" 
      />

      <div 
        className={`relative w-full ${isTablero && step === 'FORMULARIO_ARTEFACTO' ? 'max-w-5xl' : 'max-w-lg'} bg-slate-900 rounded-2xl shadow-2xl border border-slate-800 overflow-hidden flex flex-col max-h-[90vh] text-slate-100 font-sans transition-all duration-200`}
        onClick={(e) => e.stopPropagation()}
      >
        
        {/* Cabecera */}
        <div className="flex items-center justify-between px-6 py-4 bg-gradient-to-r from-amber-500/10 to-amber-600/10 border-b border-slate-800">
          <div className="flex items-center gap-3">
            {step !== 'PREGUNTA_ES_ARTEFACTO' && step !== 'PREGUNTA_ORIGEN_MT' && step !== 'PREGUNTA_DESTINO_BT' && step !== 'PREGUNTA_DESTINO_GEN' && step !== 'PREGUNTA_FUENTE_ATS1' && step !== 'PREGUNTA_CARGA_CCM' && (
              <button 
                onClick={() => {
                  if (isTablero) {
                    if (step === 'FORMULARIO_ARTEFACTO' || step === 'PREGUNTA_ALIMENTA_OTRO') {
                      setStep('PREGUNTA_ES_ARTEFACTO');
                      setAlimentaOtro(false);
                      setCategoriaInicial(null);
                    } else if (step === 'PREGUNTA_CREADO' || step === 'ROTULAR_Y_FOTO') {
                      setStep('PREGUNTA_ALIMENTA_OTRO');
                      setAlimentaOtro(false);
                    } else if (step === 'VINCULAR_EXISTENTE' || step === 'ALIMENTAR_POR_CREAR') {
                      setStep('PREGUNTA_CREADO');
                    }
                  } else {
                    if (step === 'FORMULARIO_POTENCIA_TRANSFO_MT') setStep('PREGUNTA_ORIGEN_MT');
                    else if (step === 'FORMULARIO_POTENCIA_TRANSFO_BT') setStep('PREGUNTA_DESTINO_BT');
                    else if (step === 'FORMULARIO_POTENCIA_GEN') setStep('PREGUNTA_DESTINO_GEN');
                    else if (step === 'FORMULARIO_POTENCIA_ATS' || step === 'FORMULARIO_POTENCIA_ATS_SALIDA') setStep('PREGUNTA_FUENTE_ATS1');
                    else if (step === 'FORMULARIO_GAVETA_CCM') setStep('PREGUNTA_CARGA_CCM');
                    else if (step === 'FORMULARIO_MEDICION') setStep('PREGUNTA_ORIGEN_MEDICION');
                    else if (step === 'FORMULARIO_TIERRA') setStep('PREGUNTA_CONEXION_TIERRA');
                    else setStep('VINCULAR_EXISTENTE');
                  }
                }}
                className="p-2 hover:bg-slate-800 rounded-full transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-5 h-5 text-slate-300" />
              </button>
            )}
            <div>
              <h3 className="text-lg font-bold text-slate-100">
                {getHeaderTitle()}
              </h3>
              <p className="text-xs text-slate-400">
                Identificador: <span className="font-mono font-bold text-amber-400">
                  {isTablero
                    ? (circuitData?.codigoPolo || circuitData?.polo_label || (Array.isArray(circuitData?.poles) && circuitData.poles.length > 1 ? `Polos [${circuitData.poles.join(', ')}]` : `Polo ${circuitData?.posicionPolo || circuitData?.poles?.[0] || (String(circuitData?.id || '').startsWith('auto_') ? String(circuitData.id).replace('auto_', '') : 1)}`))
                    : getElementCode(circuitData, tipoOrigen)
                  }
                </span>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {isTablero && (
              <button
                type="button"
                onClick={handleEliminarCircuito}
                className="px-2.5 py-1.5 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 hover:text-rose-300 border border-rose-500/30 hover:border-rose-500/50 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-sm"
                title="Eliminar este circuito o carga agregada y dejar los polos como RESERVA"
              >
                <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                <span className="hidden sm:inline">Eliminar Circuito</span>
              </button>
            )}
            <button 
              onClick={onClose}
              className="p-2 hover:bg-slate-800 rounded-full transition-colors cursor-pointer"
            >
              <X className="w-5 h-5 text-slate-400" />
            </button>
          </div>
        </div>

        {/* Contenido principal */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          
          {/* Parámetros Físicos del Breaker (SOLO PARA TABLEROS) */}
          {isTablero && (
            <div className="bg-slate-950/70 p-4 border border-slate-800 rounded-2xl space-y-3.5 font-sans text-xs shadow-inner">
              <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-amber-500" /> Disposición de Polos y Fase
                </span>
                <span className="text-[10px] font-mono text-slate-400 bg-slate-900 px-2 py-0.5 rounded-md border border-slate-800">
                  {posicionPolo % 2 !== 0 ? 'Columna Izq (Impares)' : 'Columna Der (Pares)'}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-400 font-bold uppercase tracking-wider text-[9px] mb-1">
                    Cantidad de Polos
                  </label>
                  <CustomCombobox
                    value={String(numPolos)}
                    onChange={(val) => setNumPolos(parseInt(val, 10) || 1)}
                    allowCustom={false}
                    options={[
                      { value: '1', label: '1P (Monofásico)' },
                      { value: '2', label: '2P (Bifásico)' },
                      { value: '3', label: '3P (Trifásico)' }
                    ]}
                    inputClassName="min-h-[38px] font-semibold font-sans"
                  />
                </div>

                <div>
                  <label className="block text-slate-400 font-bold uppercase tracking-wider text-[9px] mb-1">
                    Polo Inicial
                  </label>
                  <input
                    type="number"
                    min="1"
                    max={maxPolos}
                    value={posicionPolo}
                    onChange={(e) => {
                      const val = parseInt(e.target.value, 10);
                      if (!isNaN(val) && val > 0) setPosicionPolo(val);
                      else if (e.target.value === '') setPosicionPolo('');
                    }}
                    className="w-full bg-slate-900 border border-slate-750 rounded-xl px-2.5 py-2 text-slate-100 font-semibold focus:outline-none focus:border-amber-500 font-mono"
                  />
                </div>

                <div>
                  <label className="block text-slate-400 font-bold uppercase tracking-wider text-[9px] mb-1">
                    Estado del Polo
                  </label>
                  <CustomCombobox
                    value={estado}
                    onChange={(val) => {
                      setEstado(val);
                      if (val === 'RESERVA' || val === 'DISPONIBLE') {
                        setNombreArtefacto(val);
                        setRotulo(val);
                        setBreakerAmp('');
                        setDescArtefacto('');
                        setPotenciaWatts('');
                      }
                    }}
                    allowCustom={false}
                    options={[
                      { value: 'ACTIVO', label: '🟢 ACTIVO (Con Carga)' },
                      { value: 'RESERVA', label: '🟡 RESERVA (Bloqueado)' },
                      { value: 'DISPONIBLE', label: '⚪ DISPONIBLE (Libre)' }
                    ]}
                    inputClassName="min-h-[38px] font-semibold font-sans"
                  />
                </div>
              </div>

              {/* HUELLA DE POLOS CALCULADOS */}
              <div className="flex items-center justify-between flex-wrap gap-2 text-[11px] bg-slate-900/90 px-3 py-2 rounded-xl border border-slate-800">
                <div className="flex items-center gap-1.5">
                  <span className="text-slate-400 font-medium">Polos Requeridos:</span>
                  <span className="font-mono font-bold text-amber-400 bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 rounded">
                    [{validation.requiredPoles.join(', ')}]
                  </span>
                  <span className="text-slate-500 text-[10px]">
                    ({numPolos === 1 ? '1 Polo' : `${numPolos} Polos`})
                  </span>
                </div>
                <div className="text-[10px] text-slate-400 font-mono">
                  Capacidad Total: <span className="text-slate-200 font-bold">{maxPolos} Polos</span>
                </div>
              </div>

              {/* ALERTA VISUAL EN TIEMPO REAL: COLISIÓN O DISPONIBLE */}
              {!validation.isValid ? (
                <div className="p-3 bg-rose-500/15 border border-rose-500/40 rounded-xl space-y-1 text-rose-200 animate-in fade-in duration-150">
                  <div className="flex items-center gap-2 font-bold text-xs text-rose-300">
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>Conflicto de Ocupación / Capacidad de Polos</span>
                  </div>
                  <div className="space-y-0.5 pl-6">
                    {validation.conflictMessages.map((msg, idx) => (
                      <p key={idx} className="text-[11px] leading-relaxed text-rose-200">
                        • {msg}
                      </p>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2 px-3 py-1.5 bg-emerald-500/10 border border-emerald-500/25 rounded-xl text-[11px] text-emerald-400 font-semibold animate-in fade-in">
                  <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Polos [{validation.requiredPoles.join(', ')}] libres y disponibles sin colisión.</span>
                </div>
              )}

              {/* BOTONES DE ACCESO RÁPIDO PARA ESTADO */}
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setEstado('ACTIVO');
                  }}
                  className={`flex-1 py-1.5 rounded-lg font-bold text-[9px] transition-all cursor-pointer uppercase tracking-wider border ${
                    estado === 'ACTIVO'
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                      : 'bg-slate-900 hover:bg-slate-850 text-slate-400 border-slate-800'
                  }`}
                >
                  Activo
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEstado('RESERVA');
                    setNombreArtefacto('RESERVA');
                    setRotulo('RESERVA');
                    setBreakerAmp('');
                    setDescArtefacto('');
                    setPotenciaWatts('');
                  }}
                  className={`flex-1 py-1.5 rounded-lg font-bold text-[9px] transition-all cursor-pointer uppercase tracking-wider border ${
                    estado === 'RESERVA'
                      ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                      : 'bg-slate-900 hover:bg-slate-850 text-slate-400 border-slate-800'
                  }`}
                >
                  Marcar como Reserva
                </button>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* FLOW TABLERO COMPONENT */}
          {/* ============================================================== */}
          {isTablero && step === 'PREGUNTA_ES_ARTEFACTO' && (
            <div className="space-y-5">
              <div className="text-center">
                <Settings className="w-12 h-12 text-amber-500 mx-auto mb-3" />
                <h4 className="text-base font-semibold text-slate-100">
                  ¿El circuito alimenta a un equipo o artefacto final?
                </h4>
                <p className="text-xs text-slate-400 mt-1">
                  Selecciona la categoría del elemento alimentado y confirma para guardar o continuar.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <button
                  type="button"
                  onClick={() => {
                    setCategoriaInicial('ARTEFACTO');
                    setEstado('ACTIVO');
                  }}
                  className={`relative flex flex-col items-center justify-center p-6 h-36 rounded-xl border-2 transition-all text-center group cursor-pointer active:scale-95 ${
                    categoriaInicial === 'ARTEFACTO'
                      ? 'border-amber-500 bg-amber-500/15 ring-2 ring-amber-500/30 shadow-lg shadow-amber-500/10'
                      : 'border-slate-800 hover:border-amber-500/70 hover:bg-amber-500/5'
                  }`}
                >
                  {categoriaInicial === 'ARTEFACTO' && (
                    <span className="absolute top-2.5 right-2.5 w-5 h-5 rounded-full bg-amber-500 text-slate-950 flex items-center justify-center shadow">
                      <Check className="w-3.5 h-3.5 stroke-[3]" />
                    </span>
                  )}
                  <span className="text-3xl mb-2">🔌</span>
                  <span className={`font-bold ${categoriaInicial === 'ARTEFACTO' ? 'text-amber-400' : 'text-slate-200 group-hover:text-amber-400'}`}>
                    Sí, es un Artefacto
                  </span>
                  <span className="text-[10px] text-slate-400 mt-1">Luminarias, motores, tomacorrientes directos</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCategoriaInicial('NO_ARTEFACTO')}
                  className={`relative flex flex-col items-center justify-center p-6 h-36 rounded-xl border-2 transition-all text-center group cursor-pointer active:scale-95 ${
                    categoriaInicial === 'NO_ARTEFACTO'
                      ? 'border-amber-500 bg-amber-500/15 ring-2 ring-amber-500/30 shadow-lg shadow-amber-500/10'
                      : 'border-slate-800 hover:border-amber-500/70 hover:bg-amber-500/5'
                  }`}
                >
                  {categoriaInicial === 'NO_ARTEFACTO' && (
                    <span className="absolute top-2.5 right-2.5 w-5 h-5 rounded-full bg-amber-500 text-slate-950 flex items-center justify-center shadow">
                      <Check className="w-3.5 h-3.5 stroke-[3]" />
                    </span>
                  )}
                  <span className="text-3xl mb-2">⚡</span>
                  <span className={`font-bold ${categoriaInicial === 'NO_ARTEFACTO' ? 'text-amber-400' : 'text-slate-200 group-hover:text-amber-400'}`}>
                    No es un Artefacto
                  </span>
                  <span className="text-[10px] text-slate-400 mt-1">Sub-tableros, reservas, derivaciones</span>
                </button>
              </div>

              {/* Barra explícita de Guardado y Confirmación inicial */}
              <div className="pt-3 border-t border-slate-800 space-y-2.5">
                {!categoriaInicial && estado === 'ACTIVO' && (
                  <p className="text-[11px] text-amber-400/90 text-center font-medium">
                    Elige una opción arriba para continuar o pulsa "Guardar" para registrar los polos/estado actuales.
                  </p>
                )}
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={handleSaveInitialConfig}
                    disabled={isTablero && !validation.isValid}
                    className="px-4 py-2.5 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-slate-100 font-bold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                  >
                    <Save className="w-4 h-4 text-amber-400" />
                    <span>Guardar</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleContinueFromInitial}
                    disabled={(isTablero && !validation.isValid) || (!categoriaInicial && estado === 'ACTIVO')}
                    className="flex-1 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 font-black text-sm shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Check className="w-4 h-4 stroke-[2.5]" />
                    <span>
                      {isTablero && !validation.isValid
                        ? 'Resolver Conflicto de Polos'
                        : (!categoriaInicial && (estado === 'RESERVA' || estado === 'DISPONIBLE'))
                        ? 'Guardar Estado'
                        : 'Guardar y Continuar'}
                    </span>
                  </button>
                </div>
              </div>

              {/* Botón explícito para desvincular y revertir a Reserva */}
              <div className="pt-2 border-t border-slate-800/80">
                <button
                  type="button"
                  onClick={handleRevertirAReserva}
                  className="w-full py-3 px-4 rounded-xl border border-dashed border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4 text-amber-400" />
                  <span>Revertir Circuito a "Reserva" (Liberar Carga y Elemento)</span>
                </button>
              </div>
            </div>
          )}

          {isTablero && step === 'FORMULARIO_ARTEFACTO' && (
            <div className="space-y-5">
              <div className="bg-amber-500/10 border border-amber-500/30 p-3 rounded-lg flex gap-3 items-center mb-2">
                <ClipboardList className="w-5 h-5 text-amber-400" />
                <span className="text-xs text-amber-300 font-bold">Llenar Ficha del Artefacto / Circuito</span>
              </div>

              <div className="space-y-4">
                <CensoArtefactosEditor
                  items={censoItems}
                  defaultArea={defaultCensoArea}
                  title="Artefactos / Cargas Alimentadas (Censo de Carga)"
                  onChange={(nextItems, nextCalc) => {
                    setCensoItems(nextItems);
                    setElementosConectados((prev) => [
                      ...(prev || []).filter((i) => i && !i.esArtefacto),
                      ...nextItems
                    ]);
                    if (nextCalc && nextCalc.totalWatts > 0) {
                      setPotenciaWatts(String(nextCalc.totalWatts));
                    } else if (nextItems.length === 0) {
                      setPotenciaWatts('');
                    }
                  }}
                />

                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">
                    Nombre / Resumen del Circuito (opcional si ya agregaste arriba)
                  </label>
                  <input
                    type="text"
                    value={nombreArtefacto}
                    onChange={(e) => setNombreArtefacto(e.target.value)}
                    placeholder="Ej. Extractor de Aire Sótano, Motor Bomba 1"
                    className="w-full px-3 py-2 text-sm border border-slate-700 rounded-lg bg-slate-950 text-white focus:ring-2 focus:ring-amber-500 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1">
                      Breaker (Amperaje)
                    </label>
                    <CustomCombobox
                      value={breakerAmp}
                      onChange={(val) => setBreakerAmp(val)}
                      category="breaker_amperios"
                      defaultOptions={AMP_OPTIONS}
                      placeholder="Ej. 20 A, 30 A, 100 A, 225 A..."
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1">
                      Conductor (Calibre)
                    </label>
                    <CustomCombobox
                      value={conductor}
                      onChange={(val) => setConductor(val)}
                      category="conductores"
                      defaultOptions={COND_OPTIONS}
                      placeholder="Ej. 12 AWG, 10 AWG, 4/0..."
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1">
                      Breaker (Marca)
                    </label>
                    <CustomCombobox
                      value={breakerMarca}
                      onChange={(val) => setBreakerMarca(val)}
                      category="marcas_breaker"
                      defaultOptions={MARCA_OPTIONS}
                      placeholder="Ej. GE, EATON, ABB, CHINT..."
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1">
                      Breaker (Tipo)
                    </label>
                    <CustomCombobox
                      value={breakerTipo}
                      onChange={(val) => setBreakerTipo(val)}
                      category="tipos_breaker"
                      defaultOptions={TIPO_OPTIONS}
                      placeholder="Ej. TQ, TQD, M35..."
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-bold text-slate-300">
                      Potencia Estimada (Watts)
                    </label>
                    {censoItems.length > 0 && Number(potenciaWatts) > 0 && (
                      <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                        AUTO — Censo
                      </span>
                    )}
                  </div>
                  <input
                    type="number"
                    value={potenciaWatts}
                    onChange={(e) => setPotenciaWatts(e.target.value)}
                    placeholder="Ej. 1500"
                    className="w-full px-3 py-2 text-sm border border-slate-700 rounded-lg bg-slate-950 text-white focus:ring-2 focus:ring-amber-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">
                    Ficha Técnica / Notas adicionales
                  </label>
                  <textarea
                    value={descArtefacto}
                    onChange={(e) => setDescArtefacto(e.target.value)}
                    placeholder="Detalles sobre marca, modelo del equipo, ubicación exacta..."
                    rows={2}
                    className="w-full px-3 py-2 text-sm border border-slate-700 rounded-lg bg-slate-950 text-white focus:ring-2 focus:ring-amber-500 focus:outline-none resize-none"
                  />
                </div>

                {/* Fotografía de Evidencia del Circuito / Breaker */}
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">
                    Fotografía de Evidencia (Breaker o Carga)
                  </label>
                  <DualPhotoUploader
                    value={fotoUrl}
                    onChange={(val) => setFotoUrl(val)}
                    label="Fotografía del Breaker o Carga"
                  />
                </div>
              </div>

              <div className="pt-4 border-t border-slate-800 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={handleRevertirAReserva}
                  className="px-4 py-2.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-750 text-slate-300 hover:text-amber-400 font-semibold text-xs transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-amber-500" />
                  <span>Revertir a Reserva</span>
                </button>
                <button
                  type="button"
                  onClick={handleSaveArtefacto}
                  disabled={isTablero && !validation.isValid}
                  className="flex-1 px-6 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 font-black text-sm shadow-md transition-colors cursor-pointer"
                >
                  {isTablero && !validation.isValid ? 'Resolver Conflicto de Polos' : 'Guardar Ficha'}
                </button>
              </div>
            </div>
          )}

          {isTablero && step === 'PREGUNTA_ALIMENTA_OTRO' && (
            <div className="space-y-6">
              <div className="text-center">
                <Cpu className="w-12 h-12 text-amber-500 mx-auto mb-3" />
                <h4 className="text-base font-semibold text-slate-100">
                  ¿El circuito alimenta a otro elemento del sistema?
                </h4>
                <p className="text-xs text-slate-400 mt-1">
                  Por ejemplo: alimenta a un Sub-Tablero de distribución o tablero de control secundario.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <button
                  onClick={() => {
                    setAlimentaOtro(true);
                    setStep('PREGUNTA_CREADO');
                  }}
                  className="flex flex-col items-center justify-center p-6 h-32 rounded-xl border-2 border-slate-800 hover:border-amber-500 hover:bg-amber-500/5 transition-all cursor-pointer active:scale-95"
                >
                  <span className="text-2xl mb-1">🏢</span>
                  <span className="font-bold text-sm text-slate-200">Sí, alimenta a otro elemento</span>
                  <span className="text-[10px] text-slate-400 mt-1">Como un Sub-Tablero</span>
                </button>
                <button
                  onClick={() => {
                    setAlimentaOtro(false);
                    setIsCreatingNewProvisional(false);
                    setProvisionalCustomName('');
                    setSelectorValue('');
                    setSelectedElementoDestinoId('');
                    setSelectedTipoElementoDestino('');
                    setSelectedLink(null);
                    setStep('ROTULAR_Y_FOTO');
                  }}
                  className="flex flex-col items-center justify-center p-6 h-32 rounded-xl border-2 border-slate-800 hover:border-amber-500 hover:bg-amber-500/5 transition-all cursor-pointer active:scale-95"
                >
                  <span className="text-2xl mb-1">🏷️</span>
                  <span className="font-bold text-sm text-slate-200">No, no alimenta otro elemento</span>
                  <span className="text-[10px] text-slate-400 mt-1">Es reserva o carga directa</span>
                </button>
              </div>
            </div>
          )}

          {isTablero && step === 'PREGUNTA_CREADO' && (
            <div className="space-y-6">
              <div className="text-center">
                <AlertCircle className="w-12 h-12 text-amber-500 mx-auto mb-3" />
                <h4 className="text-base font-semibold text-slate-100">
                  ¿El elemento de destino ya está creado en el sistema?
                </h4>
                <p className="text-xs text-slate-400 mt-1">
                  Confirma si el Sub-Tablero ya está registrado en tu listado de inspección.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <button
                  onClick={() => {
                    setAlimentaOtro(true);
                    setIsCreatingNewProvisional(false);
                    setStep('VINCULAR_EXISTENTE');
                  }}
                  className="flex flex-col items-center justify-center p-6 h-32 rounded-xl border-2 border-slate-800 hover:border-amber-500 hover:bg-amber-500/5 transition-all cursor-pointer active:scale-95"
                >
                  <span className="text-2xl mb-1">🔗</span>
                  <span className="font-bold text-sm text-slate-200">Sí, ya está creado</span>
                  <span className="text-[10px] text-slate-400 mt-1">Buscar y vincular</span>
                </button>
                <button
                  onClick={() => {
                    setAlimentaOtro(true);
                    setIsCreatingNewProvisional(true);
                    if (!provisionalCustomName) {
                      const calculatedPoles = validation?.requiredPoles || getPolesArray(posicionPolo, numPolos);
                      setProvisionalCustomName(`Nuevo Sub-Tablero (Polo ${calculatedPoles.join(', ')})`);
                    }
                    setStep('ALIMENTAR_POR_CREAR');
                  }}
                  className="flex flex-col items-center justify-center p-6 h-32 rounded-xl border-2 border-slate-800 hover:border-amber-500 hover:bg-amber-500/5 transition-all cursor-pointer active:scale-95"
                >
                  <span className="text-2xl mb-1">📝</span>
                  <span className="font-bold text-sm text-slate-200">No está creado</span>
                  <span className="text-[10px] text-slate-400 mt-1">Añadir a pendientes</span>
                </button>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* FLOW TRANSFORMADOR (PRIMARIO MT) */}
          {/* ============================================================== */}
          {!isTablero && tipoOrigen === 'TRANSFORMADOR' && (step === 'PREGUNTA_ORIGEN_MT' || modo === 'ENTRADA' || modo === 'PRIMARIA') && (
            <div className="space-y-6">
              <div className="text-center">
                <Zap className="w-12 h-12 text-amber-500 mx-auto mb-2" />
                <h4 className="text-base font-bold text-slate-100">
                  ¿Desde dónde se alimenta el Lado Primario (MT)?
                </h4>
                <p className="text-xs text-slate-400">Selecciona la fuente de Media Tensión de este Transformador.</p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setRotulo('RED PÚBLICA / POSTE CORPOELEC');
                    setStep('FORMULARIO_POTENCIA_TRANSFO_MT');
                  }}
                  className="p-4 rounded-xl border border-slate-800 hover:border-amber-500 bg-slate-950/60 text-left hover:bg-amber-500/5 transition-all cursor-pointer"
                >
                  <span className="text-xl block mb-1">⚡</span>
                  <span className="font-bold text-xs text-slate-200 block">Red Pública / CORPOELEC</span>
                  <span className="text-[9px] text-slate-500">Acometida Aérea / Poste MT</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRotulo('SUBESTACIÓN PRINCIPAL MT');
                    setStep('FORMULARIO_POTENCIA_TRANSFO_MT');
                  }}
                  className="p-4 rounded-xl border border-slate-800 hover:border-amber-500 bg-slate-950/60 text-left hover:bg-amber-500/5 transition-all cursor-pointer"
                >
                  <span className="text-xl block mb-1">🏢</span>
                  <span className="font-bold text-xs text-slate-200 block">Subestación Principal MT</span>
                  <span className="text-[9px] text-slate-500">Barra / Celda de MT</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRotulo('CELDA DE SECCIONAMIENTO MT');
                    setStep('FORMULARIO_POTENCIA_TRANSFO_MT');
                  }}
                  className="p-4 rounded-xl border border-slate-800 hover:border-amber-500 bg-slate-950/60 text-left hover:bg-amber-500/5 transition-all cursor-pointer"
                >
                  <span className="text-xl block mb-1">🔌</span>
                  <span className="font-bold text-xs text-slate-200 block">Celda Seccionamiento MT</span>
                  <span className="text-[9px] text-slate-500">Interruptor SF6 / Vacío</span>
                </button>
                <button
                  type="button"
                  onClick={() => setStep('VINCULAR_EXISTENTE')}
                  className="p-4 rounded-xl border border-slate-800 hover:border-amber-500 bg-slate-950/60 text-left hover:bg-amber-500/5 transition-all cursor-pointer"
                >
                  <span className="text-xl block mb-1">🔗</span>
                  <span className="font-bold text-xs text-slate-200 block">Vincular Elemento Creado</span>
                  <span className="text-[9px] text-slate-500">Buscar en la lista del proyecto</span>
                </button>
              </div>
            </div>
          )}

          {!isTablero && step === 'FORMULARIO_POTENCIA_TRANSFO_MT' && (
            <div className="space-y-4">
              <div className="bg-amber-500/10 border border-amber-500/30 p-3 rounded-lg flex items-center gap-2">
                <Zap className="w-5 h-5 text-amber-400" />
                <span className="text-xs font-bold text-amber-300">Parámetros de Alimentación Primaria MT</span>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Nivel Tensión MT</label>
                  <CustomCombobox
                    value={nivelMT}
                    onChange={(val) => setNivelMT(val)}
                    category="tension_mt"
                    defaultOptions={UNIVERSAL_TENSIONES_MT}
                    sortMode="none"
                    placeholder="Ej. 13,8 kV (13.800 V)"
                    inputClassName="min-h-[36px]"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Calibre Conductor MT</label>
                  <input
                    type="text"
                    value={conductor}
                    onChange={(e) => setConductor(e.target.value)}
                    placeholder="Ej. 1/0 XLPE 15kV"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Fusible MT (Capacidad/Curva)</label>
                  <input
                    type="text"
                    value={fusibleMT}
                    onChange={(e) => setFusibleMT(e.target.value)}
                    placeholder="Ej. 15A Curva K"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Pararrayos MT Instalado</label>
                  <CustomCombobox
                    value={pararrayos}
                    onChange={(val) => setPararrayos(val)}
                    allowCustom={false}
                    options={[
                      { value: 'Sí', label: 'Sí' },
                      { value: 'No', label: 'No' }
                    ]}
                    inputClassName="min-h-[36px]"
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleSaveEquipment(rotulo || 'ALIMENTACIÓN MT CORPOELEC', 'SUBESTACION')}
                className="w-full py-3 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black rounded-xl text-sm transition-colors cursor-pointer mt-4"
              >
                Guardar Configuración MT
              </button>
            </div>
          )}

          {/* ============================================================== */}
          {/* FLOW TRANSFORMADOR (SECUNDARIO BT) */}
          {/* ============================================================== */}
          {!isTablero && tipoOrigen === 'TRANSFORMADOR' && (step === 'PREGUNTA_DESTINO_BT' || modo === 'SECUNDARIA') && (
            <div className="space-y-6">
              <div className="text-center">
                <Activity className="w-12 h-12 text-amber-500 mx-auto mb-2" />
                <h4 className="text-base font-bold text-slate-100">
                  ¿Hacia dónde entrega la potencia el Lado Secundario (BT)?
                </h4>
                <p className="text-xs text-slate-400">Selecciona el destino de Baja Tensión alimentado por el Transformador.</p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setRotulo('TABLERO GENERAL DE BT (TG)');
                    setStep('FORMULARIO_POTENCIA_TRANSFO_BT');
                  }}
                  className="p-4 rounded-xl border border-slate-800 hover:border-amber-500 bg-slate-950/60 text-left hover:bg-amber-500/5 transition-all cursor-pointer"
                >
                  <span className="text-xl block mb-1">🏢</span>
                  <span className="font-bold text-xs text-slate-200 block">Tablero General (TG)</span>
                  <span className="text-[9px] text-slate-500">Distribución BT</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRotulo('TRANSFERENCIA (ATS/MTS)');
                    setStep('FORMULARIO_POTENCIA_TRANSFO_BT');
                  }}
                  className="p-4 rounded-xl border border-slate-800 hover:border-amber-500 bg-slate-950/60 text-left hover:bg-amber-500/5 transition-all cursor-pointer"
                >
                  <span className="text-xl block mb-1">🔄</span>
                  <span className="font-bold text-xs text-slate-200 block">Transferencia (ATS/MTS)</span>
                  <span className="text-[9px] text-slate-500">Entrada Fuente Normal</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRotulo('CENTRO CONTROL DE MOTORES (CCM)');
                    setStep('FORMULARIO_POTENCIA_TRANSFO_BT');
                  }}
                  className="p-4 rounded-xl border border-slate-800 hover:border-amber-500 bg-slate-950/60 text-left hover:bg-amber-500/5 transition-all cursor-pointer"
                >
                  <span className="text-xl block mb-1">⚙️</span>
                  <span className="font-bold text-xs text-slate-200 block">CCM Industrial</span>
                  <span className="text-[9px] text-slate-500">Alimentación de Motores</span>
                </button>
                <button
                  type="button"
                  onClick={() => setStep('VINCULAR_EXISTENTE')}
                  className="p-4 rounded-xl border border-slate-800 hover:border-amber-500 bg-slate-950/60 text-left hover:bg-amber-500/5 transition-all cursor-pointer"
                >
                  <span className="text-xl block mb-1">🔗</span>
                  <span className="font-bold text-xs text-slate-200 block">Vincular Elemento Creado</span>
                  <span className="text-[9px] text-slate-500">Buscar en el proyecto</span>
                </button>
              </div>
            </div>
          )}

          {!isTablero && step === 'FORMULARIO_POTENCIA_TRANSFO_BT' && (
            <div className="space-y-4">
              <div className="bg-amber-500/10 border border-amber-500/30 p-3 rounded-lg flex items-center gap-2">
                <Activity className="w-5 h-5 text-amber-400" />
                <span className="text-xs font-bold text-amber-300">Parámetros de Distribución BT (Secundario)</span>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Tensión Secundaria BT</label>
                  <CustomCombobox
                    value={tensionSecundaria}
                    onChange={(val) => setTensionSecundaria(val)}
                    category="tension_bt"
                    defaultOptions={UNIVERSAL_TENSIONES_BT}
                    sortMode="none"
                    placeholder="Ej. 208Y/120 V"
                    inputClassName="min-h-[36px]"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Configuración Conductores</label>
                  <input
                    type="text"
                    value={conductor}
                    onChange={(e) => setConductor(e.target.value)}
                    placeholder="Ej. 3(4x500 MCM)"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Canalización de Salida</label>
                  <CustomCombobox
                    value={canalizacion}
                    onChange={(val) => setCanalizacion(val)}
                    category="canalizaciones"
                    defaultOptions={UNIVERSAL_CANALIZACIONES}
                    sortMode="alpha"
                    inputClassName="min-h-[36px]"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Capacidad Breaker Aguas Abajo</label>
                  <input
                    type="text"
                    value={interruptorAguasAbajo}
                    onChange={(e) => setInterruptorAguasAbajo(e.target.value)}
                    placeholder="Ej. 1600 A"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-white"
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleSaveEquipment(rotulo || 'SALIDA SECUNDARIA BT', 'TABLERO')}
                className="w-full py-3 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black rounded-xl text-sm transition-colors cursor-pointer mt-4"
              >
                Guardar Configuración BT
              </button>
            </div>
          )}

          {/* ============================================================== */}
          {/* FLOW GENERADOR */}
          {/* ============================================================== */}
          {!isTablero && tipoOrigen === 'GENERADOR' && (step === 'PREGUNTA_DESTINO_GEN' || step === 'FORMULARIO_POTENCIA_GEN') && (
            <div className="space-y-6">
              {step === 'PREGUNTA_DESTINO_GEN' && (
                <>
                  <div className="text-center">
                    <Radio className="w-12 h-12 text-amber-500 mx-auto mb-2" />
                    <h4 className="text-base font-bold text-slate-100">
                      ¿A qué equipo alimenta el respaldo del Generador?
                    </h4>
                    <p className="text-xs text-slate-400">Define el destino de la potencia de emergencia.</p>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setRotulo('TRANSFERENCIA (ATS/MTS) - AUTOMÁTICA');
                        setStep('FORMULARIO_POTENCIA_GEN');
                      }}
                      className="p-4 rounded-xl border border-slate-800 hover:border-amber-500 bg-slate-950/60 text-left hover:bg-amber-500/5 transition-all cursor-pointer"
                    >
                      <span className="text-xl block mb-1">🔄</span>
                      <span className="font-bold text-xs text-slate-200 block">Transferencia (ATS/MTS) - Auto</span>
                      <span className="text-[9px] text-slate-500">Conmutación Automática (ATS)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRotulo('TRANSFERENCIA (ATS/MTS) - MANUAL');
                        setStep('FORMULARIO_POTENCIA_GEN');
                      }}
                      className="p-4 rounded-xl border border-slate-800 hover:border-amber-500 bg-slate-950/60 text-left hover:bg-amber-500/5 transition-all cursor-pointer"
                    >
                      <span className="text-xl block mb-1">🔀</span>
                      <span className="font-bold text-xs text-slate-200 block">Transferencia (ATS/MTS) - Manual</span>
                      <span className="text-[9px] text-slate-500">Conmutación Manual (MTS)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRotulo('TABLERO DE EMERGENCIA');
                        setStep('FORMULARIO_POTENCIA_GEN');
                      }}
                      className="p-4 rounded-xl border border-slate-800 hover:border-amber-500 bg-slate-950/60 text-left hover:bg-amber-500/5 transition-all cursor-pointer"
                    >
                      <span className="text-xl block mb-1">⚡</span>
                      <span className="font-bold text-xs text-slate-200 block">Tablero Emergencia</span>
                      <span className="text-[9px] text-slate-500">Alimentación Directa</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setStep('VINCULAR_EXISTENTE')}
                      className="p-4 rounded-xl border border-slate-800 hover:border-amber-500 bg-slate-950/60 text-left hover:bg-amber-500/5 transition-all cursor-pointer"
                    >
                      <span className="text-xl block mb-1">🔗</span>
                      <span className="font-bold text-xs text-slate-200 block">Vincular Elemento Creado</span>
                      <span className="text-[9px] text-slate-500">Buscar en el proyecto</span>
                    </button>
                  </div>
                </>
              )}

              {step === 'FORMULARIO_POTENCIA_GEN' && (
                <div className="space-y-4">
                  <div className="bg-amber-500/10 border border-amber-500/30 p-3 rounded-lg flex items-center gap-2">
                    <Radio className="w-5 h-5 text-amber-400" />
                    <span className="text-xs font-bold text-amber-300">Parámetros del Generador / Respaldo</span>
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <label className="block text-slate-400 font-bold mb-1">Capacidad Breaker Generador</label>
                      <input
                        type="text"
                        value={breakerAmp}
                        onChange={(e) => setBreakerAmp(e.target.value)}
                        placeholder="Ej. 800 A"
                        className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 font-bold mb-1">Conductor de Fuerza Respaldo</label>
                      <input
                        type="text"
                        value={conductor}
                        onChange={(e) => setConductor(e.target.value)}
                        placeholder="Ej. 2(3x500 MCM)"
                        className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 font-bold mb-1">Señal Arranque Cableada</label>
                      <CustomCombobox
                        value={senalArranque}
                        onChange={(val) => setSenalArranque(val)}
                        category="senal_arranque"
                        defaultOptions={['Sí - Cableado 24VDC', 'Sí - Modbus/Comms', 'No - Arranque Manual']}
                        inputClassName="min-h-[36px]"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 font-bold mb-1">Potencia Respaldo (kVA/kW)</label>
                      <input
                        type="text"
                        value={potenciaKvaKw}
                        onChange={(e) => setPotenciaKvaKw(e.target.value)}
                        placeholder="Ej. 580 kVA / 460 kW"
                        className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-white"
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSaveEquipment(rotulo || 'SALIDA PLANTA GENERACIÓN', 'GENERADOR')}
                    className="w-full py-3 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black rounded-xl text-sm transition-colors cursor-pointer mt-4"
                  >
                    Guardar Configuración Generador
                  </button>
                </div>
              )}
            </div>
          )}

          {/* ============================================================== */}
          {/* FLOW TRANSFERENCIA (ATS) */}
          {/* ============================================================== */}
          {!isTablero && tipoOrigen === 'TRANSFER' && (
            <div className="space-y-6">
              {(step === 'PREGUNTA_FUENTE_ATS1' || step === 'PREGUNTA_FUENTE_ATS2' || step === 'PREGUNTA_DESTINO_ATS') && (
                <>
                  <div className="text-center">
                    <ShieldCheck className="w-12 h-12 text-amber-500 mx-auto mb-2" />
                    <h4 className="text-base font-bold text-slate-100">
                      Configuración de Conexión de Transferencia (ATS/MTS)
                    </h4>
                    <p className="text-xs text-slate-400">Selecciona la fuente o carga a configurar en el conmutador.</p>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setRotulo('FUENTE 1 - RED PRINCIPAL');
                        setStep('FORMULARIO_POTENCIA_ATS');
                      }}
                      className="p-4 rounded-xl border border-slate-800 hover:border-amber-500 bg-slate-950/60 text-left hover:bg-amber-500/5 transition-all cursor-pointer"
                    >
                      <span className="text-xl block mb-1">⚡</span>
                      <span className="font-bold text-xs text-slate-200 block">Fuente 1 (Red Normal)</span>
                      <span className="text-[9px] text-slate-500">Transformador / Subestación</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRotulo('FUENTE 2 - GENERADOR RESPALDO');
                        setStep('FORMULARIO_POTENCIA_ATS');
                      }}
                      className="p-4 rounded-xl border border-slate-800 hover:border-amber-500 bg-slate-950/60 text-left hover:bg-amber-500/5 transition-all cursor-pointer"
                    >
                      <span className="text-xl block mb-1">📻</span>
                      <span className="font-bold text-xs text-slate-200 block">Fuente 2 (Emergencia)</span>
                      <span className="text-[9px] text-slate-500">Planta Eléctrica</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRotulo('SALIDA A CARGAS RESPALDADAS');
                        setStep('FORMULARIO_POTENCIA_ATS_SALIDA');
                      }}
                      className="p-4 rounded-xl border border-slate-800 hover:border-amber-500 bg-slate-950/60 text-left hover:bg-amber-500/5 transition-all cursor-pointer"
                    >
                      <span className="text-xl block mb-1">🏢</span>
                      <span className="font-bold text-xs text-slate-200 block">Salida a Cargas</span>
                      <span className="text-[9px] text-slate-500">Tablero Principal / CCM</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setStep('VINCULAR_EXISTENTE')}
                      className="p-4 rounded-xl border border-slate-800 hover:border-amber-500 bg-slate-950/60 text-left hover:bg-amber-500/5 transition-all cursor-pointer"
                    >
                      <span className="text-xl block mb-1">🔗</span>
                      <span className="font-bold text-xs text-slate-200 block">Vincular Elemento Creado</span>
                      <span className="text-[9px] text-slate-500">Buscar en el proyecto</span>
                    </button>
                  </div>
                </>
              )}

              {step === 'FORMULARIO_POTENCIA_ATS' && (
                <div className="space-y-4">
                  <div className="bg-amber-500/10 border border-amber-500/30 p-3 rounded-lg flex items-center gap-2">
                    <ShieldCheck className="w-5 h-5 text-amber-400" />
                    <span className="text-xs font-bold text-amber-300">Parámetros de Fuente ATS</span>
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <label className="block text-slate-400 font-bold mb-1">Conductor de Acometida</label>
                      <input
                        type="text"
                        value={conductor}
                        onChange={(e) => setConductor(e.target.value)}
                        placeholder="Ej. 3x500 MCM"
                        className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 font-bold mb-1">Tipo de Conmutador</label>
                      <CustomCombobox
                        value={tipoConmutador}
                        onChange={(val) => setTipoConmutador(val)}
                        category="tipo_conmutador"
                        defaultOptions={['Motorizado Interlocked', 'Contactores Mecánicos', 'Estático STS']}
                        inputClassName="min-h-[36px]"
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSaveEquipment(rotulo || 'FUENTE ATS', 'TRANSFER')}
                    className="w-full py-3 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black rounded-xl text-sm transition-colors cursor-pointer mt-4"
                  >
                    Guardar Fuente ATS
                  </button>
                </div>
              )}

              {step === 'FORMULARIO_POTENCIA_ATS_SALIDA' && (
                <div className="space-y-4">
                  <div className="bg-amber-500/10 border border-amber-500/30 p-3 rounded-lg flex items-center gap-2">
                    <ShieldCheck className="w-5 h-5 text-amber-400" />
                    <span className="text-xs font-bold text-amber-300">Parámetros de Salida / Cargas ATS</span>
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <label className="block text-slate-400 font-bold mb-1">Corriente Nominal ATS</label>
                      <input
                        type="text"
                        value={breakerAmp}
                        onChange={(e) => setBreakerAmp(e.target.value)}
                        placeholder="Ej. 1600 A"
                        className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 font-bold mb-1">Enclavamiento Verificado</label>
                      <CustomCombobox
                        value={pararrayos}
                        onChange={(val) => setPararrayos(val)}
                        category="enclavamiento_ats"
                        defaultOptions={['Mecánico y Eléctrico', 'Solo Eléctrico', 'Pendiente']}
                        inputClassName="min-h-[36px]"
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSaveEquipment(rotulo || 'SALIDA ATS A CARGAS', 'TABLERO')}
                    className="w-full py-3 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black rounded-xl text-sm transition-colors cursor-pointer mt-4"
                  >
                    Guardar Salida ATS
                  </button>
                </div>
              )}
            </div>
          )}

          {/* ============================================================== */}
          {/* FLOW CCM (CENTRO CONTROL DE MOTORES) */}
          {/* ============================================================== */}
          {!isTablero && tipoOrigen === 'CCM' && (step === 'PREGUNTA_CARGA_CCM' || step === 'FORMULARIO_GAVETA_CCM') && (
            <div className="space-y-6">
              {step === 'PREGUNTA_CARGA_CCM' && (
                <>
                  <div className="text-center">
                    <Layers className="w-12 h-12 text-amber-500 mx-auto mb-2" />
                    <h4 className="text-base font-bold text-slate-100">
                      ¿Qué tipo de carga industrial acciona esta Gaveta / Bucket?
                    </h4>
                    <p className="text-xs text-slate-400">Selecciona el uso del motor o carga alimentada.</p>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setRotulo('BOMBA DE AGUAPOTABLE / PROCESO');
                        setStep('FORMULARIO_GAVETA_CCM');
                      }}
                      className="p-4 rounded-xl border border-slate-800 hover:border-amber-500 bg-slate-950/60 text-left hover:bg-amber-500/5 transition-all cursor-pointer"
                    >
                      <span className="text-xl block mb-1">🚰</span>
                      <span className="font-bold text-xs text-slate-200 block">Bomba de Agua</span>
                      <span className="text-[9px] text-slate-500">Hidroneumático / Proceso</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRotulo('COMPRESOR DE AIRE');
                        setStep('FORMULARIO_GAVETA_CCM');
                      }}
                      className="p-4 rounded-xl border border-slate-800 hover:border-amber-500 bg-slate-950/60 text-left hover:bg-amber-500/5 transition-all cursor-pointer"
                    >
                      <span className="text-xl block mb-1">🌀</span>
                      <span className="font-bold text-xs text-slate-200 block">Compresor</span>
                      <span className="text-[9px] text-slate-500">Neumático / Frío</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRotulo('EXTRACTOR / VENTILACIÓN');
                        setStep('FORMULARIO_GAVETA_CCM');
                      }}
                      className="p-4 rounded-xl border border-slate-800 hover:border-amber-500 bg-slate-950/60 text-left hover:bg-amber-500/5 transition-all cursor-pointer"
                    >
                      <span className="text-xl block mb-1">💨</span>
                      <span className="font-bold text-xs text-slate-200 block">Extractor / Ventilación</span>
                      <span className="text-[9px] text-slate-500">Tiro Forzado</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRotulo('BANDA TRANSPORTADORA');
                        setStep('FORMULARIO_GAVETA_CCM');
                      }}
                      className="p-4 rounded-xl border border-slate-800 hover:border-amber-500 bg-slate-950/60 text-left hover:bg-amber-500/5 transition-all cursor-pointer"
                    >
                      <span className="text-xl block mb-1">⚙️</span>
                      <span className="font-bold text-xs text-slate-200 block">Banda / Agitador</span>
                      <span className="text-[9px] text-slate-500">Proceso Continuo</span>
                    </button>
                  </div>
                </>
              )}

              {step === 'FORMULARIO_GAVETA_CCM' && (
                <div className="space-y-4">
                  <div className="bg-amber-500/10 border border-amber-500/30 p-3 rounded-lg flex items-center gap-2">
                    <Layers className="w-5 h-5 text-amber-400" />
                    <span className="text-xs font-bold text-amber-300">Ficha Técnica de Gaveta CCM</span>
                  </div>
                  <div className="space-y-3 text-xs">
                    <div>
                      <label className="block text-slate-400 font-bold mb-1">Tag / Nombre del Equipo</label>
                      <input
                        type="text"
                        value={rotulo}
                        onChange={(e) => setRotulo(e.target.value)}
                        placeholder="Ej. Bomba de Agua 1"
                        className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-white"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-slate-400 font-bold mb-1">Esquema de Arranque</label>
                        <CustomCombobox
                          value={esquemaArranque}
                          onChange={(val) => setEsquemaArranque(val)}
                          category="esquema_arranque"
                          defaultOptions={[
                            'Directo (DOL)',
                            'Estrella-Triángulo',
                            'Variador de Frecuencia (VFD)',
                            'Arrancador Suave (Soft Starter)'
                          ]}
                          inputClassName="min-h-[36px]"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-400 font-bold mb-1">Potencia Motor (HP/kW)</label>
                        <input
                          type="text"
                          value={hpKw}
                          onChange={(e) => setHpKw(e.target.value)}
                          placeholder="Ej. 25 HP"
                          className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-white"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-slate-400 font-bold mb-1">Protección / Guardamotor</label>
                        <input
                          type="text"
                          value={proteccion}
                          onChange={(e) => setProteccion(e.target.value)}
                          placeholder="Ej. Guardamotor 32A"
                          className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-400 font-bold mb-1">Red / Comms Control</label>
                        <input
                          type="text"
                          value={redComms}
                          onChange={(e) => setRedComms(e.target.value)}
                          placeholder="Ej. Modbus RTU / Ethernet"
                          className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-white"
                        />
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSaveEquipment(rotulo || 'GAVETA MOTOR', 'ARTEFACTO', { esquemaArranque, hpKw, proteccion, redComms })}
                    className="w-full py-3 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black rounded-xl text-sm transition-colors cursor-pointer mt-4"
                  >
                    Guardar Ficha Gaveta CCM
                  </button>
                </div>
              )}
            </div>
          )}

          {/* ============================================================== */}
          {/* FLOW PUNTO MEDICIÓN */}
          {/* ============================================================== */}
          {!isTablero && tipoOrigen === 'PUNTO_MEDICION' && (step === 'PREGUNTA_ORIGEN_MEDICION' || step === 'FORMULARIO_MEDICION') && (
            <div className="space-y-4">
              <div className="bg-amber-500/10 border border-amber-500/30 p-3 rounded-lg flex items-center gap-2">
                <Gauge className="w-5 h-5 text-amber-400" />
                <span className="text-xs font-bold text-amber-300">Configuración Acometida Medida</span>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Relación TCs (Corriente)</label>
                  <input
                    type="text"
                    value={relacionTc}
                    onChange={(e) => setRelacionTc(e.target.value)}
                    placeholder="Ej. 800/5A"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Relación TPs (Tensión)</label>
                  <input
                    type="text"
                    value={relacionTp}
                    onChange={(e) => setRelacionTp(e.target.value)}
                    placeholder="Ej. 13800/120V o N/A"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-white font-mono"
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleSaveEquipment('PUNTO DE CONEXIÓN PCC / ACOMETIDA', 'PUNTO_MEDICION', { relacionTc, relacionTp })}
                className="w-full py-3 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black rounded-xl text-sm transition-colors cursor-pointer mt-4"
              >
                Guardar Acometida Medición
              </button>
            </div>
          )}

          {/* ============================================================== */}
          {/* FLOW PUESTA A TIERRA */}
          {/* ============================================================== */}
          {!isTablero && tipoOrigen === 'PUESTA_TIERRA' && (
            <div className="space-y-4">
              <div className="bg-amber-500/10 border border-amber-500/30 p-3 rounded-lg flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-amber-400" />
                <span className="text-xs font-bold text-amber-300">Conexión a Malla de Puesta a Tierra</span>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Conductor de Tierra</label>
                  <input
                    type="text"
                    value={conductor}
                    onChange={(e) => setConductor(e.target.value)}
                    placeholder="Ej. 4/0 AWG Desnudo"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Resistencia Medida (Ω)</label>
                  <input
                    type="text"
                    value={resistenciaOhms}
                    onChange={(e) => setResistenciaOhms(e.target.value)}
                    placeholder="Ej. 2.5 Ω"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-white font-mono"
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleSaveEquipment('MALLA PUESTA A TIERRA', 'PUESTA_TIERRA', { resistenciaOhms })}
                className="w-full py-3 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black rounded-xl text-sm transition-colors cursor-pointer mt-4"
              >
                Guardar Conexión Tierra
              </button>
            </div>
          )}

          {/* ============================================================== */}
          {/* BUSCADOR DE ELEMENTOS EXISTENTES (COMPARTIDO) */}
          {/* ============================================================== */}
          {step === 'VINCULAR_EXISTENTE' && (
            <div className="space-y-4">
              {isTablero ? (
                renderElementosVinculadosSection()
              ) : (
                <>
                  {renderUniversalElementSelector()}

                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                      <label className="block text-xs font-bold text-slate-300">
                        {isMultiSelect ? 'O Buscar Elemento(s) en el Proyecto' : 'O Buscar por Texto / ID en el Proyecto'}
                      </label>
                      {resolvedProyectoId && (
                        <button
                          type="button"
                          onClick={() => setShowCreatePendingModal(true)}
                          className="px-3 py-1.5 rounded-xl bg-orange-500/20 hover:bg-orange-500/30 border border-orange-500/50 text-orange-300 hover:text-orange-200 text-[11px] font-bold flex items-center gap-1.5 transition-all cursor-pointer active:scale-95"
                        >
                          <PlusCircle className="w-3.5 h-3.5" />
                          <span>+ Crear equipo pendiente</span>
                        </button>
                      )}
                    </div>
                    {isMultiSelect && (
                      <p className="text-[11px] text-amber-400 font-semibold mb-2">
                        ✓ Puedes seleccionar varios elementos alimentados por esta acometida secundaria.
                      </p>
                    )}
                    <div className="relative">
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => {
                          setSearchQuery(e.target.value);
                          if (!isMultiSelect) setSelectedLink(null);
                        }}
                        placeholder="Buscar por ID simple (med-1, tra-1, tab-2) o nombre..."
                        className="w-full pl-10 pr-4 py-2 border border-slate-700 rounded-lg bg-slate-950 text-white focus:ring-2 focus:ring-amber-500 focus:outline-none text-sm"
                      />
                      <Search className="w-5 h-5 absolute left-3 top-2.5 text-slate-500" />
                    </div>
                  </div>

                  <div className="border border-slate-800 rounded-lg max-h-48 overflow-y-auto divide-y divide-slate-800 bg-slate-950">
                    {filteredElements.length > 0 ? (
                      filteredElements.map((el) => {
                        const isSelected = isMultiSelect
                          ? selectedLinks.some(item => item.id === el.id)
                          : selectedLink?.id === el.id || selectedElementoDestinoId === el.id;

                        return (
                          <button
                            key={el.id}
                            type="button"
                            onClick={() => {
                              if (isMultiSelect) {
                                if (selectedLinks.some(item => item.id === el.id)) {
                                  setSelectedLinks(selectedLinks.filter(item => item.id !== el.id));
                                } else {
                                  setSelectedLinks([...selectedLinks, el]);
                                }
                              } else {
                                setSelectedLink(el);
                                setSelectedElementoDestinoId(el.id);
                                setSelectedTipoElementoDestino(el.tipo || el.tipoElemento || 'TABLERO');
                                setSearchQuery(cleanElementName(el.nombre, el.id, el.simpleCode));
                              }
                            }}
                            className={`w-full text-left px-4 py-2.5 text-sm hover:bg-slate-900 flex justify-between items-center transition-colors cursor-pointer ${
                              isSelected ? 'bg-amber-500/10 hover:bg-amber-500/15' : ''
                            }`}
                          >
                            <div className="flex items-center gap-3">
                              {isMultiSelect && (
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  onChange={() => {}}
                                  className="w-4 h-4 accent-amber-500 rounded cursor-pointer"
                                />
                              )}
                              <div>
                                <p className="font-semibold text-slate-200">{cleanElementName(el.nombre, el.id, el.simpleCode)}</p>
                                <p className="text-[10px] text-amber-500 font-mono">
                                  <span className="lowercase">{el.simpleCode}</span>
                                  {el.tipo || el.tipoElemento ? ` • [${el.tipo || el.tipoElemento}]` : ''}
                                </p>
                              </div>
                            </div>
                            {isSelected && <Check className="w-4 h-4 text-amber-500" />}
                          </button>
                        );
                      })
                    ) : (
                      <div className="p-4 text-center text-xs text-slate-400">
                        No se encontraron elementos con ese nombre.
                      </div>
                    )}
                  </div>
                </>
              )}

              {/* Parámetros Eléctricos del Alimentador */}
              <div className="bg-slate-950/80 p-3.5 border border-slate-800 rounded-xl space-y-3 font-sans">
                <span className="text-[10px] font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5 text-amber-500" /> Parámetros del Alimentador
                </span>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-300 mb-1">Breaker (Amperaje)</label>
                    <CustomCombobox
                      value={breakerAmp}
                      onChange={(val) => setBreakerAmp(val)}
                      category="breaker_amperios"
                      defaultOptions={AMP_OPTIONS}
                      placeholder="Ej. 60 A, 100 A, 225 A..."
                      inputClassName="min-h-[34px]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-300 mb-1">Conductor (Calibre)</label>
                    <CustomCombobox
                      value={conductor}
                      onChange={(val) => setConductor(val)}
                      category="conductores"
                      defaultOptions={COND_OPTIONS}
                      placeholder="Ej. 4 AWG, 2/0..."
                      inputClassName="min-h-[34px]"
                    />
                  </div>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-800 flex justify-between gap-3">
                {isTablero && (
                  <button
                    type="button"
                    onClick={() => setStep('FORMULARIO_ARTEFACTO')}
                    className="px-4 py-2.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-750 text-slate-300 font-semibold text-xs transition-colors cursor-pointer"
                  >
                    Volver a Ficha
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleSaveVinculo()}
                  disabled={(isTablero
                    ? (elementosConectados.filter((i) => i && !i.esArtefacto).length === 0 && !selectedLink && !selectedElementoDestinoId)
                    : (isMultiSelect ? selectedLinks.length === 0 : (!selectedLink && !selectedElementoDestinoId))) || (isTablero && !validation.isValid)}
                  className="px-6 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 font-black text-sm shadow-md transition-colors flex-1 cursor-pointer"
                >
                  {isTablero && !validation.isValid
                    ? 'Resolver Conflicto de Polos para Guardar'
                    : isTablero
                    ? `Vincular ${elementosConectados.filter((i) => i && !i.esArtefacto).length || 1} Elemento(s) y Guardar`
                    : isMultiSelect
                    ? `Vincular ${selectedLinks.length} Elemento${selectedLinks.length === 1 ? '' : 's'} y Guardar`
                    : 'Vincular y Guardar'}
                </button>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* FLUJO B: SÍ ALIMENTA A OTRO ELEMENTO Y NO ESTÁ CREADO */}
          {/* ============================================================== */}
          {alimentaOtro && step === 'ALIMENTAR_POR_CREAR' && (
            <div className="space-y-5 animate-in fade-in duration-200">
              {/* Sección exclusiva para ingresar el nombre del nuevo panel eléctrico o sub-elemento */}
              <div className="bg-slate-950/80 p-4 border border-slate-800 rounded-xl space-y-3">
                <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
                  <span className="text-xs font-bold text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
                    <PlusCircle className="w-4 h-4 text-amber-500" />
                    Nuevo Sub-Elemento por Crear
                  </span>
                  <span className="text-[10px] font-mono text-amber-400 bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 rounded">
                    PENDIENTE
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">
                    Nombre del Nuevo Tablero / Sub-Elemento
                  </label>
                  <input
                    type="text"
                    value={provisionalCustomName}
                    onChange={(e) => {
                      const v = e.target.value;
                      setProvisionalCustomName(v);
                      setNombreArtefacto(v);
                      setRotulo(v);
                    }}
                    placeholder="Ej. SUB-TABLERO PISO 2, TABLERO BOMBAS..."
                    className="w-full px-3 py-2 text-sm border border-amber-500/40 rounded-lg bg-slate-900 text-white focus:ring-2 focus:ring-amber-500 focus:outline-none font-medium"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">
                    Tipo de Sub-Elemento
                  </label>
                  <CustomCombobox
                    value={provisionalTipo}
                    onChange={(val) => setProvisionalTipo(val)}
                    allowCustom={false}
                    options={[
                      { value: 'TABLERO', label: '🏢 Sub-Tablero / Panel Eléctrico' },
                      { value: 'TRANSFER', label: '🔄 Transferencia (ATS/MTS)' },
                      { value: 'CCM', label: '⚙️ Centro de Control de Motores (CCM)' },
                      { value: 'GENERADOR', label: '⚡ Generador / Planta Eléctrica' },
                      { value: 'TRANSFORMADOR', label: '🔌 Transformador de Potencia' },
                      { value: 'SUBESTACION', label: '🏛️ Subestación Eléctrica' },
                      { value: 'PUNTO_MEDICION', label: '📊 Punto de Medición / Analizador' }
                    ]}
                    inputClassName="min-h-[38px] font-sans"
                  />
                </div>
              </div>

              {/* Opción interactiva de confirmación */}
              <div className="space-y-4 text-center p-4 bg-slate-950/40 rounded-2xl border border-slate-800">
                <div className="w-16 h-16 bg-amber-500/10 rounded-full flex items-center justify-center mx-auto border border-amber-500/30">
                  <PlusCircle className="w-10 h-10 text-amber-500" />
                </div>
                <div>
                  <h4 className="text-base font-bold text-slate-100">
                    ¿Agregar a la Lista de Elementos por Crear?
                  </h4>
                  <p className="text-xs text-slate-400 mt-2 px-4 leading-relaxed">
                    Al confirmar, se registrará una tarea pendiente para crear este nuevo Sub-Elemento en el proyecto.
                  </p>
                </div>
                <div className="pt-3 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={handleSavePorCrear}
                    disabled={isTablero && !validation.isValid}
                    className="px-6 py-3 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 font-black text-sm shadow-md transition-colors w-full cursor-pointer active:scale-[0.98]"
                  >
                    {isTablero && !validation.isValid ? 'Resolver Conflicto de Polos' : 'Agregar a la Lista de Pendientes'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* FLUJO A: NO ALIMENTA A OTRO ELEMENTO (CARGA DIRECTA / RESERVA ESTÁNDAR) */}
          {/* ============================================================== */}
          {isTablero && (!alimentaOtro || step === 'ROTULAR_Y_FOTO') && step === 'ROTULAR_Y_FOTO' && (
            <div className="space-y-5 animate-in fade-in duration-200">
              
              {/* Tarjeta de Resaltado Visual para Estado de Reserva */}
              {estado === 'RESERVA' ? (
                <div className="p-3.5 bg-gradient-to-r from-amber-500/15 via-amber-500/10 to-transparent border border-amber-500/30 rounded-xl flex items-center justify-between gap-3 text-amber-300 shadow-sm">
                  <div className="flex items-center gap-2.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-pulse shrink-0"></span>
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 text-amber-400" /> Circuito Marcado como Reserva
                      </p>
                      <p className="text-[10px] text-slate-400 mt-0.5">
                        Polo(s) <span className="font-mono text-amber-300 font-bold">[{validation.requiredPoles.join(', ')}]</span> configurado(s) como reserva sin carga asignada.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setEstado('ACTIVO');
                      if (rotulo === 'RESERVA') setRotulo('');
                    }}
                    className="px-2.5 py-1 text-[10px] font-bold bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white rounded-lg border border-slate-700 transition cursor-pointer shrink-0"
                  >
                    Cambiar a Activo
                  </button>
                </div>
              ) : (
                <div className="flex items-center justify-between p-3 bg-slate-950/60 border border-slate-800 rounded-xl gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-sm">⚡</span>
                    <span className="text-xs text-slate-300 font-medium">¿Deseas bloquear esta salida como reserva?</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setEstado('RESERVA');
                      setRotulo('RESERVA');
                      setNombreArtefacto('RESERVA');
                      setBreakerAmp('');
                      setDescArtefacto('');
                      setPotenciaWatts('');
                    }}
                    className="px-3 py-1.5 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shrink-0 shadow-sm"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
                    Marcar como Reserva
                  </button>
                </div>
              )}

              {/* Rótulo / Descripción */}
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">
                  Rótulo del Circuito / Descripción
                </label>
                <input
                  type="text"
                  value={rotulo}
                  onChange={(e) => setRotulo(e.target.value)}
                  placeholder="Ej. RESERVA, VACÍO, ILUMINACIÓN, TOMACORRIENTES..."
                  className="w-full px-3 py-2 text-sm border border-slate-700 rounded-lg bg-slate-950 text-white focus:ring-2 focus:ring-amber-500 focus:outline-none"
                />
              </div>

              {/* Conductor (Calibre opcional) */}
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">
                  Conductor (Calibre opcional)
                </label>
                <CustomCombobox
                  value={conductor}
                  onChange={(val) => setConductor(val)}
                  category="conductores"
                  defaultOptions={COND_OPTIONS}
                  placeholder="Ej. 12 AWG, 10 AWG, 4/0..."
                />
              </div>

              {/* Fotografía de Evidencia */}
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-2">
                  Fotografía de Evidencia / Circuito
                </label>
                <DualPhotoUploader
                  value={fotoUrl}
                  onChange={(val) => setFotoUrl(val)}
                  label="Fotografía del Circuito o Breaker"
                />
              </div>

              {/* Botón de Guardar */}
              <div className="pt-4 border-t border-slate-800 flex justify-end">
                <button
                  type="button"
                  onClick={handleSaveRotuloFoto}
                  disabled={isTablero && !validation.isValid}
                  className={`px-6 py-2.5 rounded-lg disabled:opacity-40 disabled:cursor-not-allowed font-black text-sm shadow-md transition-all w-full cursor-pointer flex items-center justify-center gap-2 ${
                    estado === 'RESERVA'
                      ? 'bg-gradient-to-r from-amber-500 to-amber-400 hover:from-amber-400 hover:to-amber-300 text-slate-950 ring-2 ring-amber-500/40 shadow-amber-500/20'
                      : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                  }`}
                >
                  {isTablero && !validation.isValid
                    ? 'Resolver Conflicto de Polos para Guardar'
                    : estado === 'RESERVA'
                    ? 'Guardar como Reserva'
                    : 'Guardar Cambios'}
                </button>
              </div>
            </div>
          )}

        </div>
      </div>

      {resolvedProyectoId && (() => {
        const calcPoles = validation?.requiredPoles || getPolesArray(posicionPolo, numPolos);
        const polesLabel = calcPoles.length > 1
          ? `Polos ${calcPoles.join(' y ')}`
          : `Polo ${calcPoles[0] || posicionPolo}`;
        const defaultSuggested = searchQuery.trim()
          ? searchQuery.trim().toUpperCase()
          : (isTablero
              ? `Equipo ${polesLabel}`
              : tipoOrigen === 'CCM'
                ? `Carga Gaveta ${circuitData?.id || ''}`.trim()
                : `Carga Salida ${tipoOrigen || 'Equipo'}`);

        const isEntrada = modo === 'ENTRADA' || modo === 'PRIMARIA' || modo === 'ENTRADA_1' || modo === 'ENTRADA_2';
        const resolvedParent = !isEntrada && parentElement?.id
          ? { id: parentElement.id, nombre: parentElement.nombre || 'EQUIPO ACTUAL' }
          : null;

        return (
          <ModalCrearElementoPendiente
            isOpen={showCreatePendingModal}
            onClose={() => setShowCreatePendingModal(false)}
            empresaId={parentElement?.empresaId || null}
            proyectoId={resolvedProyectoId}
            suggestedName={defaultSuggested}
            defaultTipo="TABLERO"
            contextLabel={
              isTablero
                ? `Carga en ${polesLabel}${parentElement?.nombre ? ` de ${parentElement.nombre}` : ''}`
                : `${isEntrada ? 'Alimentador' : 'Salida'} de ${parentElement?.nombre || tipoOrigen}`
            }
            alimentadoPorPredefinido={resolvedParent}
            onCreated={(nuevoElemento) => {
              const tipo = nuevoElemento.tipoElemento || 'TABLERO';
              const simpleCode = nuevoElemento.codigo || getSimpleElementCode(nuevoElemento, tipo);
              const wrapped = {
                ...nuevoElemento,
                tipo,
                tipoElemento: tipo,
                simpleCode
              };
              setExtraCreatedElements((prev) => [...prev, wrapped]);
              setElementosConectados((prev) => {
                if (prev.some((x) => !x.esArtefacto && String(x.id) === String(wrapped.id))) return prev;
                return [
                  ...prev,
                  {
                    id: wrapped.id,
                    nombre: cleanElementName(wrapped.nombre, wrapped.id, simpleCode),
                    codigo: simpleCode,
                    tipo,
                    esArtefacto: false
                  }
                ];
              });
              if (isMultiSelect) {
                setSelectedLinks((prev) =>
                  prev.some((x) => String(x.id) === String(wrapped.id)) ? prev : [...prev, wrapped]
                );
              } else {
                setSelectedLink(wrapped);
                setSelectedElementoDestinoId(wrapped.id);
                setSelectedTipoElementoDestino(tipo);
                setSelectorValue(wrapped.id);
                setSearchQuery(cleanElementName(wrapped.nombre, wrapped.id, simpleCode));
              }
            }}
          />
        );
      })()}
    </div>
  );
};

export default ModalEdicionCircuito;
