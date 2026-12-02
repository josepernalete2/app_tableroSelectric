import React, { useState, useMemo } from 'react';
import { X, Search, Plus, Save, Trash2, Edit3, Database, Loader2, Check } from 'lucide-react';
import useStore from '../store/useStore';
import { useConfirm } from '../context/ConfirmContext';
import CustomCombobox from './CustomCombobox';

const CATEGORIAS_CATALOGO = [
  'Audio, Video y Electrónica',
  'Climatización y Ventilación',
  'Cocina y Alimentos',
  'Equipos Médicos y Odontológicos',
  'Iluminación y Avisos',
  'Lavandería, Hogar y Cuidado Personal',
  'Motores, Bombas y Herramientas',
  'Oficina, Cómputo y Comercio',
  'Refrigeración',
  'General'
];

export default function ModalCatalogoCenso({ isOpen, onClose }) {
  const {
    catalogoArtefactos = [],
    createCatalogoArtefacto,
    updateCatalogoArtefacto,
    deleteCatalogoArtefacto,
    showToast
  } = useStore();
  const { confirm } = useConfirm();

  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('TODAS');
  const [editingId, setEditingId] = useState(null);
  const [editDraft, setEditDraft] = useState({ nombre: '', categoria: '', watts: '', horasDia: '' });
  const [savingId, setSavingId] = useState(null);

  const [newForm, setNewForm] = useState({
    nombre: '',
    categoria: 'General',
    perfil: 'AMBOS',
    watts: '',
    horasDia: '8'
  });
  const [creating, setCreating] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (catalogoArtefactos || []).filter((item) => {
      if (catFilter !== 'TODAS' && item.categoria !== catFilter) return false;
      if (!q) return true;
      return (
        String(item.nombre || '').toLowerCase().includes(q) ||
        String(item.categoria || '').toLowerCase().includes(q)
      );
    });
  }, [catalogoArtefactos, search, catFilter]);

  if (!isOpen) return null;

  const handleStartEdit = (item) => {
    setEditingId(item.id);
    setEditDraft({
      nombre: item.nombre || '',
      categoria: item.categoria || 'General',
      watts: String(item.watts ?? ''),
      horasDia: String(item.horasDia ?? '1')
    });
  };

  const handleSaveEdit = async (id) => {
    if (!editDraft.nombre.trim()) return;
    setSavingId(id);
    const res = await updateCatalogoArtefacto(id, {
      nombre: editDraft.nombre.trim(),
      categoria: editDraft.categoria || 'General',
      watts: Number(editDraft.watts) || 0,
      horasDia: Number(editDraft.horasDia) > 0 ? Number(editDraft.horasDia) : 1
    });
    setSavingId(null);
    if (res?.ok) {
      setEditingId(null);
      showToast?.('Artefacto actualizado en el catálogo BD', 'success');
    } else {
      showToast?.(res?.error || 'Error al actualizar artefacto', 'error');
    }
  };

  const handleDelete = async (item) => {
    const ok = await confirm({
      title: 'Desactivar artefacto del catálogo',
      message: `¿Desactivar "${item.nombre}" del catálogo maestro? Los censos ya guardados no se verán afectados.`,
      confirmText: 'Sí, Desactivar',
      cancelText: 'Cancelar',
      type: 'danger'
    });
    if (!ok) return;
    const res = await deleteCatalogoArtefacto(item.id);
    if (res?.ok) {
      showToast?.('Artefacto desactivado del catálogo', 'info');
    } else {
      showToast?.(res?.error || 'Error al desactivar artefacto', 'error');
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!newForm.nombre.trim() || creating) return;
    setCreating(true);
    const res = await createCatalogoArtefacto({
      nombre: newForm.nombre.trim(),
      categoria: newForm.categoria || 'General',
      perfil: newForm.perfil || 'AMBOS',
      watts: Number(newForm.watts) || 0,
      horasDia: Number(newForm.horasDia) > 0 ? Number(newForm.horasDia) : 1
    });
    setCreating(false);
    if (res?.ok) {
      setNewForm({ nombre: '', categoria: newForm.categoria, perfil: 'AMBOS', watts: '', horasDia: '8' });
      showToast?.('Artefacto agregado al catálogo BD', 'success');
    } else {
      showToast?.(res?.error || 'Error al agregar artefacto', 'error');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-sm">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-4xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-800 bg-slate-950 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-100 uppercase tracking-wider font-mono">
                Catálogo Maestro de Artefactos ({catalogoArtefactos.length})
              </h3>
              <p className="text-[11px] text-slate-400">
                Edita Watts y horas base o agrega equipos nuevos. Tus cambios no alteran censos ya guardados.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Formulario Nuevo Artefacto */}
        <form onSubmit={handleCreate} className="p-4 border-b border-slate-800 bg-slate-950/50 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
          <div className="sm:col-span-4">
            <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Nuevo Artefacto *</label>
            <input
              type="text"
              required
              value={newForm.nombre}
              onChange={(e) => setNewForm((f) => ({ ...f, nombre: e.target.value }))}
              placeholder="Ej. Aire Split 24000 BTU"
              className="w-full px-3 py-2 bg-slate-900 border border-slate-700 focus:border-amber-500 rounded-xl text-xs text-slate-100 outline-none min-h-[38px]"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Categoría</label>
            <CustomCombobox
              value={newForm.categoria}
              onChange={(val) => setNewForm((f) => ({ ...f, categoria: val }))}
              category="censo_categorias"
              defaultOptions={CATEGORIAS_CATALOGO}
              inputClassName="min-h-[38px]"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Watts (W)</label>
            <input
              type="number"
              min="0"
              step="any"
              required
              value={newForm.watts}
              onChange={(e) => setNewForm((f) => ({ ...f, watts: e.target.value }))}
              placeholder="Ej. 2400"
              className="w-full px-3 py-2 bg-slate-900 border border-slate-700 focus:border-amber-500 rounded-xl text-xs text-slate-100 font-mono outline-none min-h-[38px]"
            />
          </div>
          <div className="sm:col-span-1">
            <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Hrs/día</label>
            <input
              type="number"
              min="0.1"
              max="24"
              step="any"
              value={newForm.horasDia}
              onChange={(e) => setNewForm((f) => ({ ...f, horasDia: e.target.value }))}
              className="w-full px-2 py-2 bg-slate-900 border border-slate-700 focus:border-amber-500 rounded-xl text-xs text-slate-100 font-mono outline-none min-h-[38px]"
            />
          </div>
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={creating || !newForm.nombre.trim()}
              className="w-full px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer min-h-[38px]"
            >
              {creating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              <span>Agregar BD</span>
            </button>
          </div>
        </form>

        {/* Buscador y filtro */}
        <div className="p-3 border-b border-slate-800 flex flex-wrap items-center gap-2.5 bg-slate-900">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar artefacto en el catálogo..."
              className="w-full pl-9 pr-3 py-2 bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-xl text-xs text-slate-100 outline-none"
            />
          </div>
          <div className="w-full sm:w-64">
            <CustomCombobox
              value={catFilter}
              onChange={(val) => setCatFilter(val)}
              allowCustom={false}
              options={[
                { value: 'TODAS', label: 'Todas las categorías' },
                ...CATEGORIAS_CATALOGO.map((c) => ({ value: c, label: c }))
              ]}
              inputClassName="min-h-[36px] font-sans"
            />
          </div>
        </div>

        {/* Lista */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-800/70">
          {filtered.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              No se encontraron artefactos con ese filtro.
            </div>
          ) : (
            filtered.map((item) => {
              const isEd = editingId === item.id;
              return (
                <div key={item.id} className="px-4 py-2.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 hover:bg-slate-950/40 text-xs">
                  {isEd ? (
                    <div className="flex-1 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                      <input
                        type="text"
                        value={editDraft.nombre}
                        onChange={(e) => setEditDraft((d) => ({ ...d, nombre: e.target.value }))}
                        className="sm:col-span-5 px-2.5 py-1.5 bg-slate-950 border border-amber-500/60 rounded-lg text-xs text-white"
                      />
                      <input
                        type="text"
                        value={editDraft.categoria}
                        onChange={(e) => setEditDraft((d) => ({ ...d, categoria: e.target.value }))}
                        className="sm:col-span-3 px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs text-slate-200"
                      />
                      <input
                        type="number"
                        step="any"
                        value={editDraft.watts}
                        onChange={(e) => setEditDraft((d) => ({ ...d, watts: e.target.value }))}
                        className="sm:col-span-2 px-2 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs font-mono text-amber-300"
                      />
                      <input
                        type="number"
                        step="any"
                        value={editDraft.horasDia}
                        onChange={(e) => setEditDraft((d) => ({ ...d, horasDia: e.target.value }))}
                        className="sm:col-span-2 px-2 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs font-mono text-sky-300"
                      />
                    </div>
                  ) : (
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-slate-100 truncate">{item.nombre}</div>
                      <div className="text-[10px] text-slate-400 flex flex-wrap items-center gap-2 mt-0.5">
                        <span>{item.categoria}</span>
                        <span>•</span>
                        <span className="font-mono text-amber-400 font-bold">{item.watts} W</span>
                        <span>•</span>
                        <span className="font-mono text-sky-400">{item.horasDia} h/día</span>
                      </div>
                    </div>
                  )}

                  <div className="flex items-center gap-1.5 shrink-0">
                    {isEd ? (
                      <>
                        <button
                          type="button"
                          onClick={() => handleSaveEdit(item.id)}
                          disabled={savingId === item.id}
                          className="p-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500 text-emerald-300 hover:text-slate-950 border border-emerald-500/40 cursor-pointer"
                          title="Guardar cambios"
                        >
                          {savingId === item.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
                          title="Cancelar"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => handleStartEdit(item)}
                          className="p-1.5 rounded-lg bg-slate-800/80 hover:bg-amber-500/20 text-slate-300 hover:text-amber-300 border border-slate-700 cursor-pointer"
                          title="Editar artefacto"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(item)}
                          className="p-1.5 rounded-lg bg-slate-800/80 hover:bg-rose-500/20 text-slate-300 hover:text-rose-300 border border-slate-700 cursor-pointer"
                          title="Desactivar artefacto"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
