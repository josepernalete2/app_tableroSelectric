import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Cpu,
  Zap,
  Cable,
  Cog,
  Shield,
  AlertTriangle,
  Save,
  CheckCircle2,
  Loader2,
  ChevronDown,
  ChevronUp,
  Activity,
  MapPin,
  FileText
} from 'lucide-react';
import useStore, { getElementCode } from '../store/useStore';
import CustomCombobox from './CustomCombobox';
import TensionNominalInput from './TensionNominalInput';
import SelectorAlimentadorJerarquico from './SelectorAlimentadorJerarquico';
import DualPhotoUploader from './DualPhotoUploader';
import MetrologiaElectricaSection from './MetrologiaElectricaSection';
import {
  UNIVERSAL_VFD_MARCAS,
  UNIVERSAL_VFD_PULSOS,
  UNIVERSAL_VFD_FILTRO_TIPOS,
  UNIVERSAL_VFD_REACTOR_PCT,
  UNIVERSAL_VFD_CABLE_TIPOS,
  UNIVERSAL_VFD_CANALIZACIONES,
  UNIVERSAL_VFD_ESTADO_CABLEADO,
  UNIVERSAL_VFD_GABINETES,
  UNIVERSAL_VFD_VENTILACION,
  UNIVERSAL_MOTOR_AISLAMIENTO,
  UNIVERSAL_MOTOR_APLICACIONES,
  UNIVERSAL_MOTOR_MARCAS,
  UNIVERSAL_CONDUCTORES,
  UNIVERSAL_FRECUENCIAS
} from '../utils/universalLists';

function parseDtSafe(raw) {
  if (!raw) return {};
  if (typeof raw === 'string') {
    try { return JSON.parse(raw); } catch { return {}; }
  }
  return typeof raw === 'object' ? raw : {};
}

const DEFAULT_VFD = {
  marca: '',
  modelo: '',
  serial: '',
  potenciaHp: '',
  potenciaKw: '',
  corrienteNominal: '',
  pulsos: '6 Pulsos',
  voltajeEntrada: '480 V',
  frecuenciaEntrada: '60 Hz',
  fasesEntrada: '3Φ',
  proteccionEntrada: '',
  dpsEntrada: '',
  voltajeSalida: '0 - 480 V',
  frecuenciaSalida: '0 - 60 Hz',
  configuracionSalida: 'Motor Simple',
  proteccionSalida: '',
  gabinete: '',
  ventilacion: 'Forzada'
};

const DEFAULT_FILTRO = {
  posee: 'No',
  tipo: 'Ninguno',
  porcentajeReactor: 'N/A',
  ubicacion: 'Integrado en Gabinete',
  observacion: ''
};

const DEFAULT_LINEA = {
  tipoConductor: '',
  calibreFase: '',
  conductoresPorFase: '1x',
  material: 'Cobre (Cu)',
  calibreTierra: '',
  nivelAislamiento: '600 V',
  canalizacion: '',
  estadoFisico: 'Conforme',
  distanciaMetros: ''
};

const DEFAULT_MOTOR = {
  nombre: '',
  aplicacion: '',
  marca: '',
  modelo: '',
  serial: '',
  voltaje: '480 V',
  potenciaHp: '',
  potenciaKw: '',
  corrienteFla: '',
  frecuencia: '60 Hz',
  velocidadRpm: '',
  factorServicio: '1.15',
  frameNema: '',
  claseAislamiento: '',
  poseeSpt: 'Sí',
  calibreSpt: '',
  foto: null
};

const DEFAULT_SPT = {
  calibre: '',
  estado: 'Conforme',
  observaciones: ''
};

const ESTADOS_OPERATIVOS = ['Operativo', 'En Reserva', 'En Falla / Averiado', 'Fuera de Servicio'];

export default function VariadorFrecuenciaComponent({
  vfdData,
  onUpdate,
  readOnly = false
}) {
  const { showToast } = useStore();
  const isEditing = !readOnly;

  const initialDt = useMemo(() => parseDtSafe(vfdData?.datosTecnicos), [vfdData?.datosTecnicos]);

  const [nombre, setNombre] = useState(() => vfdData?.nombre || '');
  const [ubicacion, setUbicacion] = useState(() => vfdData?.ubicacion || initialDt.ubicacion || '');
  const [estadoOperativo, setEstadoOperativo] = useState(() => initialDt.estadoOperativo || 'Operativo');
  const [alimentadoPor, setAlimentadoPor] = useState(() => vfdData?.alimentadoPor || initialDt.alimentadoPor || '');
  const [elementoPadreId, setElementoPadreId] = useState(() => vfdData?.elementoPadreId || '');
  const [foto, setFoto] = useState(() => vfdData?.foto || initialDt.fotografia || null);
  const [observaciones, setObservaciones] = useState(() => vfdData?.observaciones || initialDt.observaciones || '');

  const [vfd, setVfd] = useState(() => ({ ...DEFAULT_VFD, ...(initialDt.vfd || {}) }));
  const [filtro, setFiltro] = useState(() => ({ ...DEFAULT_FILTRO, ...(initialDt.filtro || {}) }));
  const [lineaSalida, setLineaSalida] = useState(() => ({ ...DEFAULT_LINEA, ...(initialDt.lineaSalida || {}) }));
  const [motor, setMotor] = useState(() => ({ ...DEFAULT_MOTOR, ...(initialDt.motor || {}) }));
  const [spt, setSpt] = useState(() => ({ ...DEFAULT_SPT, ...(initialDt.spt || {}) }));
  const [mediciones, setMediciones] = useState(() => ({ ...(initialDt.mediciones || {}) }));
  const [metrologiaOpen, setMetrologiaOpen] = useState(false);

  const [saveState, setSaveState] = useState('SAVED'); // 'SAVED' | 'SAVING'
  const hydratedIdRef = useRef(vfdData?.id || null);
  const saveTimerRef = useRef(null);

  useEffect(() => {
    if (!vfdData?.id) return;
    if (hydratedIdRef.current !== vfdData.id) {
      hydratedIdRef.current = vfdData.id;
      const dt = parseDtSafe(vfdData.datosTecnicos);
      setNombre(vfdData.nombre || '');
      setUbicacion(vfdData.ubicacion || dt.ubicacion || '');
      setEstadoOperativo(dt.estadoOperativo || 'Operativo');
      setAlimentadoPor(vfdData.alimentadoPor || dt.alimentadoPor || '');
      setElementoPadreId(vfdData.elementoPadreId || '');
      setFoto(vfdData.foto || dt.fotografia || null);
      setObservaciones(vfdData.observaciones || dt.observaciones || '');
      setVfd({ ...DEFAULT_VFD, ...(dt.vfd || {}) });
      setFiltro({ ...DEFAULT_FILTRO, ...(dt.filtro || {}) });
      setLineaSalida({ ...DEFAULT_LINEA, ...(dt.lineaSalida || {}) });
      setMotor({ ...DEFAULT_MOTOR, ...(dt.motor || {}) });
      setSpt({ ...DEFAULT_SPT, ...(dt.spt || {}) });
      setMediciones({ ...(dt.mediciones || {}) });
      setSaveState('SAVED');
    }
  }, [vfdData]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, []);

  const buildPayload = (overrides = {}) => {
    const nextNombre = overrides.nombre !== undefined ? overrides.nombre : nombre;
    const nextUbicacion = overrides.ubicacion !== undefined ? overrides.ubicacion : ubicacion;
    const nextEstado = overrides.estadoOperativo !== undefined ? overrides.estadoOperativo : estadoOperativo;
    const nextAlim = overrides.alimentadoPor !== undefined ? overrides.alimentadoPor : alimentadoPor;
    const nextPadreId = overrides.elementoPadreId !== undefined ? overrides.elementoPadreId : elementoPadreId;
    const nextFoto = overrides.foto !== undefined ? overrides.foto : foto;
    const nextObs = overrides.observaciones !== undefined ? overrides.observaciones : observaciones;
    const nextVfd = overrides.vfd !== undefined ? overrides.vfd : vfd;
    const nextFiltro = overrides.filtro !== undefined ? overrides.filtro : filtro;
    const nextLinea = overrides.lineaSalida !== undefined ? overrides.lineaSalida : lineaSalida;
    const nextMotor = overrides.motor !== undefined ? overrides.motor : motor;
    const nextSpt = overrides.spt !== undefined ? overrides.spt : spt;
    const nextMed = overrides.mediciones !== undefined ? overrides.mediciones : mediciones;

    const existingDt = parseDtSafe(vfdData?.datosTecnicos);

    return {
      nombre: nextNombre,
      ubicacion: nextUbicacion,
      alimentadoPor: nextAlim,
      elementoPadreId: nextPadreId || null,
      foto: nextFoto,
      observaciones: nextObs,
      datosTecnicos: {
        ...existingDt,
        ubicacion: nextUbicacion,
        estadoOperativo: nextEstado,
        alimentadoPor: nextAlim,
        fotografia: nextFoto,
        observaciones: nextObs,
        vfd: nextVfd,
        filtro: nextFiltro,
        lineaSalida: nextLinea,
        motor: nextMotor,
        spt: nextSpt,
        mediciones: nextMed
      }
    };
  };

  const triggerSave = (overrides = {}, immediate = false) => {
    if (readOnly || !onUpdate) return;
    setSaveState('SAVING');
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    const payload = buildPayload(overrides);
    if (immediate) {
      onUpdate(payload);
      setSaveState('SAVED');
      return;
    }
    saveTimerRef.current = setTimeout(() => {
      onUpdate(payload);
      setSaveState('SAVED');
    }, 550);
  };

  const updateVfd = (field, val) => {
    const next = { ...vfd, [field]: val };
    if (field === 'potenciaHp') {
      const hp = parseFloat(String(val).replace(/,/g, '.'));
      if (Number.isFinite(hp) && hp > 0) {
        next.potenciaKw = (hp * 0.7457).toFixed(2);
      }
    } else if (field === 'potenciaKw') {
      const kw = parseFloat(String(val).replace(/,/g, '.'));
      if (Number.isFinite(kw) && kw > 0) {
        next.potenciaHp = (kw / 0.7457).toFixed(1);
      }
    }
    setVfd(next);
    triggerSave({ vfd: next });
  };

  const updateFiltro = (field, val) => {
    const next = { ...filtro, [field]: val };
    if (field === 'posee' && val === 'No') {
      next.tipo = 'Ninguno';
      next.porcentajeReactor = 'N/A';
    } else if (field === 'posee' && val === 'Sí' && (!next.tipo || next.tipo === 'Ninguno')) {
      next.tipo = 'Filtro dV/dt';
    }
    setFiltro(next);
    triggerSave({ filtro: next });
  };

  const updateLinea = (field, val) => {
    const next = { ...lineaSalida, [field]: val };
    setLineaSalida(next);
    triggerSave({ lineaSalida: next });
  };

  const updateMotor = (field, val) => {
    const next = { ...motor, [field]: val };
    if (field === 'potenciaHp') {
      const hp = parseFloat(String(val).replace(/,/g, '.'));
      if (Number.isFinite(hp) && hp > 0) {
        next.potenciaKw = (hp * 0.7457).toFixed(2);
      }
    } else if (field === 'potenciaKw') {
      const kw = parseFloat(String(val).replace(/,/g, '.'));
      if (Number.isFinite(kw) && kw > 0) {
        next.potenciaHp = (kw / 0.7457).toFixed(1);
      }
    }
    setMotor(next);
    triggerSave({ motor: next });
  };

  const updateSpt = (field, val) => {
    const next = { ...spt, [field]: val };
    setSpt(next);
    triggerSave({ spt: next });
  };

  // Diagnóstico técnico en vivo
  const distanciaNum = parseFloat(String(lineaSalida.distanciaMetros || '').replace(/,/g, '.'));
  const distanciaFt = Number.isFinite(distanciaNum) && distanciaNum > 0 ? (distanciaNum * 3.28084).toFixed(1) : null;

  const tipoFiltroNorm = String(filtro.tipo || '').toLowerCase();
  const tieneProteccionSalida =
    filtro.posee === 'Sí' &&
    (tipoFiltroNorm.includes('dv/dt') ||
      tipoFiltroNorm.includes('senoidal') ||
      tipoFiltroNorm.includes('salida'));

  const alertaOndaReflejada = Number.isFinite(distanciaNum) && distanciaNum > 30 && !tieneProteccionSalida;

  const estadoCableNorm = String(lineaSalida.estadoFisico || '').toLowerCase();
  const alertaCableadoFisico =
    estadoCableNorm.includes('expuesto') ||
    estadoCableNorm.includes('enrollado') ||
    estadoCableNorm.includes('empalmes') ||
    estadoCableNorm.includes('deteriorado');

  const codigo = vfdData?.codigo || getElementCode(vfdData, 'VARIADOR_FRECUENCIA');

  return (
    <div className="space-y-6 pb-16 print:space-y-4 print:pb-0">
      {/* Barra de estado y guardado */}
      <div className="bg-slate-950 border border-slate-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 no-print shadow-lg">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-fuchsia-500/15 border border-fuchsia-500/30 text-fuchsia-400">
            <Cpu className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono font-black text-xs px-2 py-0.5 rounded bg-fuchsia-500/20 text-fuchsia-300 border border-fuchsia-500/40">
                {codigo}
              </span>
              <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                Planilla Técnica VFD / VSD (IEEE 519 · NEMA MG1)
              </span>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              1. Variador + Filtro dV/dt &nbsp;➔&nbsp; 2. Línea de Salida + Distancia &nbsp;➔&nbsp; 3. Motor Alimentado
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <span className="text-[11px] font-mono flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-slate-300">
            {saveState === 'SAVING' ? (
              <>
                <Loader2 className="w-3.5 h-3.5 text-amber-400 animate-spin" />
                <span>Guardando...</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                <span>Guardado</span>
              </>
            )}
          </span>
          {!readOnly && (
            <button
              type="button"
              onClick={() => {
                triggerSave({}, true);
                showToast?.('Variador de Frecuencia guardado correctamente', 'success');
              }}
              className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs flex items-center gap-1.5 cursor-pointer shadow-sm"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Guardar</span>
            </button>
          )}
        </div>
      </div>

      {/* CABECERA Y JERARQUÍA */}
      <section className="bg-slate-950 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4 print:bg-white print:border-slate-300 print:rounded-none">
        <div className="flex items-center gap-2 border-b border-slate-800 pb-2.5 print:border-slate-300">
          <MapPin className="w-4 h-4 text-amber-400 print:text-slate-800" />
          <h2 className="text-xs font-black uppercase tracking-wider text-slate-100 print:text-slate-900">
            Identificación y Relación de Jerarquía Eléctrica
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Nombre del Variador</label>
            <input
              type="text"
              disabled={!isEditing}
              value={nombre}
              onChange={(e) => {
                setNombre(e.target.value);
                triggerSave({ nombre: e.target.value });
              }}
              placeholder="Ej. Variador Pozo 504"
              className="w-full min-h-[40px] px-3 py-2 bg-slate-900 border border-slate-700/80 focus:border-amber-500 rounded-xl text-xs font-mono text-slate-100 outline-none print:bg-white print:text-black print:border-slate-300"
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Ubicación / Pozo / Área</label>
            <input
              type="text"
              disabled={!isEditing}
              value={ubicacion}
              onChange={(e) => {
                setUbicacion(e.target.value);
                triggerSave({ ubicacion: e.target.value });
              }}
              placeholder="Ej. Macolla 5 / Pozo 504"
              className="w-full min-h-[40px] px-3 py-2 bg-slate-900 border border-slate-700/80 focus:border-amber-500 rounded-xl text-xs font-mono text-slate-100 outline-none print:bg-white print:text-black print:border-slate-300"
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Estado Operativo</label>
            <CustomCombobox
              value={estadoOperativo}
              disabled={!isEditing}
              allowCustom={false}
              options={ESTADOS_OPERATIVOS}
              onChange={(val) => {
                setEstadoOperativo(val);
                triggerSave({ estadoOperativo: val });
              }}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
              Alimentado Por (Transformador / Tablero / CCM / Generador)
            </label>
            <SelectorAlimentadorJerarquico
              value={alimentadoPor}
              selectedId={elementoPadreId}
              proyectoId={vfdData?.proyectoId}
              empresaId={vfdData?.empresaId}
              currentElementId={vfdData?.id}
              disabled={!isEditing}
              onChange={(val, meta) => {
                const nextPadre = meta?.id || '';
                setAlimentadoPor(val || '');
                setElementoPadreId(nextPadre);
                triggerSave({ alimentadoPor: val || '', elementoPadreId: nextPadre }, true);
              }}
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
              Fotografía del Variador / Placa
            </label>
            <DualPhotoUploader
              value={foto}
              disabled={!isEditing}
              onChange={(val) => {
                setFoto(val);
                triggerSave({ foto: val }, true);
              }}
              label="Foto del Variador VFD"
            />
          </div>
        </div>
      </section>

      {/* PARTE 1 — VARIADOR DE FRECUENCIA Y FILTRO dV/dt / REACTORES */}
      <section className="bg-slate-950 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-5 print:bg-white print:border-slate-300 print:rounded-none">
        <div className="flex items-center justify-between border-b border-slate-800 pb-2.5 print:border-slate-300">
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded-md bg-fuchsia-500/20 text-fuchsia-300 border border-fuchsia-500/40 font-mono text-[10px] font-black">
              PARTE 1
            </span>
            <h2 className="text-xs font-black uppercase tracking-wider text-slate-100 print:text-slate-900">
              Información Técnica del Variador de Frecuencia y Filtro dV/dt / Reactores
            </h2>
          </div>
        </div>

        {/* Datos de placa VFD */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Marca</label>
            <CustomCombobox
              value={vfd.marca}
              disabled={!isEditing}
              category="vfd_marcas"
              defaultOptions={UNIVERSAL_VFD_MARCAS}
              sortMode="alpha"
              placeholder="Ej. TOP, ABB, SIEMENS..."
              onChange={(val) => updateVfd('marca', val)}
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Modelo</label>
            <input
              type="text"
              disabled={!isEditing}
              value={vfd.modelo}
              onChange={(e) => updateVfd('modelo', e.target.value)}
              placeholder="Ej. ACS580 / VFD-50HP"
              className="w-full min-h-[40px] px-3 py-2 bg-slate-900 border border-slate-700/80 focus:border-amber-500 rounded-xl text-xs font-mono text-slate-100 outline-none print:bg-white print:text-black print:border-slate-300"
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Serial</label>
            <input
              type="text"
              disabled={!isEditing}
              value={vfd.serial}
              onChange={(e) => updateVfd('serial', e.target.value)}
              placeholder="N° de Serie"
              className="w-full min-h-[40px] px-3 py-2 bg-slate-900 border border-slate-700/80 focus:border-amber-500 rounded-xl text-xs font-mono text-slate-100 outline-none print:bg-white print:text-black print:border-slate-300"
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Pulsos del Rectificador</label>
            <CustomCombobox
              value={vfd.pulsos}
              disabled={!isEditing}
              category="vfd_pulsos"
              defaultOptions={UNIVERSAL_VFD_PULSOS}
              sortMode="none"
              onChange={(val) => updateVfd('pulsos', val)}
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Potencia Nominal (HP)</label>
            <input
              type="number"
              step="any"
              min="0"
              disabled={!isEditing}
              value={vfd.potenciaHp}
              onChange={(e) => updateVfd('potenciaHp', e.target.value)}
              placeholder="Ej. 50"
              className="w-full min-h-[40px] px-3 py-2 bg-slate-900 border border-slate-700/80 focus:border-amber-500 rounded-xl text-xs font-mono text-amber-300 outline-none print:bg-white print:text-black print:border-slate-300"
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Potencia Nominal (kW)</label>
            <input
              type="number"
              step="any"
              min="0"
              disabled={!isEditing}
              value={vfd.potenciaKw}
              onChange={(e) => updateVfd('potenciaKw', e.target.value)}
              placeholder="Auto (HP × 0.7457)"
              className="w-full min-h-[40px] px-3 py-2 bg-slate-900 border border-slate-700/80 focus:border-amber-500 rounded-xl text-xs font-mono text-amber-300 outline-none print:bg-white print:text-black print:border-slate-300"
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Corriente Nominal (A)</label>
            <input
              type="number"
              step="any"
              min="0"
              disabled={!isEditing}
              value={vfd.corrienteNominal}
              onChange={(e) => updateVfd('corrienteNominal', e.target.value)}
              placeholder="Ej. 65"
              className="w-full min-h-[40px] px-3 py-2 bg-slate-900 border border-slate-700/80 focus:border-amber-500 rounded-xl text-xs font-mono text-slate-100 outline-none print:bg-white print:text-black print:border-slate-300"
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Fases de Entrada</label>
            <CustomCombobox
              value={vfd.fasesEntrada}
              disabled={!isEditing}
              allowCustom={false}
              options={['3Φ', '1Φ']}
              onChange={(val) => updateVfd('fasesEntrada', val)}
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Voltaje de Entrada</label>
            <TensionNominalInput
              value={vfd.voltajeEntrada}
              disabled={!isEditing}
              tipo="BT"
              placeholder="Ej. 480 V"
              onChange={(val) => updateVfd('voltajeEntrada', val)}
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Frecuencia de Entrada</label>
            <CustomCombobox
              value={vfd.frecuenciaEntrada}
              disabled={!isEditing}
              category="vfd_frecuencia"
              defaultOptions={['50/60 Hz', ...UNIVERSAL_FRECUENCIAS]}
              sortMode="none"
              onChange={(val) => updateVfd('frecuenciaEntrada', val)}
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Protección de Entrada</label>
            <input
              type="text"
              disabled={!isEditing}
              value={vfd.proteccionEntrada}
              onChange={(e) => updateVfd('proteccionEntrada', e.target.value)}
              placeholder="Ej. Interruptor / Seccionador 100A"
              className="w-full min-h-[40px] px-3 py-2 bg-slate-900 border border-slate-700/80 focus:border-amber-500 rounded-xl text-xs font-mono text-slate-100 outline-none print:bg-white print:text-black print:border-slate-300"
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">DPS de Entrada</label>
            <input
              type="text"
              disabled={!isEditing}
              value={vfd.dpsEntrada}
              onChange={(e) => updateVfd('dpsEntrada', e.target.value)}
              placeholder="Ej. 3Ph + Control"
              className="w-full min-h-[40px] px-3 py-2 bg-slate-900 border border-slate-700/80 focus:border-amber-500 rounded-xl text-xs font-mono text-slate-100 outline-none print:bg-white print:text-black print:border-slate-300"
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Rango Voltaje Salida</label>
            <input
              type="text"
              disabled={!isEditing}
              value={vfd.voltajeSalida}
              onChange={(e) => updateVfd('voltajeSalida', e.target.value)}
              placeholder="Ej. 0 - 480 V"
              className="w-full min-h-[40px] px-3 py-2 bg-slate-900 border border-slate-700/80 focus:border-amber-500 rounded-xl text-xs font-mono text-slate-100 outline-none print:bg-white print:text-black print:border-slate-300"
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Rango Frecuencia Salida</label>
            <CustomCombobox
              value={vfd.frecuenciaSalida}
              disabled={!isEditing}
              category="vfd_freq_salida"
              defaultOptions={['0 - 60 Hz', '0 - 90 Hz', '0 - 120 Hz', '0 - 400 Hz']}
              sortMode="none"
              onChange={(val) => updateVfd('frecuenciaSalida', val)}
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Configuración de Salida</label>
            <CustomCombobox
              value={vfd.configuracionSalida}
              disabled={!isEditing}
              allowCustom={true}
              defaultOptions={['Motor Simple', 'Motor Dual (2x3Φ)']}
              sortMode="none"
              onChange={(val) => updateVfd('configuracionSalida', val)}
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Protección de Salida</label>
            <CustomCombobox
              value={vfd.proteccionSalida}
              disabled={!isEditing}
              allowCustom={true}
              defaultOptions={['Electrónica Interna', 'Relé Térmico', 'Guardamotor', 'Fusibles Ultrarrápidos']}
              sortMode="alpha"
              placeholder="Ej. Electrónica Interna"
              onChange={(val) => updateVfd('proteccionSalida', val)}
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Envolvente / Gabinete</label>
            <CustomCombobox
              value={vfd.gabinete}
              disabled={!isEditing}
              category="vfd_gabinetes"
              defaultOptions={UNIVERSAL_VFD_GABINETES}
              sortMode="none"
              placeholder="Ej. NEMA 3R, IP54..."
              onChange={(val) => updateVfd('gabinete', val)}
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Ventilación</label>
            <CustomCombobox
              value={vfd.ventilacion}
              disabled={!isEditing}
              category="vfd_ventilacion"
              defaultOptions={UNIVERSAL_VFD_VENTILACION}
              sortMode="none"
              onChange={(val) => updateVfd('ventilacion', val)}
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Puesta a Tierra VFD (Calibre)</label>
            <CustomCombobox
              value={spt.calibre}
              disabled={!isEditing}
              category="conductores"
              defaultOptions={UNIVERSAL_CONDUCTORES}
              sortMode="gauge"
              placeholder="Ej. 6 AWG, 4 AWG..."
              onChange={(val) => updateSpt('calibre', val)}
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Estado SPT Chasis/Pantalla</label>
            <input
              type="text"
              disabled={!isEditing}
              value={spt.observaciones}
              onChange={(e) => updateSpt('observaciones', e.target.value)}
              placeholder="Ej. Barraje y pantalla aterrizados"
              className="w-full min-h-[40px] px-3 py-2 bg-slate-900 border border-slate-700/80 focus:border-amber-500 rounded-xl text-xs font-mono text-slate-100 outline-none print:bg-white print:text-black print:border-slate-300"
            />
          </div>
        </div>

        {/* Sub-bloque Destacado: Filtro dV/dt o Reactores */}
        <div className="bg-slate-900/70 border border-fuchsia-500/30 rounded-xl p-4 space-y-3 print:bg-slate-50 print:border-slate-300">
          <div className="flex items-center gap-2">
            <Zap className="w-4 h-4 text-fuchsia-400 print:text-slate-800" />
            <h3 className="text-xs font-black uppercase tracking-wider text-fuchsia-300 print:text-slate-900">
              Filtro dV/dt o Reactores de Línea / Salida
            </h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">¿Posee Filtro dV/dt o Reactor?</label>
              <CustomCombobox
                value={filtro.posee}
                disabled={!isEditing}
                allowCustom={false}
                options={['Sí', 'No']}
                onChange={(val) => updateFiltro('posee', val)}
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Tipo de Filtro / Reactor</label>
              <CustomCombobox
                value={filtro.tipo}
                disabled={!isEditing || filtro.posee === 'No'}
                category="vfd_filtro_tipo"
                defaultOptions={UNIVERSAL_VFD_FILTRO_TIPOS}
                sortMode="none"
                onChange={(val) => updateFiltro('tipo', val)}
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Impedancia / % del Reactor</label>
              <CustomCombobox
                value={filtro.porcentajeReactor}
                disabled={!isEditing || filtro.posee === 'No'}
                category="vfd_reactor_pct"
                defaultOptions={UNIVERSAL_VFD_REACTOR_PCT}
                sortMode="none"
                placeholder="Ej. 3%, 5%..."
                onChange={(val) => updateFiltro('porcentajeReactor', val)}
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Ubicación del Filtro</label>
              <CustomCombobox
                value={filtro.ubicacion}
                disabled={!isEditing || filtro.posee === 'No'}
                allowCustom={false}
                options={['Integrado en Gabinete', 'Externo']}
                onChange={(val) => updateFiltro('ubicacion', val)}
              />
            </div>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Observación del Filtro / Reactor</label>
            <input
              type="text"
              disabled={!isEditing}
              value={filtro.observacion}
              onChange={(e) => updateFiltro('observacion', e.target.value)}
              placeholder="Ej. Reactor de carga 3% instalado en salida del variador"
              className="w-full min-h-[38px] px-3 py-1.5 bg-slate-950 border border-slate-700/80 focus:border-amber-500 rounded-xl text-xs font-mono text-slate-100 outline-none print:bg-white print:text-black print:border-slate-300"
            />
          </div>
        </div>

        {/* Mediciones Eléctricas Colapsables */}
        <div className="border border-slate-800 rounded-xl overflow-hidden print:border-slate-300">
          <button
            type="button"
            onClick={() => setMetrologiaOpen((o) => !o)}
            className="w-full px-4 py-2.5 bg-slate-900/70 hover:bg-slate-900 flex items-center justify-between text-xs font-bold text-slate-200 cursor-pointer no-print"
          >
            <span className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-sky-400" />
              Mediciones Eléctricas (Entrada / Salida VFD)
            </span>
            {metrologiaOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
          {(metrologiaOpen || Object.values(mediciones || {}).some(Boolean)) && (
            <div className="p-3 bg-slate-950/60 print:bg-white">
              <MetrologiaElectricaSection
                mediciones={mediciones}
                isEditing={isEditing}
                titulo="MEDICIONES ELÉCTRICAS DEL VARIADOR"
                onChange={(updatedMed) => {
                  setMediciones(updatedMed);
                  triggerSave({ mediciones: updatedMed });
                }}
              />
            </div>
          )}
        </div>
      </section>

      {/* PARTE 2 — LÍNEA DE SALIDA: CONDUCTOR Y DISTANCIA VARIADOR -> MOTOR */}
      <section className="bg-slate-950 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4 print:bg-white print:border-slate-300 print:rounded-none">
        <div className="flex items-center gap-2 border-b border-slate-800 pb-2.5 print:border-slate-300">
          <span className="px-2 py-0.5 rounded-md bg-sky-500/20 text-sky-300 border border-sky-500/40 font-mono text-[10px] font-black">
            PARTE 2
          </span>
          <Cable className="w-4 h-4 text-sky-400 print:text-slate-800" />
          <h2 className="text-xs font-black uppercase tracking-wider text-slate-100 print:text-slate-900">
            Línea de Salida: Conductor y Distancia Variador ➔ Motor
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="sm:col-span-2">
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Tipo de Conductor de Salida</label>
            <CustomCombobox
              value={lineaSalida.tipoConductor}
              disabled={!isEditing}
              category="vfd_cable_tipo"
              defaultOptions={UNIVERSAL_VFD_CABLE_TIPOS}
              sortMode="none"
              placeholder="Ej. Cable VFD Apantallado (Shielded)"
              onChange={(val) => updateLinea('tipoConductor', val)}
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Calibre de Fase</label>
            <CustomCombobox
              value={lineaSalida.calibreFase}
              disabled={!isEditing}
              category="conductores"
              defaultOptions={UNIVERSAL_CONDUCTORES}
              sortMode="gauge"
              placeholder="Ej. 2/0 AWG, 4 AWG..."
              onChange={(val) => updateLinea('calibreFase', val)}
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Conductores por Fase</label>
            <CustomCombobox
              value={lineaSalida.conductoresPorFase}
              disabled={!isEditing}
              allowCustom={true}
              defaultOptions={['1x', '2x', '3x']}
              sortMode="none"
              onChange={(val) => updateLinea('conductoresPorFase', val)}
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Material</label>
            <CustomCombobox
              value={lineaSalida.material}
              disabled={!isEditing}
              allowCustom={false}
              options={['Cobre (Cu)', 'Aluminio (Al)']}
              onChange={(val) => updateLinea('material', val)}
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Calibre Tierra / Pantalla (PE)</label>
            <CustomCombobox
              value={lineaSalida.calibreTierra}
              disabled={!isEditing}
              category="conductores"
              defaultOptions={UNIVERSAL_CONDUCTORES}
              sortMode="gauge"
              placeholder="Ej. 6 AWG"
              onChange={(val) => updateLinea('calibreTierra', val)}
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Nivel de Aislamiento</label>
            <CustomCombobox
              value={lineaSalida.nivelAislamiento}
              disabled={!isEditing}
              allowCustom={true}
              defaultOptions={['600 V', '1000 V', '2000 V']}
              sortMode="numeric"
              onChange={(val) => updateLinea('nivelAislamiento', val)}
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
              Distancia Variador – Motor (m)
            </label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                step="any"
                min="0"
                disabled={!isEditing}
                value={lineaSalida.distanciaMetros}
                onChange={(e) => updateLinea('distanciaMetros', e.target.value)}
                placeholder="Ej. 45"
                className="w-full min-h-[40px] px-3 py-2 bg-slate-900 border border-slate-700/80 focus:border-amber-500 rounded-xl text-xs font-mono font-bold text-sky-300 outline-none print:bg-white print:text-black print:border-slate-300"
              />
              {distanciaFt && (
                <span className="text-[10px] font-mono text-slate-400 whitespace-nowrap shrink-0">
                  ≈ {distanciaFt} ft
                </span>
              )}
            </div>
          </div>

          <div className="sm:col-span-2">
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Canalización / Tendido</label>
            <CustomCombobox
              value={lineaSalida.canalizacion}
              disabled={!isEditing}
              category="vfd_canalizacion"
              defaultOptions={UNIVERSAL_VFD_CANALIZACIONES}
              sortMode="none"
              placeholder="Ej. Bandeja Portacables, Conduit..."
              onChange={(val) => updateLinea('canalizacion', val)}
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Estado Físico del Cableado</label>
            <CustomCombobox
              value={lineaSalida.estadoFisico}
              disabled={!isEditing}
              category="vfd_estado_cable"
              defaultOptions={UNIVERSAL_VFD_ESTADO_CABLEADO}
              sortMode="none"
              onChange={(val) => updateLinea('estadoFisico', val)}
            />
          </div>
        </div>

        {/* Banners Técnicos Automáticos en Vivo */}
        {alertaOndaReflejada && (
          <div className="flex items-start gap-2.5 p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <div>
              <strong className="font-bold">Alerta dV/dt ({distanciaNum} m sin protección de salida):</strong>{' '}
              Distancia &gt; 30 m sin filtro dV/dt o reactor de salida: riesgo de sobretensión por onda reflejada en el motor.
            </div>
          </div>
        )}

        {alertaCableadoFisico && (
          <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-200 text-xs">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <strong className="font-bold">Condición física del tendido ({lineaSalida.estadoFisico}):</strong>{' '}
              Se recomienda canalización mecánica adecuada y eliminar bucles/longitudes excedentes enrolladas para evitar calentamiento y efecto inductivo.
            </div>
          </div>
        )}
      </section>

      {/* PARTE 3 — MOTOR ALIMENTADO POR EL VARIADOR */}
      <section className="bg-slate-950 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4 print:bg-white print:border-slate-300 print:rounded-none">
        <div className="flex items-center gap-2 border-b border-slate-800 pb-2.5 print:border-slate-300">
          <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-mono text-[10px] font-black">
            PARTE 3
          </span>
          <Cog className="w-4 h-4 text-emerald-400 print:text-slate-800" />
          <h2 className="text-xs font-black uppercase tracking-wider text-slate-100 print:text-slate-900">
            Motor Eléctrico Alimentado por el Variador
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="sm:col-span-2">
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Nombre / Tag del Motor</label>
            <input
              type="text"
              disabled={!isEditing}
              value={motor.nombre}
              onChange={(e) => updateMotor('nombre', e.target.value)}
              placeholder="Ej. Motor Bomba BCP Pozo 504"
              className="w-full min-h-[40px] px-3 py-2 bg-slate-900 border border-slate-700/80 focus:border-amber-500 rounded-xl text-xs font-mono text-slate-100 outline-none print:bg-white print:text-black print:border-slate-300"
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Aplicación / Carga</label>
            <CustomCombobox
              value={motor.aplicacion}
              disabled={!isEditing}
              category="motor_aplicaciones"
              defaultOptions={UNIVERSAL_MOTOR_APLICACIONES}
              sortMode="none"
              placeholder="Ej. Bomba BCP, Centrífuga..."
              onChange={(val) => updateMotor('aplicacion', val)}
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Marca del Motor</label>
            <CustomCombobox
              value={motor.marca}
              disabled={!isEditing}
              category="motor_marcas"
              defaultOptions={UNIVERSAL_MOTOR_MARCAS}
              sortMode="alpha"
              placeholder="Ej. WEG, SIEMENS, BALDOR..."
              onChange={(val) => updateMotor('marca', val)}
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Modelo</label>
            <input
              type="text"
              disabled={!isEditing}
              value={motor.modelo}
              onChange={(e) => updateMotor('modelo', e.target.value)}
              placeholder="Modelo"
              className="w-full min-h-[40px] px-3 py-2 bg-slate-900 border border-slate-700/80 focus:border-amber-500 rounded-xl text-xs font-mono text-slate-100 outline-none print:bg-white print:text-black print:border-slate-300"
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Serial</label>
            <input
              type="text"
              disabled={!isEditing}
              value={motor.serial}
              onChange={(e) => updateMotor('serial', e.target.value)}
              placeholder="N° de Serie"
              className="w-full min-h-[40px] px-3 py-2 bg-slate-900 border border-slate-700/80 focus:border-amber-500 rounded-xl text-xs font-mono text-slate-100 outline-none print:bg-white print:text-black print:border-slate-300"
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Voltaje Nominal (V)</label>
            <TensionNominalInput
              value={motor.voltaje}
              disabled={!isEditing}
              tipo="BT"
              placeholder="Ej. 480 V"
              onChange={(val) => updateMotor('voltaje', val)}
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Clase de Aislamiento</label>
            <CustomCombobox
              value={motor.claseAislamiento}
              disabled={!isEditing}
              category="motor_aislamiento"
              defaultOptions={UNIVERSAL_MOTOR_AISLAMIENTO}
              sortMode="none"
              placeholder="Ej. Clase F / Inverter Duty"
              onChange={(val) => updateMotor('claseAislamiento', val)}
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Potencia Motor (HP)</label>
            <input
              type="number"
              step="any"
              min="0"
              disabled={!isEditing}
              value={motor.potenciaHp}
              onChange={(e) => updateMotor('potenciaHp', e.target.value)}
              placeholder="Ej. 40"
              className="w-full min-h-[40px] px-3 py-2 bg-slate-900 border border-slate-700/80 focus:border-amber-500 rounded-xl text-xs font-mono text-emerald-300 outline-none print:bg-white print:text-black print:border-slate-300"
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Potencia Motor (kW)</label>
            <input
              type="number"
              step="any"
              min="0"
              disabled={!isEditing}
              value={motor.potenciaKw}
              onChange={(e) => updateMotor('potenciaKw', e.target.value)}
              placeholder="Auto (HP × 0.7457)"
              className="w-full min-h-[40px] px-3 py-2 bg-slate-900 border border-slate-700/80 focus:border-amber-500 rounded-xl text-xs font-mono text-emerald-300 outline-none print:bg-white print:text-black print:border-slate-300"
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Corriente Nominal FLA (A)</label>
            <input
              type="number"
              step="any"
              min="0"
              disabled={!isEditing}
              value={motor.corrienteFla}
              onChange={(e) => updateMotor('corrienteFla', e.target.value)}
              placeholder="Ej. 52"
              className="w-full min-h-[40px] px-3 py-2 bg-slate-900 border border-slate-700/80 focus:border-amber-500 rounded-xl text-xs font-mono text-slate-100 outline-none print:bg-white print:text-black print:border-slate-300"
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Frecuencia (Hz)</label>
            <CustomCombobox
              value={motor.frecuencia}
              disabled={!isEditing}
              category="motor_frecuencia"
              defaultOptions={UNIVERSAL_FRECUENCIAS}
              sortMode="numeric"
              onChange={(val) => updateMotor('frecuencia', val)}
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Velocidad (RPM)</label>
            <CustomCombobox
              value={motor.velocidadRpm}
              disabled={!isEditing}
              allowCustom={true}
              defaultOptions={['1180 RPM', '1780 RPM', '3500 RPM']}
              sortMode="numeric"
              placeholder="Ej. 1780 RPM"
              onChange={(val) => updateMotor('velocidadRpm', val)}
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Factor de Servicio (FS)</label>
            <CustomCombobox
              value={motor.factorServicio}
              disabled={!isEditing}
              allowCustom={true}
              defaultOptions={['1.0', '1.15', '1.25']}
              sortMode="numeric"
              onChange={(val) => updateMotor('factorServicio', val)}
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Frame / Carcasa NEMA</label>
            <input
              type="text"
              disabled={!isEditing}
              value={motor.frameNema}
              onChange={(e) => updateMotor('frameNema', e.target.value)}
              placeholder="Ej. 324T"
              className="w-full min-h-[40px] px-3 py-2 bg-slate-900 border border-slate-700/80 focus:border-amber-500 rounded-xl text-xs font-mono text-slate-100 outline-none print:bg-white print:text-black print:border-slate-300"
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Puesta a Tierra Motor</label>
            <div className="grid grid-cols-2 gap-1.5">
              <CustomCombobox
                value={motor.poseeSpt}
                disabled={!isEditing}
                allowCustom={false}
                options={['Sí', 'No']}
                onChange={(val) => updateMotor('poseeSpt', val)}
              />
              <CustomCombobox
                value={motor.calibreSpt}
                disabled={!isEditing || motor.poseeSpt === 'No'}
                category="conductores"
                defaultOptions={UNIVERSAL_CONDUCTORES}
                sortMode="gauge"
                placeholder="Calibre"
                onChange={(val) => updateMotor('calibreSpt', val)}
              />
            </div>
          </div>
        </div>

        <div>
          <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
            Fotografía del Motor / Placa del Motor
          </label>
          <DualPhotoUploader
            value={motor.foto}
            disabled={!isEditing}
            onChange={(val) => {
              const next = { ...motor, foto: val };
              setMotor(next);
              triggerSave({ motor: next }, true);
            }}
            label="Foto del Motor Alimentado"
          />
        </div>
      </section>

      {/* OBSERVACIONES GENERALES */}
      <section className="bg-slate-950 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-2.5 print:bg-white print:border-slate-300 print:rounded-none">
        <div className="flex items-center gap-2">
          <FileText className="w-4 h-4 text-amber-400 print:text-slate-800" />
          <h2 className="text-xs font-black uppercase tracking-wider text-slate-100 print:text-slate-900">
            Observaciones de Campo
          </h2>
        </div>
        <textarea
          rows={3}
          disabled={!isEditing}
          value={observaciones}
          onChange={(e) => {
            setObservaciones(e.target.value);
            triggerSave({ observaciones: e.target.value });
          }}
          placeholder="Registrar novedades de operación, temperatura, ruido, estado de gabinete, vibración del motor..."
          className="w-full p-3 bg-slate-900 border border-slate-700/80 focus:border-amber-500 rounded-xl text-xs text-slate-100 outline-none resize-y print:bg-white print:text-black print:border-slate-300"
        />
      </section>
    </div>
  );
}
