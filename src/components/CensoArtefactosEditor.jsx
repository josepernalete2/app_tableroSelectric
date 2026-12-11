import React, { useState, useEffect, useMemo } from 'react';
import { Zap, Plus, Minus, Trash2, Layers } from 'lucide-react';
import useStore from '../store/useStore';
import { calcularCensoCarga } from '../utils/calculoCensoCarga';
import { resolveCatalogoArtefactos, buildCatalogoArtefactosOptions } from '../utils/universalLists';
import CustomCombobox from './CustomCombobox';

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

export default function CensoArtefactosEditor({
  items = [],
  onChange,
  defaultArea = 'General',
  title = 'Artefactos / Cargas Alimentadas (Censo de Carga)',
  readOnly = false
}) {
  const {
    catalogoArtefactos = [],
    fetchCatalogoArtefactos,
    createCatalogoArtefacto,
    showToast
  } = useStore();

  const resolvedDefaultArea = String(defaultArea || 'General').trim() || 'General';

  const [catFiltro, setCatFiltro] = useState('TODAS');
  const [quickNombre, setQuickNombre] = useState('');
  const [quickSlug, setQuickSlug] = useState('');
  const [quickCategoria, setQuickCategoria] = useState('General');
  const [quickCantidad, setQuickCantidad] = useState(1);
  const [quickWatts, setQuickWatts] = useState('');
  const [quickHorasDia, setQuickHorasDia] = useState('8');
  const [quickDiasMes, setQuickDiasMes] = useState('30');
  const [quickArea, setQuickArea] = useState(resolvedDefaultArea);
  const [guardarEnCatalogo, setGuardarEnCatalogo] = useState(false);

  useEffect(() => {
    if (catalogoArtefactos.length === 0) {
      fetchCatalogoArtefactos?.();
    }
  }, [catalogoArtefactos.length, fetchCatalogoArtefactos]);

  useEffect(() => {
    setQuickArea((prev) => (!prev || prev === 'General' ? resolvedDefaultArea : prev));
  }, [resolvedDefaultArea]);

  const calculo = useMemo(
    () => calcularCensoCarga({ items: Array.isArray(items) ? items : [], diasMes: 30 }),
    [items]
  );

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
    return catalogoEfectivo.find(
      (a) => String(a.nombre || '').trim().toLowerCase() === q
    ) || null;
  }, [catalogoEfectivo, quickNombre]);

  const areasUsadas = useMemo(() => {
    const set = new Set([resolvedDefaultArea, 'General']);
    (items || []).forEach((i) => {
      if (i?.area && String(i.area).trim()) set.add(String(i.area).trim());
    });
    return Array.from(set);
  }, [items, resolvedDefaultArea]);

  const emitUpdatedItems = (rawNextItems) => {
    const nextCalc = calcularCensoCarga({ items: rawNextItems, diasMes: 30 });
    const enriched = nextCalc.itemsCalculados.map((it) => ({
      ...it,
      esArtefacto: true,
      tipo: 'ARTEFACTO',
      codigo: it.codigo || '',
      diasMes: Number(it.diasMes) > 0 ? Number(it.diasMes) : (Number(it.diasMesEfectivos) || 30)
    }));
    onChange?.(enriched, nextCalc);
  };

  const handleSelectCatalogItem = (val) => {
    setQuickNombre(val);
    const match = catalogoEfectivo.find(
      (a) => String(a.nombre || '').trim().toLowerCase() === String(val || '').trim().toLowerCase()
    );
    if (match) {
      setQuickSlug(match.slug || '');
      setQuickCategoria(match.categoria || 'General');
      setQuickWatts(String(match.watts ?? ''));
      setQuickHorasDia(String(match.horasDia ?? '8'));
      setGuardarEnCatalogo(false);
    } else {
      setQuickSlug('');
    }
  };

  const handleAgregarItem = async () => {
    if (readOnly) return;
    const cleanNombre = quickNombre.trim();
    if (!cleanNombre) {
      showToast?.('Escribe o selecciona un artefacto', 'warning');
      return;
    }

    const cant = Math.max(1, Number(quickCantidad) || 1);
    const watts = Math.max(0, Number(quickWatts) || 0);
    const horasDia = Math.max(0, Number(quickHorasDia) || 0);
    const diasMesVal = Math.max(1, Number(quickDiasMes) || 30);
    const areaVal = String(quickArea || '').trim() || resolvedDefaultArea;

    if (guardarEnCatalogo && !exactCatalogMatch) {
      try {
        await createCatalogoArtefacto?.({
          nombre: cleanNombre,
          categoria: quickCategoria || 'General',
          perfil: 'COMERCIAL',
          watts,
          horasDia: horasDia > 0 ? horasDia : 1
        });
      } catch (err) {
        console.warn('[CensoArtefactosEditor] No se pudo guardar en catálogo BD:', err);
      }
    }

    const currentItems = Array.isArray(items) ? items : [];
    const nuevoItem = {
      id: `ci_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      esArtefacto: true,
      tipo: 'ARTEFACTO',
      codigo: '',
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

    emitUpdatedItems([...currentItems, nuevoItem]);
    setQuickNombre('');
    setQuickSlug('');
    setQuickCantidad(1);
    setQuickWatts('');
    setGuardarEnCatalogo(false);
  };

  const handleQuickKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleAgregarItem();
    }
  };

  const handleUpdateItemField = (itemId, field, value) => {
    const nextItems = (items || []).map((item) =>
      item.id === itemId ? { ...item, [field]: value } : item
    );
    emitUpdatedItems(nextItems);
  };

  const handleDeleteItem = (itemId) => {
    const nextItems = (items || []).filter((item) => item.id !== itemId);
    emitUpdatedItems(nextItems);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Layers className="w-4 h-4 text-amber-400" />
          <span className="text-xs font-black text-slate-100 uppercase tracking-wider">
            {title}
          </span>
        </div>
        <span className="text-[11px] font-mono text-amber-400 font-bold">
          {calculo.itemsCalculados.length} fila(s) · {calculo.totalWatts.toLocaleString('es-VE')} W
        </span>
      </div>

      {/* Barra de ingreso rápido (idéntica al Censo de Carga) */}
      {!readOnly && (
        <div className="bg-slate-950 border border-slate-800 rounded-2xl p-3.5 space-y-3 shadow-inner">
          {/* Píldoras de categoría */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
            {CATEGORIA_PILLS.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCatFiltro(cat.id)}
                className={`px-2.5 py-1 rounded-full text-[10.5px] font-bold whitespace-nowrap cursor-pointer transition-colors shrink-0 border ${
                  catFiltro === cat.id
                    ? 'bg-amber-500 text-slate-950 border-amber-400'
                    : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-700'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2 items-end">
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
                  className="px-2 py-2 text-slate-300 hover:bg-slate-800 hover:text-amber-400 cursor-pointer shrink-0"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <input
                  type="number"
                  min="1"
                  step="any"
                  value={quickCantidad}
                  onChange={(e) => setQuickCantidad(e.target.value)}
                  onKeyDown={handleQuickKeyDown}
                  className="w-full text-center bg-transparent text-xs font-mono font-bold text-slate-100 outline-none"
                />
                <button
                  type="button"
                  onClick={() => setQuickCantidad((c) => (Number(c) || 0) + 1)}
                  className="px-2 py-2 text-slate-300 hover:bg-slate-800 hover:text-amber-400 cursor-pointer shrink-0"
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
                onKeyDown={handleQuickKeyDown}
                placeholder="W"
                className="w-full px-2 py-2 bg-slate-900 border border-slate-700 focus:border-amber-500 rounded-xl text-xs font-mono text-amber-300 outline-none min-h-[40px]"
              />
            </div>

            {/* 4. Hrs/día */}
            <div className="lg:col-span-1">
              <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Hrs/día</label>
              <input
                type="number"
                min="0"
                max="24"
                step="any"
                value={quickHorasDia}
                onChange={(e) => setQuickHorasDia(e.target.value)}
                onKeyDown={handleQuickKeyDown}
                className="w-full px-2 py-2 bg-slate-900 border border-slate-700 focus:border-amber-500 rounded-xl text-xs font-mono text-sky-300 outline-none min-h-[40px]"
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
                onKeyDown={handleQuickKeyDown}
                placeholder="30"
                className="w-full px-2 py-2 bg-slate-900 border border-slate-700 focus:border-amber-500 rounded-xl text-xs font-mono text-slate-200 outline-none min-h-[40px]"
              />
            </div>

            {/* 6. Área / Zona */}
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
                type="button"
                onClick={handleAgregarItem}
                className="w-full px-2.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs flex items-center justify-center gap-1 cursor-pointer min-h-[40px] shadow-md shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Agregar</span>
              </button>
            </div>
          </div>

          {quickNombre.trim() && !exactCatalogMatch && (
            <label className="inline-flex items-center gap-2 text-[11px] text-amber-300 cursor-pointer pt-0.5">
              <input
                type="checkbox"
                checked={guardarEnCatalogo}
                onChange={(e) => setGuardarEnCatalogo(e.target.checked)}
                className="w-3.5 h-3.5 accent-amber-500 rounded cursor-pointer"
              />
              <span>Guardar "{quickNombre.trim()}" también en el catálogo BD</span>
            </label>
          )}
        </div>
      )}

      {/* Tabla de Artefactos Agregados en este Breaker (mismas columnas del Censo de Carga) */}
      <div className="bg-slate-950 border border-slate-800 rounded-2xl overflow-hidden">
        {calculo.itemsCalculados.length === 0 ? (
          <div className="p-6 text-center space-y-1.5 text-slate-400">
            <Zap className="w-6 h-6 text-amber-500/40 mx-auto" />
            <p className="text-xs font-bold text-slate-300">No hay artefactos agregados en este breaker</p>
            <p className="text-[11px] text-slate-500">
              Selecciona uno o varios equipos del catálogo BD o ingresa una carga libre arriba.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse min-w-[740px]">
              <thead className="bg-slate-900 text-[10px] uppercase tracking-wider text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="p-2.5">Artefacto / Área</th>
                  <th className="p-2.5 text-center w-28">Cant.</th>
                  <th className="p-2.5 text-center w-24">Watts c/u</th>
                  <th className="p-2.5 text-center w-20">Hrs/día</th>
                  <th className="p-2.5 text-right">Hrs/mes</th>
                  <th className="p-2.5 text-right">Carga (W)</th>
                  <th className="p-2.5 text-right">kWh/día</th>
                  <th className="p-2.5 text-right">kWh/mes</th>
                  {!readOnly && <th className="p-2.5 text-center w-12">Acción</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {calculo.itemsCalculados.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-900/40">
                    <td className="p-2.5 min-w-[170px]">
                      <div className="font-semibold text-slate-100">{item.nombre}</div>
                      <div className="text-[10px] text-amber-400/90 font-mono mt-0.5">{item.area || resolvedDefaultArea}</div>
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
                        <span className="font-mono text-amber-300">{item.watts}</span>
                      ) : (
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={item.watts}
                          onChange={(e) => handleUpdateItemField(item.id, 'watts', e.target.value)}
                          className="w-20 text-center bg-slate-900 border border-slate-700 focus:border-amber-500 rounded-lg py-1 px-1.5 font-mono text-amber-300 outline-none text-xs"
                        />
                      )}
                    </td>
                    <td className="p-2 text-center">
                      {readOnly ? (
                        <span className="font-mono text-sky-300">{item.horasDia}</span>
                      ) : (
                        <input
                          type="number"
                          min="0"
                          max="24"
                          step="any"
                          value={item.horasDia}
                          onChange={(e) => handleUpdateItemField(item.id, 'horasDia', e.target.value)}
                          className="w-16 text-center bg-slate-900 border border-slate-700 focus:border-amber-500 rounded-lg py-1 px-1.5 font-mono text-sky-300 outline-none text-xs"
                        />
                      )}
                    </td>
                    <td className="p-2.5 text-right font-mono text-slate-300">{item.horasMes}</td>
                    <td className="p-2.5 text-right font-mono font-bold text-amber-300">
                      {item.cargaTotalW.toLocaleString('es-VE')}
                    </td>
                    <td className="p-2.5 text-right font-mono text-sky-300">{item.kwhDia.toFixed(2)}</td>
                    <td className="p-2.5 text-right font-mono font-bold text-emerald-300">{item.kwhMes.toFixed(2)}</td>
                    {!readOnly && (
                      <td className="p-2 text-center">
                        <button
                          type="button"
                          onClick={() => handleDeleteItem(item.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer transition-colors"
                          title="Quitar artefacto"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-slate-900/90 border-t border-slate-800 text-[11px] font-mono">
                <tr>
                  <td className="p-2.5 font-black text-slate-200 uppercase">Resumen del Breaker</td>
                  <td className="p-2.5 text-center font-black text-slate-100">{calculo.totalUnidades} u.</td>
                  <td colSpan={3} className="p-2.5 text-right text-slate-400 font-sans">
                    Carga Total: <strong className="text-amber-300 font-mono">{calculo.totalKw.toFixed(2)} kW</strong>
                  </td>
                  <td className="p-2.5 text-right font-black text-amber-400">
                    {calculo.totalWatts.toLocaleString('es-VE')} W
                  </td>
                  <td className="p-2.5 text-right font-black text-sky-400">
                    {calculo.totalKwhDia.toFixed(2)} kWh/d
                  </td>
                  <td className="p-2.5 text-right font-black text-emerald-400">
                    {calculo.totalKwhMes.toFixed(2)} kWh/m
                  </td>
                  {!readOnly && <td />}
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
