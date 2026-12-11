import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Zap,
  Plus,
  Minus,
  Trash2,
  Save,
  ChevronDown,
  ChevronUp,
  BatteryCharging,
  Database,
  CheckCircle2,
  CloudOff,
  Loader2,
  Settings,
  Layers
} from 'lucide-react';
import useStore from '../store/useStore';
import { useConfirm } from '../context/ConfirmContext';
import { calcularCensoCarga } from '../utils/calculoCensoCarga';
import { resolveCatalogoArtefactos, buildCatalogoArtefactosOptions } from '../utils/universalLists';
import CustomCombobox from './CustomCombobox';
import ModalCatalogoCenso from './ModalCatalogoCenso';

const PERFIL_PRESETS = {
  RESIDENCIAL: { factorPotencia: 0.9, factorDemanda: 0.7, diasMes: 30, divisorKwhKva: 300 },
  COMERCIAL: { factorPotencia: 0.9, factorDemanda: 0.6, diasMes: 30, divisorKwhKva: 300 },
  INDUSTRIAL: { factorPotencia: 0.85, factorDemanda: 0.8, diasMes: 30, divisorKwhKva: 300 }
};

const CATEGORIA_PILLS = [
  { id: 'TODAS', label: 'Todos' },
  { id: 'Climatización y Ventilación', label: 'Climatización' },
  { id: 'Iluminación y Avisos', label: 'Iluminación' },
  { id: 'Refrigeración', label: 'Refrigeración' },
  { id: 'Cocina y Alimentos', label: 'Cocina' },
  { id: 'Motores, Bombas y Herramientas', label: 'Motores' },
  { id: 'Oficina, Cómputo y Comercio', label: 'Oficina' },
  { id: 'Equipos Médicos y Odontológicos', label: 'Médicos' },
  { id: 'Lavandería, Hogar y Cuidado Personal', label: 'Lavandería' },
  { id: 'Audio, Video y Electrónica', label: 'Audio/Video' }
];

export default function CensoCargaComponent({ censoData, proyectoId, readOnly = false }) {
  const {
    catalogoArtefactos = [],
    fetchCatalogoArtefactos,
    createCatalogoArtefacto,
    updateCensoCarga,
    syncQueue = [],
    isSyncing,
    syncNow,
    showToast
  } = useStore();
  const { confirm } = useConfirm();

  const [localCenso, setLocalCenso] = useState(() => censoData || {});
  const hydratedIdRef = useRef(censoData?.id || null);
  const saveTimerRef = useRef(null);
  const [saveState, setSaveState] = useState('SAVED'); // 'SAVED' | 'SAVING' | 'PENDING'

  // UI collapsibles
  const [configOpen, setConfigOpen] = useState(false);
  const [bateriasOpen, setBateriasOpen] = useState(false);
  const [catalogoModalOpen, setCatalogoModalOpen] = useState(false);

  // Quick entry bar
  const [catFiltro, setCatFiltro] = useState('TODAS');
  const [areaFiltroTabla, setAreaFiltroTabla] = useState('TODAS');
  const [quickNombre, setQuickNombre] = useState('');
  const [quickSlug, setQuickSlug] = useState('');
  const [quickCategoria, setQuickCategoria] = useState('General');
  const [quickCantidad, setQuickCantidad] = useState(1);
  const [quickWatts, setQuickWatts] = useState('');
  const [quickHorasDia, setQuickHorasDia] = useState('8');
  const [quickDiasMes, setQuickDiasMes] = useState('');
  const [quickArea, setQuickArea] = useState('General');
  const [guardarEnCatalogo, setGuardarEnCatalogo] = useState(false);

  useEffect(() => {
    if (catalogoArtefactos.length === 0) {
      fetchCatalogoArtefactos?.();
    }
  }, [catalogoArtefactos.length, fetchCatalogoArtefactos]);

  useEffect(() => {
    if (!censoData?.id) return;
    const incomingSig = `${censoData.id}__${censoData.version || 0}__${censoData.updatedAt || ''}`;
    if (hydratedIdRef.current !== incomingSig && saveState !== 'SAVING') {
      hydratedIdRef.current = incomingSig;
      setLocalCenso(censoData);
      setSaveState('SAVED');
    }
  }, [censoData, saveState]);

  // Cálculos en tiempo real con useMemo
  const calculo = useMemo(() => calcularCensoCarga(localCenso), [localCenso]);

  // Sincronización con debounce de 800 ms
  const scheduleSave = (nextCenso) => {
    if (readOnly || !proyectoId || !nextCenso?.id) return;
    setSaveState('SAVING');
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);

    saveTimerRef.current = setTimeout(async () => {
      const resumenCalculado = calcularCensoCarga(nextCenso);
      updateCensoCarga(proyectoId, nextCenso.id, {
        ...nextCenso,
        resumenCalculado
      });
      if (typeof navigator !== 'undefined' && navigator.onLine) {
        try {
          await syncNow?.();
          setSaveState('SAVED');
        } catch {
          setSaveState('PENDING');
        }
      } else {
        setSaveState('PENDING');
      }
    }, 800);
  };

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, []);

  const handleExplicitSave = async () => {
    if (readOnly || !proyectoId || !localCenso?.id) return;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    setSaveState('SAVING');
    const resumenCalculado = calcularCensoCarga(localCenso);
    updateCensoCarga(proyectoId, localCenso.id, {
      ...localCenso,
      resumenCalculado
    });
    if (typeof navigator !== 'undefined' && navigator.onLine) {
      await syncNow?.();
      setSaveState('SAVED');
      showToast?.('Censo guardado en la nube', 'success');
    } else {
      setSaveState('PENDING');
      showToast?.('Guardado localmente (pendiente de conexión)', 'info');
    }
  };

  const updateLocal = (patch) => {
    setLocalCenso((prev) => {
      const next = { ...prev, ...patch };
      scheduleSave(next);
      return next;
    });
  };

  // Catálogo efectivo (BD + fallback local) y opciones universales agrupadas por categoría
  const catalogoEfectivo = useMemo(
    () => resolveCatalogoArtefactos(catalogoArtefactos),
    [catalogoArtefactos]
  );

  const catalogoOpciones = useMemo(
    () => buildCatalogoArtefactosOptions(catalogoArtefactos, catFiltro),
    [catalogoArtefactos, catFiltro]
  );

  const exactCatalogMatch = useMemo(() => {
    const q = quickNombre.trim().toLowerCase();
    if (!q) return null;
    return catalogoEfectivo.find((a) => String(a.nombre || '').trim().toLowerCase() === q) || null;
  }, [catalogoEfectivo, quickNombre]);

  const handleSelectCatalogItem = (val) => {
    setQuickNombre(val);
    const match = catalogoEfectivo.find(
      (a) => String(a.nombre || '').trim().toLowerCase() === String(val || '').trim().toLowerCase()
    );
    if (match) {
      setQuickSlug(match.slug || '');
      setQuickCategoria(match.categoria || 'General');
      setQuickWatts(String(match.watts ?? ''));
      setQuickHorasDia(String(match.horasDia ?? '1'));
      setGuardarEnCatalogo(false);
    } else {
      setQuickSlug('');
    }
  };

  const areasUsadas = useMemo(() => {
    const set = new Set(['General']);
    (localCenso.items || []).forEach((i) => {
      if (i?.area && String(i.area).trim()) set.add(String(i.area).trim());
    });
    return Array.from(set);
  }, [localCenso.items]);

  const handleAgregarItem = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (readOnly) return;

    const cleanNombre = quickNombre.trim();
    if (!cleanNombre) {
      showToast?.('Escribe o selecciona un artefacto', 'warning');
      return;
    }

    const cant = Math.max(1, Number(quickCantidad) || 1);
    const watts = Math.max(0, Number(quickWatts) || 0);
    const horasDia = Math.max(0, Number(quickHorasDia) || 0);
    const diasMesVal = Number(quickDiasMes) > 0 ? Number(quickDiasMes) : '';
    const areaVal = quickArea.trim() || 'General';

    if (guardarEnCatalogo && !exactCatalogMatch) {
      await createCatalogoArtefacto?.({
        nombre: cleanNombre,
        categoria: quickCategoria || 'General',
        perfil: localCenso.perfil || 'RESIDENCIAL',
        watts,
        horasDia: horasDia > 0 ? horasDia : 1
      });
    }

    const currentItems = Array.isArray(localCenso.items) ? localCenso.items : [];
    const dupIndex = currentItems.findIndex(
      (i) =>
        String(i.nombre || '').trim().toLowerCase() === cleanNombre.toLowerCase() &&
        String(i.area || 'General').trim().toLowerCase() === areaVal.toLowerCase() &&
        Number(i.watts) === watts &&
        Number(i.horasDia) === horasDia
    );

    if (dupIndex !== -1) {
      const merge = await confirm({
        title: 'Artefacto duplicado en la misma área',
        message: `"${cleanNombre}" ya existe en "${areaVal}" con ${watts} W y ${horasDia} h/día. ¿Sumar ${cant} unidad(es) a la fila existente?`,
        confirmText: 'Sí, Sumar Cantidad',
        cancelText: 'Agregar como Fila Aparte',
        type: 'info'
      });

      if (merge) {
        const nextItems = currentItems.map((item, idx) =>
          idx === dupIndex ? { ...item, cantidad: (Number(item.cantidad) || 0) + cant } : item
        );
        updateLocal({ items: nextItems });
        setQuickNombre('');
        setQuickCantidad(1);
        setQuickWatts('');
        setGuardarEnCatalogo(false);
        return;
      }
    }

    const nuevoItem = {
      id: `ci_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      catalogoSlug: quickSlug || exactCatalogMatch?.slug || '',
      nombre: cleanNombre,
      categoria: quickCategoria || exactCatalogMatch?.categoria || 'General',
      area: areaVal,
      cantidad: cant,
      watts,
      horasDia,
      diasMes: diasMesVal,
      incluirEnRespaldo: true
    };

    updateLocal({ items: [...currentItems, nuevoItem] });
    setQuickNombre('');
    setQuickSlug('');
    setQuickCantidad(1);
    setQuickWatts('');
    setGuardarEnCatalogo(false);
  };

  const handleUpdateItemField = (itemId, field, value) => {
    const nextItems = (localCenso.items || []).map((item) =>
      item.id === itemId ? { ...item, [field]: value } : item
    );
    updateLocal({ items: nextItems });
  };

  const handleDeleteItem = (itemId) => {
    const nextItems = (localCenso.items || []).filter((item) => item.id !== itemId);
    updateLocal({ items: nextItems });
  };

  const batConfig = localCenso.configBaterias || {
    activo: false,
    horasRespaldo: 4,
    profundidadDescarga: 0.5,
    factorTemperatura: 1.0,
    voltajeBanco: 48,
    modoCalculo: 'dod_real'
  };

  const updateBat = (patch) => {
    updateLocal({
      configBaterias: {
        ...batConfig,
        ...patch,
        activo: true
      }
    });
  };

  const hasPendingInQueue = syncQueue.some((q) => q?.id === localCenso.id && q?.tipo === 'CENSO_CARGA');

  const itemsVisibles = useMemo(() => {
    const calcMap = new Map(calculo.itemsCalculados.map((i) => [i.id, i]));
    return (localCenso.items || [])
      .filter((i) => areaFiltroTabla === 'TODAS' || (i.area || 'General') === areaFiltroTabla)
      .map((i) => calcMap.get(i.id) || i);
  }, [localCenso.items, calculo.itemsCalculados, areaFiltroTabla]);

  return (
    <div className="space-y-5">
      {/* Barra superior de estado y guardado */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-950/70 border border-slate-800/80 rounded-2xl px-4 py-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <Zap className="w-4 h-4 text-amber-400 shrink-0" />
          <span className="text-xs font-black text-slate-100 truncate">{localCenso.nombre || 'Censo de Carga'}</span>
          <span className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-[10px] font-mono font-bold text-amber-300 shrink-0">
            {localCenso.perfil || 'RESIDENCIAL'}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
              saveState === 'SAVING' || isSyncing
                ? 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                : saveState === 'PENDING' || hasPendingInQueue
                ? 'bg-orange-500/15 border-orange-500/40 text-orange-300'
                : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
            }`}
          >
            {saveState === 'SAVING' || isSyncing ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Guardando...
              </>
            ) : saveState === 'PENDING' || hasPendingInQueue ? (
              <>
                <CloudOff className="w-3.5 h-3.5" /> Pendiente offline
              </>
            ) : (
              <>
                <CheckCircle2 className="w-3.5 h-3.5" /> Guardado en nube
              </>
            )}
          </span>

          {!readOnly && (
            <button
              type="button"
              onClick={handleExplicitSave}
              className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs flex items-center gap-1.5 cursor-pointer shrink-0 shadow-sm"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Guardar Censo</span>
            </button>
          )}
        </div>
      </div>

      {/* BLOQUE A: KPIs en vivo */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <div className="bg-slate-950 border border-slate-800 rounded-2xl p-3.5 space-y-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Carga Instalada</span>
          <div className="text-lg font-black font-mono text-slate-100">{calculo.totalKw} kW</div>
          <div className="text-[11px] font-mono text-slate-400">
            {calculo.totalWatts.toLocaleString()} W · {calculo.totalUnidades} und.
          </div>
        </div>

        <div className="bg-slate-950 border border-slate-800 rounded-2xl p-3.5 space-y-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Consumo Diario</span>
          <div className="text-lg font-black font-mono text-sky-400">{calculo.totalKwhDia} kWh/día</div>
          <div className="text-[11px] font-mono text-slate-400">{calculo.totalEquipos} filas registradas</div>
        </div>

        <div className="bg-slate-950 border border-slate-800 rounded-2xl p-3.5 space-y-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Consumo Mensual</span>
          <div className="text-lg font-black font-mono text-emerald-400">{calculo.totalKwhMes} kWh/mes</div>
          <div className="text-[11px] font-mono text-slate-400">Base {calculo.diasMes} días/mes</div>
        </div>

        <div className="bg-slate-950 border border-slate-800 rounded-2xl p-3.5 space-y-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">kVA Censo / Consumo</span>
          <div className="text-base font-black font-mono text-slate-100">{calculo.kvaPorCenso} kVA</div>
          <div className="text-[11px] font-mono text-slate-400">Por consumo: {calculo.kvaPorConsumo} kVA</div>
        </div>

        <div className="col-span-2 sm:col-span-1 bg-amber-500/10 border border-amber-500/40 rounded-2xl p-3.5 space-y-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400 block">kVA a Contratar</span>
          <div className="text-xl font-black font-mono text-amber-300">{calculo.kvaAContratar} kVA</div>
          <div className="text-[11px] font-mono text-amber-200/80">
            {calculo.tensionNominal ? `I est: ${calculo.corrienteEstimadaA} A (${calculo.fases}F)` : `FD ${calculo.factorDemanda} · FP ${calculo.factorPotencia}`}
          </div>
        </div>
      </div>

      {/* BLOQUE B: Cabecera de Configuración (colapsable) */}
      <div className="bg-slate-950/70 border border-slate-800 rounded-2xl overflow-hidden">
        <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setConfigOpen((v) => !v)}
            className="flex items-center gap-2 text-xs font-bold text-slate-200 hover:text-amber-400 cursor-pointer"
          >
            <Settings className="w-4 h-4 text-amber-400" />
            <span>Parámetros del Censo (FP {calculo.factorPotencia} · FD {calculo.factorDemanda} · {calculo.diasMes} días/mes)</span>
            {configOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>

          {!readOnly && (
            <button
              type="button"
              onClick={() => setCatalogoModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-bold text-amber-300 cursor-pointer shrink-0"
            >
              <Database className="w-3.5 h-3.5" />
              <span>Gestionar Catálogo BD ({catalogoArtefactos.length})</span>
            </button>
          )}
        </div>

        {configOpen && (
          <div className="p-4 border-t border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Nombre del Censo</label>
              <input
                type="text"
                disabled={readOnly}
                value={localCenso.nombre || ''}
                onChange={(e) => updateLocal({ nombre: e.target.value })}
                className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-xs text-slate-100 outline-none focus:border-amber-500 min-h-[40px]"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Perfil Eléctrico</label>
              <CustomCombobox
                value={localCenso.perfil || 'RESIDENCIAL'}
                disabled={readOnly}
                allowCustom={false}
                options={[
                  { value: 'RESIDENCIAL', label: 'Residencial (FP 0.9 / FD 0.7)' },
                  { value: 'COMERCIAL', label: 'Comercial (FP 0.9 / FD 0.6)' },
                  { value: 'INDUSTRIAL', label: 'Industrial (FP 0.85 / FD 0.8)' }
                ]}
                onChange={(val) => {
                  const preset = PERFIL_PRESETS[val] || PERFIL_PRESETS.RESIDENCIAL;
                  updateLocal({ perfil: val, ...preset });
                }}
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Factor de Potencia (FP)</label>
              <input
                type="number"
                step="0.01"
                min="0.1"
                max="1"
                disabled={readOnly}
                value={localCenso.factorPotencia ?? 0.9}
                onChange={(e) => updateLocal({ factorPotencia: e.target.value })}
                className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-xs font-mono text-slate-100 outline-none focus:border-amber-500 min-h-[40px]"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Factor de Demanda (FD)</label>
              <input
                type="number"
                step="0.05"
                min="0.1"
                max="1.5"
                disabled={readOnly}
                value={localCenso.factorDemanda ?? 0.7}
                onChange={(e) => updateLocal({ factorDemanda: e.target.value })}
                className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-xs font-mono text-slate-100 outline-none focus:border-amber-500 min-h-[40px]"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Días / Mes Base</label>
              <input
                type="number"
                min="1"
                max="31"
                disabled={readOnly}
                value={localCenso.diasMes ?? 30}
                onChange={(e) => updateLocal({ diasMes: e.target.value })}
                className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-xs font-mono text-slate-100 outline-none focus:border-amber-500 min-h-[40px]"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Tensión Nominal (V)</label>
              <input
                type="number"
                min="0"
                step="any"
                disabled={readOnly}
                value={localCenso.tensionNominal ?? ''}
                onChange={(e) => updateLocal({ tensionNominal: e.target.value })}
                placeholder="Ej. 208, 240, 480"
                className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-xs font-mono text-slate-100 outline-none focus:border-amber-500 min-h-[40px]"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Fases</label>
              <CustomCombobox
                value={String(localCenso.fases ?? 2)}
                disabled={readOnly}
                allowCustom={false}
                options={[
                  { value: '1', label: '1F (Monofásico)' },
                  { value: '2', label: '2F (Bifásico)' },
                  { value: '3', label: '3F (Trifásico)' }
                ]}
                onChange={(val) => updateLocal({ fases: parseInt(val, 10) || 2 })}
              />
            </div>
          </div>
        )}
      </div>

      {/* BLOQUE C: Barra de Ingreso Rápido */}
      {!readOnly && (
        <form onSubmit={handleAgregarItem} className="bg-slate-950 border border-slate-800 rounded-2xl p-4 space-y-3 shadow-lg">
          {/* Píldoras de categoría */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
            {CATEGORIA_PILLS.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCatFiltro(cat.id)}
                className={`px-3 py-1 rounded-full text-[11px] font-bold whitespace-nowrap cursor-pointer transition-colors shrink-0 border ${
                  catFiltro === cat.id
                    ? 'bg-amber-500 text-slate-950 border-amber-400'
                    : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-700'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-end">
            {/* 1. Artefacto */}
            <div className="sm:col-span-2 lg:col-span-4">
              <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                Artefacto (Detección automática BD o libre)
              </label>
              <CustomCombobox
                value={quickNombre}
                onChange={handleSelectCatalogItem}
                category="censo_artefactos"
                allowCustom={true}
                sortMode="none"
                options={catalogoOpciones}
                placeholder="Ej. Aire 18, bombillo, horno..."
              />
            </div>

            {/* 2. Cantidad */}
            <div className="lg:col-span-2">
              <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Cantidad</label>
              <div className="flex items-center bg-slate-900 border border-slate-700 rounded-xl overflow-hidden min-h-[40px]">
                <button
                  type="button"
                  onClick={() => setQuickCantidad((c) => Math.max(1, (Number(c) || 1) - 1))}
                  className="px-2.5 py-2 text-slate-300 hover:bg-slate-800 hover:text-amber-400 cursor-pointer shrink-0"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <input
                  type="number"
                  min="1"
                  step="any"
                  value={quickCantidad}
                  onChange={(e) => setQuickCantidad(e.target.value)}
                  className="w-full text-center bg-transparent text-xs font-mono font-bold text-slate-100 outline-none"
                />
                <button
                  type="button"
                  onClick={() => setQuickCantidad((c) => (Number(c) || 0) + 1)}
                  className="px-2.5 py-2 text-slate-300 hover:bg-slate-800 hover:text-amber-400 cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* 3. Watts */}
            <div className="lg:col-span-1">
              <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Watts (W)</label>
              <input
                type="number"
                min="0"
                step="any"
                value={quickWatts}
                onChange={(e) => setQuickWatts(e.target.value)}
                placeholder="W"
                className="w-full px-2.5 py-2 bg-slate-900 border border-slate-700 focus:border-amber-500 rounded-xl text-xs font-mono text-amber-300 outline-none min-h-[40px]"
              />
            </div>

            {/* 4. Horas/día */}
            <div className="lg:col-span-1">
              <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Hrs/día</label>
              <input
                type="number"
                min="0"
                max="24"
                step="any"
                value={quickHorasDia}
                onChange={(e) => setQuickHorasDia(e.target.value)}
                className="w-full px-2.5 py-2 bg-slate-900 border border-slate-700 focus:border-amber-500 rounded-xl text-xs font-mono text-sky-300 outline-none min-h-[40px]"
              />
            </div>

            {/* 5. Días/mes */}
            <div className="lg:col-span-1">
              <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Días/mes</label>
              <input
                type="number"
                min="1"
                max="31"
                value={quickDiasMes}
                onChange={(e) => setQuickDiasMes(e.target.value)}
                placeholder={String(calculo.diasMes)}
                className="w-full px-2.5 py-2 bg-slate-900 border border-slate-700 focus:border-amber-500 rounded-xl text-xs font-mono text-slate-200 outline-none min-h-[40px]"
              />
            </div>

            {/* 6. Área */}
            <div className="lg:col-span-2">
              <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Área / Zona</label>
              <CustomCombobox
                value={quickArea}
                onChange={(val) => setQuickArea(val)}
                category="censo_areas"
                sortMode="alpha"
                defaultOptions={areasUsadas}
                placeholder="Ej. Recepción"
              />
            </div>

            {/* 7. Botón Agregar */}
            <div className="lg:col-span-1">
              <button
                type="submit"
                className="w-full px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs flex items-center justify-center gap-1 cursor-pointer min-h-[40px] shadow-md shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>Agregar</span>
              </button>
            </div>
          </div>

          {quickNombre.trim() && !exactCatalogMatch && (
            <label className="inline-flex items-center gap-2 text-[11px] text-amber-300 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={guardarEnCatalogo}
                onChange={(e) => setGuardarEnCatalogo(e.target.checked)}
                className="w-3.5 h-3.5 accent-amber-500 rounded cursor-pointer"
              />
              <span>Guardar "{quickNombre.trim()}" también en el catálogo BD para futuros censos</span>
            </label>
          )}
        </form>
      )}

      {/* BLOQUE D: Tabla de Artefactos + Resumen por Área */}
      <div className="bg-slate-950 border border-slate-800 rounded-2xl overflow-hidden shadow-lg">
        <div className="px-4 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-slate-900/50">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-amber-400" />
            <span className="text-xs font-black text-slate-100 uppercase tracking-wider">
              Equipos y Cargas ({itemsVisibles.length})
            </span>
          </div>
          {areasUsadas.length > 1 && (
            <div className="w-48">
              <CustomCombobox
                value={areaFiltroTabla}
                onChange={(val) => setAreaFiltroTabla(val)}
                allowCustom={false}
                options={[
                  { value: 'TODAS', label: 'Todas las áreas' },
                  ...areasUsadas.map((a) => ({ value: a, label: a }))
                ]}
                inputClassName="min-h-[34px] font-sans"
              />
            </div>
          )}
        </div>

        {itemsVisibles.length === 0 ? (
          <div className="p-10 text-center space-y-2 text-slate-400">
            <Zap className="w-8 h-8 text-amber-500/40 mx-auto" />
            <p className="text-xs font-bold text-slate-300">No hay artefactos agregados todavía</p>
            <p className="text-[11px] text-slate-500">
              Usa el buscador de arriba para detectar equipos de la base de datos o agregar cargas libres.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse min-w-[780px]">
              <thead className="bg-slate-900 text-[10px] uppercase tracking-wider text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="p-3">Artefacto / Área</th>
                  <th className="p-3 text-center w-28">Cant.</th>
                  <th className="p-3 text-center w-24">Watts c/u</th>
                  <th className="p-3 text-center w-24">Hrs/día</th>
                  <th className="p-3 text-right">Hrs/mes</th>
                  <th className="p-3 text-right">Carga (W)</th>
                  <th className="p-3 text-right">kWh/día</th>
                  <th className="p-3 text-right">kWh/mes</th>
                  {!readOnly && <th className="p-3 text-center w-14">Acción</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {itemsVisibles.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-900/40">
                    <td className="p-3 min-w-[180px]">
                      <div className="font-semibold text-slate-100">{item.nombre}</div>
                      <div className="text-[10px] text-amber-400/90 font-mono mt-0.5">{item.area || 'General'}</div>
                      {item.origenTableroNombre && (
                        <div className="text-[9.5px] text-sky-400 font-mono mt-0.5 flex items-center gap-1">
                          <span>⚡ {item.origenTableroNombre}{item.origenPolos ? ` · Polo ${item.origenPolos}` : ''}</span>
                        </div>
                      )}
                    </td>
                    <td className="p-2 text-center">
                      {readOnly ? (
                        <span className="font-mono font-bold">{item.cantidad}</span>
                      ) : (
                        <div className="inline-flex items-center bg-slate-900 border border-slate-700 rounded-lg overflow-hidden">
                          <button
                            type="button"
                            onClick={() => handleUpdateItemField(item.id, 'cantidad', Math.max(1, (Number(item.cantidad) || 1) - 1))}
                            className="px-1.5 py-1 text-slate-400 hover:text-amber-400 cursor-pointer shrink-0"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <input
                            type="number"
                            min="1"
                            step="any"
                            value={item.cantidad}
                            onChange={(e) => handleUpdateItemField(item.id, 'cantidad', e.target.value)}
                            className="w-10 text-center bg-transparent font-mono font-bold text-slate-100 outline-none text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => handleUpdateItemField(item.id, 'cantidad', (Number(item.cantidad) || 0) + 1)}
                            className="px-1.5 py-1 text-slate-400 hover:text-amber-400 cursor-pointer shrink-0"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                    </td>
                    <td className="p-2 text-center">
                      {readOnly ? (
                        <span className="font-mono">{item.watts} W</span>
                      ) : (
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={item.watts}
                          onChange={(e) => handleUpdateItemField(item.id, 'watts', e.target.value)}
                          className="w-20 text-center px-1.5 py-1 bg-slate-900 border border-slate-700 focus:border-amber-500 rounded-lg font-mono text-amber-300 outline-none"
                        />
                      )}
                    </td>
                    <td className="p-2 text-center">
                      {readOnly ? (
                        <span className="font-mono">{item.horasDia} h</span>
                      ) : (
                        <input
                          type="number"
                          min="0"
                          max="24"
                          step="any"
                          value={item.horasDia}
                          onChange={(e) => handleUpdateItemField(item.id, 'horasDia', e.target.value)}
                          className="w-16 text-center px-1.5 py-1 bg-slate-900 border border-slate-700 focus:border-amber-500 rounded-lg font-mono text-sky-300 outline-none"
                        />
                      )}
                    </td>
                    <td className="p-3 text-right font-mono text-slate-300">{item.horasMes}</td>
                    <td className="p-3 text-right font-mono font-bold text-slate-100">{item.cargaTotalW} W</td>
                    <td className="p-3 text-right font-mono text-sky-400">{item.kwhDia}</td>
                    <td className="p-3 text-right font-mono font-bold text-emerald-400">{item.kwhMes}</td>
                    {!readOnly && (
                      <td className="p-2 text-center">
                        <button
                          type="button"
                          onClick={() => handleDeleteItem(item.id)}
                          className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-600 text-rose-300 hover:text-white border border-rose-500/30 cursor-pointer shrink-0"
                          title="Eliminar fila"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Resumen por Área */}
        {calculo.porArea.length > 0 && (
          <div className="p-4 border-t border-slate-800 bg-slate-900/30 space-y-2.5">
            <span className="text-[11px] font-black uppercase tracking-wider text-amber-400 block">
              Resumen por Área
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {calculo.porArea.map((a) => (
                <div key={a.area} className="bg-slate-950 border border-slate-800 rounded-xl p-3 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-bold text-slate-100 truncate">{a.area}</div>
                    <div className="text-[10px] font-mono text-slate-400">
                      {a.totalWatts} W ({a.totalKw} kW) · {a.totalKwhDia} kWh/día
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono font-black text-emerald-400">{a.totalKwhMes} kWh/mes</div>
                    <div className="text-[10px] font-mono text-amber-400">{a.porcentajeConsumo}%</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* BLOQUE E: Acordeón Colapsable de Banco de Baterías (cerrado por defecto) */}
      <div className="bg-slate-950/70 border border-slate-800 rounded-2xl overflow-hidden">
        <button
          type="button"
          onClick={() => setBateriasOpen((v) => !v)}
          className="w-full px-4 py-3 flex items-center justify-between text-xs font-bold text-slate-200 hover:text-amber-400 cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <BatteryCharging className="w-4 h-4 text-emerald-400" />
            <span>Dimensionamiento Opcional de Banco de Baterías / Respaldo</span>
            {calculo.resumenBaterias?.activo && (
              <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-mono text-[10px]">
                {calculo.resumenBaterias.ampHoraRequeridos} Ah @ {calculo.resumenBaterias.voltajeBanco}V
              </span>
            )}
          </span>
          {bateriasOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>

        {bateriasOpen && (
          <div className="p-4 border-t border-slate-800 space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div>
                <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Horas de Respaldo</label>
                <input
                  type="number"
                  min="0.5"
                  step="any"
                  disabled={readOnly}
                  value={batConfig.horasRespaldo ?? 4}
                  onChange={(e) => updateBat({ horasRespaldo: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl font-mono text-slate-100 min-h-[38px]"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">DoD (0.1 - 1.0)</label>
                <input
                  type="number"
                  min="0.1"
                  max="1"
                  step="0.05"
                  disabled={readOnly}
                  value={batConfig.profundidadDescarga ?? 0.5}
                  onChange={(e) => updateBat({ profundidadDescarga: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl font-mono text-slate-100 min-h-[38px]"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Factor Temp.</label>
                <input
                  type="number"
                  min="0.8"
                  max="1.5"
                  step="0.05"
                  disabled={readOnly}
                  value={batConfig.factorTemperatura ?? 1.0}
                  onChange={(e) => updateBat({ factorTemperatura: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl font-mono text-slate-100 min-h-[38px]"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Voltaje Banco</label>
                <CustomCombobox
                  value={String(batConfig.voltajeBanco ?? 48)}
                  disabled={readOnly}
                  allowCustom={false}
                  options={[
                    { value: '12', label: '12 V' },
                    { value: '24', label: '24 V' },
                    { value: '48', label: '48 V' }
                  ]}
                  onChange={(val) => updateBat({ voltajeBanco: parseInt(val, 10) || 48 })}
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Modo Cálculo</label>
                <CustomCombobox
                  value={batConfig.modoCalculo || 'dod_real'}
                  disabled={readOnly}
                  allowCustom={false}
                  options={[
                    { value: 'dod_real', label: 'DoD Real (/ DoD)' },
                    { value: 'margen_extra', label: 'Margen Extra (+ %)' }
                  ]}
                  onChange={(val) => updateBat({ modoCalculo: val })}
                />
              </div>
            </div>

            {!readOnly && (localCenso.items || []).length > 0 && (
              <div className="space-y-1.5">
                <span className="text-[10px] font-bold uppercase text-slate-400 block">Equipos incluidos en respaldo:</span>
                <div className="flex flex-wrap gap-2">
                  {(localCenso.items || []).map((item) => (
                    <label
                      key={item.id}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-[11px] text-slate-200 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={item.incluirEnRespaldo !== false}
                        onChange={(e) => handleUpdateItemField(item.id, 'incluirEnRespaldo', e.target.checked)}
                        className="w-3.5 h-3.5 accent-emerald-500 rounded"
                      />
                      <span>{item.nombre} ({item.cantidad * item.watts} W)</span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            {calculo.resumenBaterias && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-3">
                  <span className="text-[10px] text-slate-400 uppercase font-bold block">Potencia a Respaldar</span>
                  <span className="text-base font-mono font-black text-slate-100">{calculo.resumenBaterias.potenciaRespaldarW} W</span>
                </div>
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-3">
                  <span className="text-[10px] text-slate-400 uppercase font-bold block">Energía Requerida</span>
                  <span className="text-base font-mono font-black text-sky-400">{calculo.resumenBaterias.energiaAjustadaWh} Wh</span>
                </div>
                <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-3">
                  <span className="text-[10px] text-emerald-400 uppercase font-bold block">Banco Requerido</span>
                  <span className="text-base font-mono font-black text-emerald-300">
                    {calculo.resumenBaterias.ampHoraRequeridos} Ah @ {calculo.resumenBaterias.voltajeBanco}V
                  </span>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <ModalCatalogoCenso isOpen={catalogoModalOpen} onClose={() => setCatalogoModalOpen(false)} />
    </div>
  );
}
