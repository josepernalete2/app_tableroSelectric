import React, { useState, useMemo } from 'react';
import {
  Shield,
  Flame,
  Fuel,
  Leaf,
  Save,
  Printer,
  RotateCcw,
  Edit3,
  Loader2,
  Camera,
  FileText,
  CheckCircle2,
  AlertTriangle
} from 'lucide-react';
import useStore, { getElementCode } from '../store/useStore';
import { useConfirm } from '../context/ConfirmContext';
import ModalEditarIdElemento from './ModalEditarIdElemento';
import DualPhotoUploader from './DualPhotoUploader';
import CustomCombobox from './CustomCombobox';
import {
  ESTADO_CHECKLIST_OPTIONS,
  ESTADO_CHECKLIST_LABELS,
  getInspeccionConfig,
  normalizeInspeccionTipo,
  calcularTermografia,
  calcularSpat,
  calcularTanque,
  calcularResumenInspeccion
} from '../utils/inspeccionesConfig';

const TIPO_ICONS = {
  AMBIENTAL_FISICA: Leaf,
  TERMOGRAFICA: Flame,
  SISTEMA_ATERRAMIENTO: Shield,
  TANQUE_COMBUSTIBLE: Fuel
};

const TIPO_BADGE_STYLES = {
  AMBIENTAL_FISICA: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
  TERMOGRAFICA: 'bg-orange-500/15 text-orange-300 border-orange-500/40',
  SISTEMA_ATERRAMIENTO: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40',
  TANQUE_COMBUSTIBLE: 'bg-amber-500/15 text-amber-300 border-amber-500/40'
};

export default function SubestacionComponent({ subestacionData, onUpdate, readOnly = false }) {
  const { confirm: customConfirm } = useConfirm();
  const user = useStore((state) => state.user);
  const showToast = useStore((state) => state.showToast);
  const isAdmin = user?.role === 'ADMIN' || user?.role === 'admin';

  const [isEditIdModalOpen, setIsEditIdModalOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const tipoNormalizado = useMemo(
    () => normalizeInspeccionTipo(subestacionData?.tipoElemento, subestacionData),
    [subestacionData]
  );
  const config = useMemo(() => getInspeccionConfig(tipoNormalizado, subestacionData), [tipoNormalizado, subestacionData]);
  const resumen = useMemo(() => calcularResumenInspeccion(subestacionData || {}), [subestacionData]);

  if (!subestacionData) {
    return <div className="text-center p-8 text-slate-400">No hay datos de inspección seleccionados.</div>;
  }

  const nombre = subestacionData.nombre ?? '';
  const ubicacion = subestacionData.ubicacion ?? '';
  const fecha = subestacionData.fecha ?? '';
  const inspector = subestacionData.inspector ?? '';
  const estadoEntorno = (subestacionData.estadoEntorno && typeof subestacionData.estadoEntorno === 'object') ? subestacionData.estadoEntorno : {};
  const obrasCiviles = (subestacionData.obrasCiviles && typeof subestacionData.obrasCiviles === 'object') ? subestacionData.obrasCiviles : {};
  const equiposPrincipales = (subestacionData.equiposPrincipales && typeof subestacionData.equiposPrincipales === 'object') ? subestacionData.equiposPrincipales : {};
  const puestaTierra = (subestacionData.puestaTierra && typeof subestacionData.puestaTierra === 'object') ? subestacionData.puestaTierra : {};
  const edificioControl = (subestacionData.edificioControl && typeof subestacionData.edificioControl === 'object') ? subestacionData.edificioControl : {};
  const firmaInspector = subestacionData.firmaInspector ?? '';
  const firmaSupervisor = subestacionData.firmaSupervisor ?? '';

  const codigo = subestacionData.codigo || estadoEntorno.__codigo || getElementCode(subestacionData, tipoNormalizado);
  const primaryPhoto = subestacionData.foto || estadoEntorno.__foto || null;
  const secondaryPhoto = subestacionData.fotoSecundaria || estadoEntorno.__fotoSecundaria || null;
  const checklist = (obrasCiviles && typeof obrasCiviles === 'object' && obrasCiviles.__checklist) || {};
  const obsGenerales = edificioControl?.observacionesGenerales || '';

  const buildSafePatch = (patch = {}) => {
    const nextEntorno = {
      ...(estadoEntorno || {}),
      ...(patch.estadoEntorno || {}),
      __tipoElemento: tipoNormalizado,
      __codigo: codigo
    };
    if (patch.foto !== undefined) {
      nextEntorno.__foto = patch.foto;
    } else if (nextEntorno.__foto === undefined && primaryPhoto) {
      nextEntorno.__foto = primaryPhoto;
    }
    if (patch.fotoSecundaria !== undefined) {
      nextEntorno.__fotoSecundaria = patch.fotoSecundaria;
    }

    return {
      ...subestacionData,
      ...patch,
      tipoElemento: tipoNormalizado,
      codigo,
      estadoEntorno: nextEntorno
    };
  };

  const updateField = (field, value) => {
    if (readOnly || !onUpdate) return;
    onUpdate(buildSafePatch({ [field]: value }));
  };

  const updateNested = (sectionKey, field, value) => {
    if (readOnly || !onUpdate) return;
    const currentSection = subestacionData[sectionKey] || {};
    const nextSection = { ...currentSection, [field]: value };

    // Cálculos automáticos en caliente
    if (sectionKey === 'equiposPrincipales' && tipoNormalizado === 'TERMOGRAFICA') {
      const calc = calcularTermografia(nextSection);
      nextSection.deltaT = calc.deltaT;
      nextSection.severidadNeta = calc.severidadNeta;
    } else if (sectionKey === 'puestaTierra' && tipoNormalizado === 'SISTEMA_ATERRAMIENTO') {
      const calc = calcularSpat(nextSection);
      nextSection.cumplimientoIeee80 = calc.cumplimientoIeee80;
    } else if (sectionKey === 'estadoEntorno' && tipoNormalizado === 'TANQUE_COMBUSTIBLE') {
      const calc = calcularTanque(nextSection);
      nextSection.litrosActuales = calc.litrosActuales;
      nextSection.autonomiaHorasCalculada = calc.autonomiaHorasCalculada;
    }

    onUpdate(buildSafePatch({ [sectionKey]: nextSection }));
  };

  const updateChecklistItem = (key, field, value) => {
    if (readOnly || !onUpdate) return;
    const prevItem = checklist[key] || { estado: '', observacion: '' };
    const nextChecklist = {
      ...checklist,
      [key]: {
        ...prevItem,
        [field]: value
      }
    };
    onUpdate(
      buildSafePatch({
        obrasCiviles: {
          ...(obrasCiviles || {}),
          __checklist: nextChecklist
        }
      })
    );
  };

  const handleSaveCambios = async () => {
    if (readOnly || isSaving || !onUpdate) return;
    setIsSaving(true);
    try {
      const res = await Promise.resolve(onUpdate(buildSafePatch({})));
      const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
      if (res && res.ok === false) {
        showToast?.(res.error || 'Error al guardar cambios en el servidor.', 'error');
      } else if (!isOnline) {
        showToast?.('Guardado localmente (pendiente de sincronizar)', 'info');
      } else {
        showToast?.('Inspección guardada correctamente', 'success');
      }
    } catch (err) {
      showToast?.(err?.message || 'Error al guardar la inspección.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleLimpiarFormulario = async () => {
    if (readOnly || !onUpdate) return;
    const confirmed = await customConfirm({
      title: 'Limpiar Inspección',
      message: '¿Deseas reiniciar los campos técnicos, checklist y observaciones de esta inspección?',
      confirmText: 'Sí, Limpiar',
      cancelText: 'Cancelar',
      type: 'warning'
    });
    if (!confirmed) return;

    onUpdate(
      buildSafePatch({
        ubicacion: '',
        inspector: '',
        foto: null,
        fotoSecundaria: null,
        estadoEntorno: {
          __tipoElemento: tipoNormalizado,
          __codigo: codigo,
          __foto: null,
          __fotoSecundaria: null
        },
        obrasCiviles: { __checklist: {} },
        equiposPrincipales: {},
        puestaTierra: {},
        edificioControl: { observacionesGenerales: '' },
        firmaInspector: '',
        firmaSupervisor: ''
      })
    );
  };

  const IconComp = TIPO_ICONS[tipoNormalizado] || Shield;
  const badgeCls = TIPO_BADGE_STYLES[tipoNormalizado] || TIPO_BADGE_STYLES.AMBIENTAL_FISICA;

  const termCalc = calcularTermografia(equiposPrincipales);
  const spatCalc = calcularSpat(puestaTierra);
  const tkCalc = calcularTanque(estadoEntorno);

  return (
    <div className="w-full max-w-full overflow-x-hidden space-y-5 pb-12 print:space-y-3 print:pb-0">
      {/* CABECERA COMPACTA Y RESPONSIVA PARA TABLET */}
      <section className="bg-slate-950 border border-slate-800 rounded-2xl p-3.5 sm:p-5 space-y-4 shadow-lg print:bg-white print:border-slate-300 print:rounded-none print:shadow-none">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3 print:border-slate-300">
          <div className="flex items-center gap-3 min-w-0">
            <div className={`p-2.5 rounded-xl border shrink-0 ${badgeCls} print:border-slate-400 print:text-slate-900`}>
              <IconComp className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!isAdmin || readOnly}
                  onClick={() => isAdmin && !readOnly && setIsEditIdModalOpen(true)}
                  className={`font-mono font-black text-xs px-2.5 py-0.5 rounded-lg border flex items-center gap-1.5 ${badgeCls} ${
                    isAdmin && !readOnly ? 'cursor-pointer hover:brightness-110' : 'cursor-default'
                  }`}
                  title={isAdmin ? 'Editar ID visual (Solo Admin)' : 'Código de inspección'}
                >
                  <span>{codigo}</span>
                  {isAdmin && !readOnly && <Edit3 className="w-3 h-3 no-print" />}
                </button>
                <span className="text-xs font-black uppercase tracking-wider text-slate-100 print:text-slate-950 truncate">
                  {config.titulo}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5 font-mono print:text-slate-700">
                {config.normativa} · {resumen.resumen}
              </p>
            </div>
          </div>

          {!readOnly && (
            <div className="flex flex-wrap items-center gap-2 no-print">
              <button
                type="button"
                onClick={handleSaveCambios}
                disabled={isSaving}
                className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs flex items-center gap-1.5 cursor-pointer shadow-sm disabled:opacity-50"
              >
                {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>Guardar</span>
              </button>
              <button
                type="button"
                onClick={handleLimpiarFormulario}
                className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                title="Limpiar campos de la inspección"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Limpiar</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                title="Imprimir / Guardar PDF"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>PDF</span>
              </button>
            </div>
          )}
        </div>

        {/* Fila única compacta de metadatos */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="min-w-0">
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Nombre de la Inspección</label>
            <input
              type="text"
              disabled={readOnly}
              value={nombre ?? ''}
              onChange={(e) => updateField('nombre', e.target.value)}
              placeholder={`Ej. ${config.tituloCorto} Sala Principal`}
              className="w-full min-h-[40px] px-3 py-2 bg-slate-900 border border-slate-700/80 focus:border-amber-500 rounded-xl text-xs font-mono text-slate-100 outline-none print:bg-white print:text-black print:border-slate-300"
            />
          </div>
          <div className="min-w-0">
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Ubicación / Área</label>
            <input
              type="text"
              disabled={readOnly}
              value={ubicacion ?? ''}
              onChange={(e) => updateField('ubicacion', e.target.value)}
              placeholder="Ej. Sala Eléctrica N° 1"
              className="w-full min-h-[40px] px-3 py-2 bg-slate-900 border border-slate-700/80 focus:border-amber-500 rounded-xl text-xs font-mono text-slate-100 outline-none print:bg-white print:text-black print:border-slate-300"
            />
          </div>
          <div className="min-w-0">
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Fecha</label>
            <input
              type="date"
              disabled={readOnly}
              value={fecha ?? ''}
              onChange={(e) => updateField('fecha', e.target.value)}
              className="w-full min-h-[40px] px-3 py-2 bg-slate-900 border border-slate-700/80 focus:border-amber-500 rounded-xl text-xs font-mono text-slate-100 outline-none print:bg-white print:text-black print:border-slate-300"
            />
          </div>
          <div className="min-w-0">
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Inspector</label>
            <input
              type="text"
              disabled={readOnly}
              value={inspector ?? ''}
              onChange={(e) => updateField('inspector', e.target.value)}
              placeholder="Nombre del Inspector"
              className="w-full min-h-[40px] px-3 py-2 bg-slate-900 border border-slate-700/80 focus:border-amber-500 rounded-xl text-xs font-mono text-slate-100 outline-none print:bg-white print:text-black print:border-slate-300"
            />
          </div>
        </div>
      </section>

      {/* BLOQUE TÉCNICO ESPECÍFICO SEGÚN TIPO */}
      {tipoNormalizado === 'TERMOGRAFICA' && (
        <section className="bg-slate-950 border border-orange-500/30 rounded-2xl p-3.5 sm:p-5 space-y-4 print:bg-white print:border-slate-300 print:rounded-none">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5 print:border-slate-300">
            <h2 className="text-xs font-black uppercase tracking-wider text-orange-300 print:text-slate-950 flex items-center gap-2">
              <Flame className="w-4 h-4" />
              <span>Datos de Captura Termográfica (NETA MTS)</span>
            </h2>
            {termCalc.deltaT !== null && (
              <span
                className={`text-xs font-mono font-black px-2.5 py-1 rounded-lg border ${
                  termCalc.severidadNeta === 'CRITICA' || termCalc.severidadNeta === 'ALTA'
                    ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                    : termCalc.severidadNeta === 'MODERADA'
                      ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                      : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                }`}
              >
                ΔT = {termCalc.deltaT} °C · {termCalc.severidadNeta}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="sm:col-span-2 min-w-0">
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Equipo / Punto Evaluado</label>
              <input
                type="text"
                disabled={readOnly}
                value={equiposPrincipales.equipoEvaluado || ''}
                onChange={(e) => updateNested('equiposPrincipales', 'equipoEvaluado', e.target.value)}
                placeholder="Ej. Breaker Principal Tablero General - Fase B"
                className="w-full min-h-[40px] px-3 py-2 bg-slate-900 border border-slate-700/80 focus:border-amber-500 rounded-xl text-xs font-mono text-slate-100 outline-none print:bg-white print:text-black print:border-slate-300"
              />
            </div>

            <div className="min-w-0">
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Modelo de Cámara IR</label>
              <input
                type="text"
                disabled={readOnly}
                value={equiposPrincipales.camaraModelo || ''}
                onChange={(e) => updateNested('equiposPrincipales', 'camaraModelo', e.target.value)}
                placeholder="Ej. FLIR E6 / Fluke TiS55"
                className="w-full min-h-[40px] px-3 py-2 bg-slate-900 border border-slate-700/80 focus:border-amber-500 rounded-xl text-xs font-mono text-slate-100 outline-none print:bg-white print:text-black print:border-slate-300"
              />
            </div>

            <div className="min-w-0">
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Emisividad (ε)</label>
              <input
                type="number"
                step="0.01"
                min="0.1"
                max="1"
                disabled={readOnly}
                value={equiposPrincipales.emisividad ?? '0.95'}
                onChange={(e) => updateNested('equiposPrincipales', 'emisividad', e.target.value)}
                className="w-full min-h-[40px] px-3 py-2 bg-slate-900 border border-slate-700/80 focus:border-amber-500 rounded-xl text-xs font-mono text-slate-100 outline-none print:bg-white print:text-black print:border-slate-300"
              />
            </div>

            <div className="min-w-0">
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Condición de Carga</label>
              <CustomCombobox
                value={equiposPrincipales.condicionCarga || ''}
                disabled={readOnly}
                allowCustom={false}
                options={['Sin carga', 'Carga parcial', 'Carga nominal']}
                placeholder="Seleccionar..."
                onChange={(val) => updateNested('equiposPrincipales', 'condicionCarga', val)}
              />
            </div>

            <div className="min-w-0">
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Temp. Ambiente (°C)</label>
              <input
                type="number"
                step="0.1"
                disabled={readOnly}
                value={equiposPrincipales.tempAmbiente ?? ''}
                onChange={(e) => updateNested('equiposPrincipales', 'tempAmbiente', e.target.value)}
                placeholder="Ej. 28.5"
                className="w-full min-h-[40px] px-3 py-2 bg-slate-900 border border-slate-700/80 focus:border-amber-500 rounded-xl text-xs font-mono text-slate-100 outline-none print:bg-white print:text-black print:border-slate-300"
              />
            </div>

            <div className="min-w-0">
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Temp. Referencia (°C)</label>
              <input
                type="number"
                step="0.1"
                disabled={readOnly}
                value={equiposPrincipales.tempReferencia ?? ''}
                onChange={(e) => updateNested('equiposPrincipales', 'tempReferencia', e.target.value)}
                placeholder="Ej. 36.0"
                className="w-full min-h-[40px] px-3 py-2 bg-slate-900 border border-slate-700/80 focus:border-amber-500 rounded-xl text-xs font-mono text-sky-300 outline-none print:bg-white print:text-black print:border-slate-300"
              />
            </div>

            <div className="min-w-0">
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Temp. Punto Caliente (°C)</label>
              <input
                type="number"
                step="0.1"
                disabled={readOnly}
                value={equiposPrincipales.tempPuntoCaliente ?? ''}
                onChange={(e) => updateNested('equiposPrincipales', 'tempPuntoCaliente', e.target.value)}
                placeholder="Ej. 62.4"
                className="w-full min-h-[40px] px-3 py-2 bg-slate-900 border border-slate-700/80 focus:border-amber-500 rounded-xl text-xs font-mono font-bold text-orange-300 outline-none print:bg-white print:text-black print:border-slate-300"
              />
            </div>
          </div>
        </section>
      )}

      {tipoNormalizado === 'SISTEMA_ATERRAMIENTO' && (
        <section className="bg-slate-950 border border-cyan-500/30 rounded-2xl p-3.5 sm:p-5 space-y-4 print:bg-white print:border-slate-300 print:rounded-none">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5 print:border-slate-300">
            <h2 className="text-xs font-black uppercase tracking-wider text-cyan-300 print:text-slate-950 flex items-center gap-2">
              <Shield className="w-4 h-4" />
              <span>Datos de Medición SPAT (IEEE Std 80 / 81)</span>
            </h2>
            {spatCalc.resistenciaNum !== null && (
              <span
                className={`text-xs font-mono font-black px-2.5 py-1 rounded-lg border ${
                  spatCalc.resistenciaNum > 10
                    ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                    : spatCalc.resistenciaNum > 5
                      ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                      : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                }`}
              >
                {spatCalc.resistenciaNum} Ω · {spatCalc.cumplimientoIeee80}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div className="min-w-0">
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Resistencia Medida (Ω)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                disabled={readOnly}
                value={puestaTierra.resistenciaOhms ?? ''}
                onChange={(e) => updateNested('puestaTierra', 'resistenciaOhms', e.target.value)}
                placeholder="Ej. 3.4"
                className="w-full min-h-[40px] px-3 py-2 bg-slate-900 border border-slate-700/80 focus:border-amber-500 rounded-xl text-xs font-mono font-bold text-cyan-300 outline-none print:bg-white print:text-black print:border-slate-300"
              />
            </div>

            <div className="min-w-0">
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Método de Medición</label>
              <CustomCombobox
                value={puestaTierra.metodoMedicion || ''}
                disabled={readOnly}
                allowCustom={true}
                defaultOptions={['Caída de Potencial 62%', '3 Puntos', 'Pinza de Tierra', 'Wenner']}
                sortMode="none"
                placeholder="Seleccionar método..."
                onChange={(val) => updateNested('puestaTierra', 'metodoMedicion', val)}
              />
            </div>

            <div className="min-w-0">
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Tipo de Sistema</label>
              <CustomCombobox
                value={puestaTierra.tipoSistemaPat || ''}
                disabled={readOnly}
                allowCustom={true}
                defaultOptions={['Malla con varillas', 'Pozo individual', 'Anillo perimetral', 'Malla profunda']}
                sortMode="none"
                placeholder="Seleccionar tipo..."
                onChange={(val) => updateNested('puestaTierra', 'tipoSistemaPat', val)}
              />
            </div>

            <div className="min-w-0">
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Tipo de Unión</label>
              <CustomCombobox
                value={puestaTierra.tipoUnion || ''}
                disabled={readOnly}
                allowCustom={true}
                defaultOptions={['Soldadura exotérmica', 'Conector mecánico bronce', 'Terminal a compresión']}
                sortMode="none"
                placeholder="Seleccionar unión..."
                onChange={(val) => updateNested('puestaTierra', 'tipoUnion', val)}
              />
            </div>

            <div className="min-w-0">
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Telurómetro Utilizado</label>
              <input
                type="text"
                disabled={readOnly}
                value={puestaTierra.telurometro || ''}
                onChange={(e) => updateNested('puestaTierra', 'telurometro', e.target.value)}
                placeholder="Ej. Fluke 1625-2 / Megger DET4TC2"
                className="w-full min-h-[40px] px-3 py-2 bg-slate-900 border border-slate-700/80 focus:border-amber-500 rounded-xl text-xs font-mono text-slate-100 outline-none print:bg-white print:text-black print:border-slate-300"
              />
            </div>

            <div className="min-w-0">
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Condición del Terreno</label>
              <CustomCombobox
                value={puestaTierra.condicionTerreno || ''}
                disabled={readOnly}
                allowCustom={true}
                defaultOptions={['Seco', 'Húmedo', 'Rocoso', 'Arcilloso']}
                sortMode="none"
                placeholder="Seleccionar condición..."
                onChange={(val) => updateNested('puestaTierra', 'condicionTerreno', val)}
              />
            </div>
          </div>
        </section>
      )}

      {tipoNormalizado === 'TANQUE_COMBUSTIBLE' && (
        <section className="bg-slate-950 border border-amber-500/30 rounded-2xl p-3.5 sm:p-5 space-y-4 print:bg-white print:border-slate-300 print:rounded-none">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5 print:border-slate-300">
            <h2 className="text-xs font-black uppercase tracking-wider text-amber-300 print:text-slate-950 flex items-center gap-2">
              <Fuel className="w-4 h-4" />
              <span>Capacidad, Nivel y Autonomía del Tanque (NFPA 30)</span>
            </h2>
            <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
              {tkCalc.litrosActuales !== null && (
                <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-300 border border-amber-500/40 font-black">
                  {tkCalc.litrosActuales.toLocaleString('es-VE')} L actuales
                </span>
              )}
              {tkCalc.autonomiaHorasCalculada !== null && (
                <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 font-black">
                  Autonomía: {tkCalc.autonomiaHorasCalculada} h
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="min-w-0">
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Tipo de Combustible</label>
              <CustomCombobox
                value={estadoEntorno.tipoCombustible || ''}
                disabled={readOnly}
                allowCustom={true}
                defaultOptions={['Diésel / Gasoil', 'Gasolina', 'Gas']}
                sortMode="none"
                placeholder="Seleccionar..."
                onChange={(val) => updateNested('estadoEntorno', 'tipoCombustible', val)}
              />
            </div>

            <div className="min-w-0">
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Capacidad Total (L)</label>
              <input
                type="number"
                min="0"
                step="any"
                disabled={readOnly}
                value={estadoEntorno.capacidadTotalLitros ?? ''}
                onChange={(e) => updateNested('estadoEntorno', 'capacidadTotalLitros', e.target.value)}
                placeholder="Ej. 2000"
                className="w-full min-h-[40px] px-3 py-2 bg-slate-900 border border-slate-700/80 focus:border-amber-500 rounded-xl text-xs font-mono text-slate-100 outline-none print:bg-white print:text-black print:border-slate-300"
              />
            </div>

            <div className="min-w-0">
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Nivel Actual (%)</label>
              <input
                type="number"
                min="0"
                max="100"
                step="any"
                disabled={readOnly}
                value={estadoEntorno.nivelActualPorcentaje ?? ''}
                onChange={(e) => updateNested('estadoEntorno', 'nivelActualPorcentaje', e.target.value)}
                placeholder="Ej. 75"
                className="w-full min-h-[40px] px-3 py-2 bg-slate-900 border border-slate-700/80 focus:border-amber-500 rounded-xl text-xs font-mono font-bold text-amber-300 outline-none print:bg-white print:text-black print:border-slate-300"
              />
            </div>

            <div className="min-w-0">
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Consumo Gen. (L/h)</label>
              <input
                type="number"
                min="0"
                step="any"
                disabled={readOnly}
                value={estadoEntorno.consumoGeneradorLh ?? ''}
                onChange={(e) => updateNested('estadoEntorno', 'consumoGeneradorLh', e.target.value)}
                placeholder="Ej. 83.3"
                className="w-full min-h-[40px] px-3 py-2 bg-slate-900 border border-slate-700/80 focus:border-amber-500 rounded-xl text-xs font-mono text-slate-100 outline-none print:bg-white print:text-black print:border-slate-300"
              />
            </div>

            <div className="min-w-0">
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Dique Contención ≥ 110%</label>
              <CustomCombobox
                value={estadoEntorno.diqueContencionEstado || ''}
                disabled={readOnly}
                allowCustom={false}
                options={['Sí - Conforme', 'Sí - Con observaciones', 'No posee']}
                placeholder="Seleccionar..."
                onChange={(val) => updateNested('estadoEntorno', 'diqueContencionEstado', val)}
              />
            </div>
          </div>
        </section>
      )}

      {/* CHECKLIST PROPIO DE LA INSPECCIÓN (RESPONSIVO PARA CUALQUIER TABLET) */}
      <div className="space-y-4">
        {config.secciones.map((seccion) => (
          <section
            key={seccion.id}
            className="bg-slate-950 border border-slate-800 rounded-2xl overflow-hidden shadow-md print:bg-white print:border-slate-300 print:rounded-none print:shadow-none"
          >
            <div className="px-4 py-3 bg-slate-900/80 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 print:bg-slate-100 print:border-slate-300">
              <h3 className="text-xs font-black uppercase tracking-wider text-amber-400 print:text-slate-950">
                {seccion.titulo}
              </h3>
              <span className="text-[10px] font-mono text-slate-400 print:text-slate-700">
                B: Bueno · R: Regular · M: Malo · N/A
              </span>
            </div>

            <div className="divide-y divide-slate-800/80 print:divide-slate-200">
              {seccion.preguntas.map((preg) => {
                const current = checklist[preg.key] || { estado: '', observacion: '' };
                return (
                  <div
                    key={preg.key}
                    className="p-3 sm:px-4 sm:py-3 grid grid-cols-1 lg:grid-cols-12 gap-2.5 lg:gap-3 items-center hover:bg-slate-900/30 print:hover:bg-transparent"
                  >
                    <div className="lg:col-span-5 text-xs font-semibold text-slate-200 print:text-slate-950 leading-snug">
                      {preg.label}
                    </div>

                    <div className="lg:col-span-3 flex flex-wrap items-center gap-1.5">
                      {readOnly ? (
                        <span
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                            current.estado === 'B'
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40 print:text-emerald-800'
                              : current.estado === 'R'
                                ? 'bg-amber-500/15 text-amber-300 border-amber-500/40 print:text-amber-800'
                                : current.estado === 'M'
                                  ? 'bg-rose-500/15 text-rose-300 border-rose-500/40 print:text-rose-800'
                                  : 'bg-slate-800 text-slate-400 border-slate-700 print:text-slate-700'
                          }`}
                        >
                          {ESTADO_CHECKLIST_LABELS[current.estado] || 'Sin evaluar'}
                        </span>
                      ) : (
                        ESTADO_CHECKLIST_OPTIONS.map((opt) => {
                          const active = current.estado === opt.id;
                          const activeCls =
                            opt.id === 'B'
                              ? 'bg-emerald-500 text-slate-950 border-emerald-400 font-black'
                              : opt.id === 'R'
                                ? 'bg-amber-500 text-slate-950 border-amber-400 font-black'
                                : opt.id === 'M'
                                  ? 'bg-rose-500 text-white border-rose-400 font-black'
                                  : 'bg-slate-600 text-white border-slate-500 font-black';
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => updateChecklistItem(preg.key, 'estado', active ? '' : opt.id)}
                              className={`px-2.5 py-1.5 min-h-[34px] rounded-lg text-[11px] font-mono border transition-colors cursor-pointer ${
                                active
                                  ? activeCls
                                  : 'bg-slate-900 text-slate-400 border-slate-700/80 hover:border-slate-500 hover:text-slate-200'
                              }`}
                              title={opt.label}
                            >
                              {opt.short}
                            </button>
                          );
                        })
                      )}
                    </div>

                    <div className="lg:col-span-4 min-w-0">
                      <input
                        type="text"
                        disabled={readOnly}
                        value={current.observacion || ''}
                        onChange={(e) => updateChecklistItem(preg.key, 'observacion', e.target.value)}
                        placeholder="Observación específica..."
                        className="w-full min-h-[36px] px-2.5 py-1.5 bg-slate-900 border border-slate-700/80 focus:border-amber-500 rounded-xl text-xs text-slate-200 placeholder-slate-500 outline-none print:bg-white print:text-black print:border-slate-300"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>

      {/* OBSERVACIONES GENERALES / CONCLUSIÓN */}
      <section className="bg-slate-950 border border-slate-800 rounded-2xl p-3.5 sm:p-5 space-y-2.5 print:bg-white print:border-slate-300 print:rounded-none">
        <div className="flex items-center gap-2">
          <FileText className="w-4 h-4 text-amber-400 print:text-slate-800" />
          <h3 className="text-xs font-black uppercase tracking-wider text-slate-100 print:text-slate-950">
            Observaciones Generales / Conclusión de la Inspección
          </h3>
        </div>
        <textarea
          rows={3}
          disabled={readOnly}
          value={obsGenerales ?? ''}
          onChange={(e) => updateNested('edificioControl', 'observacionesGenerales', e.target.value)}
          placeholder="Registrar conclusiones técnicas, hallazgos relevantes o acciones correctivas recomendadas..."
          className="w-full p-3 bg-slate-900 border border-slate-700/80 focus:border-amber-500 rounded-xl text-xs text-slate-100 outline-none resize-y print:bg-white print:text-black print:border-slate-300"
        />
      </section>

      {/* REGISTRO FOTOGRÁFICO */}
      <section className="bg-slate-950 border border-slate-800 rounded-2xl p-3.5 sm:p-5 space-y-3 print:bg-white print:border-slate-300 print:rounded-none">
        <div className="flex items-center gap-2 border-b border-slate-800 pb-2 print:border-slate-300">
          <Camera className="w-4 h-4 text-amber-400 print:text-slate-800" />
          <h3 className="text-xs font-black uppercase tracking-wider text-slate-100 print:text-slate-950">
            Registro Fotográfico de Evidencia
          </h3>
        </div>

        {tipoNormalizado === 'TERMOGRAFICA' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <span className="block text-[10px] font-bold uppercase text-orange-300 print:text-slate-900">
                1. Foto Termográfica (IR)
              </span>
              <DualPhotoUploader
                value={primaryPhoto}
                disabled={readOnly}
                onChange={(val) => updateField('foto', val)}
                label="Imagen Termográfica IR"
              />
            </div>
            <div className="space-y-1.5">
              <span className="block text-[10px] font-bold uppercase text-sky-300 print:text-slate-900">
                2. Foto Visual del Punto Evaluado
              </span>
              <DualPhotoUploader
                value={secondaryPhoto}
                disabled={readOnly}
                onChange={(val) => updateField('fotoSecundaria', val)}
                label="Fotografía Visual del Punto"
              />
            </div>
          </div>
        ) : (
          <DualPhotoUploader
            value={primaryPhoto}
            disabled={readOnly}
            onChange={(val) => updateField('foto', val)}
            label={`Fotografía de ${config.tituloCorto}`}
          />
        )}
      </section>

      {/* FIRMAS */}
      <section className="bg-slate-950 border border-slate-800 rounded-2xl p-4 sm:p-5 print:bg-white print:border-slate-300 print:rounded-none">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          <div className="flex flex-col gap-1.5 items-center text-center">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wide print:text-slate-950">
              Firma del Inspector Responsable
            </span>
            <input
              type="text"
              disabled={readOnly}
              value={firmaInspector ?? ''}
              onChange={(e) => updateField('firmaInspector', e.target.value)}
              className="w-full max-w-xs bg-slate-900 border border-slate-800 focus:border-amber-500 rounded-xl px-3 py-2 text-xs text-slate-100 outline-none h-10 text-center no-print"
              placeholder="Nombre / Firma del Inspector"
            />
            <div className="hidden print:block w-48 border-b-2 border-slate-900 mt-6 mb-0.5" />
            <span className="hidden print:block text-[10px] font-black text-slate-950">
              {firmaInspector || inspector || '—'}
            </span>
          </div>

          <div className="flex flex-col gap-1.5 items-center text-center">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wide print:text-slate-950">
              Firma / Sello del Supervisor / Cliente
            </span>
            <input
              type="text"
              disabled={readOnly}
              value={firmaSupervisor ?? ''}
              onChange={(e) => updateField('firmaSupervisor', e.target.value)}
              className="w-full max-w-xs bg-slate-900 border border-slate-800 focus:border-amber-500 rounded-xl px-3 py-2 text-xs text-slate-100 outline-none h-10 text-center no-print"
              placeholder="Nombre / Sello del Supervisor"
            />
            <div className="hidden print:block w-48 border-b-2 border-slate-900 mt-6 mb-0.5" />
            <span className="hidden print:block text-[10px] font-black text-slate-950">
              {firmaSupervisor || '—'}
            </span>
          </div>
        </div>
      </section>

      <ModalEditarIdElemento
        isOpen={isEditIdModalOpen}
        onClose={() => setIsEditIdModalOpen(false)}
        elemento={subestacionData}
        tipoElemento={tipoNormalizado}
        proyectoId={subestacionData?.proyectoId}
      />
    </div>
  );
}
