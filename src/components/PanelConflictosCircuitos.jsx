import React, { useMemo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import useStore, { getElementCode, cleanElementName } from '../store/useStore';
import { useConfirm } from '../context/ConfirmContext';
import { detectarIncongruenciasProyecto, formatPolosLista } from '../utils/auditoriaIncongruencias';
import {
  AlertTriangle,
  X,
  CheckCircle2,
  Trash2,
  ShieldAlert,
  Layers,
  ArrowRight,
  RefreshCw
} from 'lucide-react';

export default function PanelConflictosCircuitos() {
  const navigate = useNavigate();
  const location = useLocation();
  const confirm = useConfirm();

  const {
    companies = [],
    conflictosCircuitos = [],
    isPanelConflictosOpen,
    setPanelConflictosOpen,
    resolverConflictoCircuito,
    limpiarConflictosCircuitos,
    updateElementoUnifilar,
    showToast
  } = useStore();

  // Detectar empresa y proyecto activo según la ruta actual
  const activeContext = useMemo(() => {
    const path = location?.pathname || '';
    const projMatch = path.match(/\/empresa\/([^/]+)\/proyecto\/([^/]+)/);
    if (projMatch) {
      const comp = companies.find((c) => String(c.id) === String(projMatch[1]));
      const proj = comp?.proyectos?.find((p) => String(p.id) === String(projMatch[2])) || null;
      return { empresaId: projMatch[1], proyecto: proj };
    }
    const tabMatch = path.match(/\/empresa\/([^/]+)\/tablero\/([^/]+)/);
    if (tabMatch) {
      const comp = companies.find((c) => String(c.id) === String(tabMatch[1]));
      const elemId = tabMatch[2];
      const proj = (comp?.proyectos || []).find((p) => {
        const pools = [
          p.elementosUnifilares,
          p.tableros,
          p.inspeccionesSubestacion,
          p.subestaciones,
          p.ccms,
          p.puntosMedicion,
          p.alimentadores
        ];
        return pools.some((arr) => Array.isArray(arr) && arr.some((el) => String(el?.id) === String(elemId)));
      }) || null;
      return { empresaId: tabMatch[1], proyecto: proj };
    }
    return { empresaId: '', proyecto: null };
  }, [location?.pathname, companies]);

  const incongruencias = useMemo(() => {
    if (!activeContext.proyecto) return [];
    return detectarIncongruenciasProyecto(activeContext.proyecto);
  }, [activeContext.proyecto]);

  const totalConflictos = conflictosCircuitos.length;
  const totalIncongruencias = incongruencias.length;
  const totalAlertas = totalConflictos + totalIncongruencias;

  const criticas = useMemo(() => incongruencias.filter((a) => a.severidad === 'CRITICA'), [incongruencias]);
  const advertencias = useMemo(() => incongruencias.filter((a) => a.severidad === 'ADVERTENCIA'), [incongruencias]);

  const findElementInProyecto = (id) => {
    const proj = activeContext.proyecto;
    if (!proj || !id) return null;
    const pools = [
      proj.elementosUnifilares,
      proj.tableros,
      proj.inspeccionesSubestacion,
      proj.subestaciones,
      proj.ccms,
      proj.puntosMedicion,
      proj.alimentadores
    ];
    for (const arr of pools) {
      if (!Array.isArray(arr)) continue;
      const found = arr.find((e) => String(e?.id) === String(id));
      if (found) return found;
    }
    return null;
  };

  const handleSincronizarDesdePadre = async (alerta) => {
    const { parentId, childId, polosPadre } = alerta.syncData || {};
    const projId = activeContext.proyecto?.id;
    if (!projId || !parentId || !childId) return;

    const parentEl = findElementInProyecto(parentId);
    const childEl = findElementInProyecto(childId);
    if (!parentEl || !childEl) return;

    const codeA = getElementCode(parentEl, parentEl.tipoElemento);
    const codeB = getElementCode(childEl, childEl.tipoElemento);
    const polosStr = formatPolosLista(polosPadre || []);

    const ok = await confirm({
      title: 'Sincronizar desde Padre',
      message: `¿Confirmas alinear a ${codeB} con lo declarado por ${codeA}${polosStr ? ` (Polos ${polosStr})` : ''}? Se actualizará en PostgreSQL.`,
      confirmText: 'Sí, Sincronizar desde Padre',
      cancelText: 'Cancelar',
      type: 'warning'
    });
    if (!ok) return;

    const parentLabel = cleanElementName(parentEl.nombre, parentEl.id, codeA);
    const detalleTxt = polosStr ? `${codeA} • Polos ${polosStr}` : codeA;
    const prevDt = typeof childEl.datosTecnicos === 'object' && childEl.datosTecnicos !== null ? childEl.datosTecnicos : {};

    updateElementoUnifilar(projId, childEl.id, {
      alimentadoPorId: parentEl.id,
      alimentadoPor: `${parentLabel} (${codeA})`,
      origenPolos: polosPadre || [],
      alimentadoPorDetalle: detalleTxt,
      datosTecnicos: {
        ...prevDt,
        alimentadoPorId: parentEl.id,
        origenPolos: polosPadre || [],
        alimentadoPorPolos: polosPadre || [],
        alimentadoPorDetalle: detalleTxt
      }
    });

    showToast?.(`Sincronizado: ${codeB} ahora coincide con ${codeA}${polosStr ? ` (Polos ${polosStr})` : ''}`, 'success');
  };

  const handleSincronizarDesdeHijo = async (alerta) => {
    const { parentId, childId, circuitId, polosHijo } = alerta.syncData || {};
    const projId = activeContext.proyecto?.id;
    if (!projId || !parentId || !childId || !Array.isArray(polosHijo) || polosHijo.length === 0) return;

    const parentEl = findElementInProyecto(parentId);
    const childEl = findElementInProyecto(childId);
    if (!parentEl || !childEl) return;

    const codeA = getElementCode(parentEl, parentEl.tipoElemento);
    const codeB = getElementCode(childEl, childEl.tipoElemento);
    const polosStr = formatPolosLista(polosHijo);

    const ok = await confirm({
      title: 'Sincronizar desde Hijo',
      message: `¿Confirmas mover el circuito en ${codeA} hacia los Polos ${polosStr} declarados por ${codeB}?`,
      confirmText: 'Sí, Sincronizar desde Hijo',
      cancelText: 'Cancelar',
      type: 'warning'
    });
    if (!ok) return;

    const prevDt = typeof parentEl.datosTecnicos === 'object' && parentEl.datosTecnicos !== null ? parentEl.datosTecnicos : {};
    const currentCircuits = Array.isArray(parentEl.circuits)
      ? parentEl.circuits
      : (Array.isArray(prevDt.circuits) ? prevDt.circuits : []);

    const targetCircuit = currentCircuits.find(
      (c) =>
        c &&
        ((circuitId && c.id === circuitId) ||
          String(c.elementoDestinoId || c.vinculadoId || '').split(',').map((s) => s.trim()).includes(String(childId)))
    );

    let nextCircuits;
    if (targetCircuit) {
      nextCircuits = currentCircuits
        .filter((c) => {
          if (!c) return false;
          if (c.id === targetCircuit.id) return true;
          const isAutoOrEmpty = String(c.id || '').startsWith('auto_') || (!c.equipo || c.equipo === 'RESERVA' || c.equipo === 'DISPONIBLE');
          if (isAutoOrEmpty && Array.isArray(c.poles) && c.poles.some((p) => polosHijo.includes(p))) {
            return false;
          }
          return true;
        })
        .map((c) => {
          if (c.id !== targetCircuit.id) return c;
          return {
            ...c,
            poles: [...polosHijo],
            numPolos: polosHijo.length,
            posicionPolo: Math.min(...polosHijo)
          };
        });
    } else {
      const childLabel = cleanElementName(childEl.nombre, childEl.id, codeB);
      nextCircuits = [
        ...currentCircuits.filter((c) => {
          const isAutoOrEmpty = String(c?.id || '').startsWith('auto_') || (!c?.equipo || c?.equipo === 'RESERVA' || c?.equipo === 'DISPONIBLE');
          return !(isAutoOrEmpty && Array.isArray(c?.poles) && c.poles.some((p) => polosHijo.includes(p)));
        }),
        {
          id: `circ_${Date.now()}`,
          equipo: `${childLabel} (${codeB})`,
          elementoDestinoId: childEl.id,
          vinculadoId: childEl.id,
          tipoDestino: childEl.tipoElemento === 'TABLERO' ? 'SUB_TABLERO' : 'ELEMENTO_VINCULADO',
          tipoElementoDestino: childEl.tipoElemento || 'TABLERO',
          poles: [...polosHijo],
          numPolos: polosHijo.length,
          posicionPolo: Math.min(...polosHijo),
          estado: 'ACTIVO'
        }
      ];
    }

    updateElementoUnifilar(projId, parentEl.id, {
      circuits: nextCircuits,
      datosTecnicos: {
        ...prevDt,
        circuits: nextCircuits
      }
    });

    showToast?.(`Sincronizado: ${codeA} actualizado a Polos ${polosStr} hacia ${codeB}`, 'success');
  };

  if (totalAlertas === 0 && !isPanelConflictosOpen) {
    return null;
  }

  const renderAlertaCard = (alerta) => {
    const isCritica = alerta.severidad === 'CRITICA';
    return (
      <div
        key={alerta.id}
        className={`p-3.5 bg-slate-950/85 border rounded-2xl space-y-2.5 shadow-lg transition-all ${
          isCritica ? 'border-rose-500/40 hover:border-rose-500/60' : 'border-amber-500/35 hover:border-amber-500/55'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span
            className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-bold uppercase ${
              isCritica
                ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
            }`}
          >
            {alerta.severidad} • {alerta.tipo.replace(/_/g, ' ')}
          </span>
        </div>

        <div>
          <h4 className="text-xs font-bold text-slate-100 font-mono">{alerta.titulo}</h4>
          <p className="text-[11px] text-slate-300 font-sans mt-1 leading-relaxed">{alerta.descripcion}</p>
          {alerta.sugerencia && (
            <p className="text-[10px] text-slate-400 font-sans mt-1 italic">{alerta.sugerencia}</p>
          )}
        </div>

        <div className="pt-2 border-t border-slate-900 flex flex-wrap items-center gap-1.5">
          {alerta.elementoA?.id && activeContext.empresaId && (
            <button
              type="button"
              onClick={() => {
                setPanelConflictosOpen(false);
                navigate(`/empresa/${activeContext.empresaId}/tablero/${alerta.elementoA.id}`);
              }}
              className="px-2.5 py-1.5 bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[10px] font-bold rounded-lg flex items-center gap-1 cursor-pointer shrink-0"
            >
              <span>Abrir {alerta.elementoA.codigo}</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          )}

          {alerta.elementoB?.id && activeContext.empresaId && (
            <button
              type="button"
              onClick={() => {
                setPanelConflictosOpen(false);
                navigate(`/empresa/${activeContext.empresaId}/tablero/${alerta.elementoB.id}`);
              }}
              className="px-2.5 py-1.5 bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[10px] font-bold rounded-lg flex items-center gap-1 cursor-pointer shrink-0"
            >
              <span>Abrir {alerta.elementoB.codigo}</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          )}

          {alerta.syncData?.parentId && alerta.syncData?.childId && (
            <>
              <button
                type="button"
                onClick={() => handleSincronizarDesdePadre(alerta)}
                className="px-2.5 py-1.5 bg-amber-500/20 hover:bg-amber-500 text-amber-300 hover:text-slate-950 border border-amber-500/40 text-[10px] font-bold rounded-lg flex items-center gap-1 cursor-pointer shrink-0 transition-colors"
                title="Alinear hijo con los datos del tablero padre"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Sincronizar desde Padre</span>
              </button>

              {Array.isArray(alerta.syncData.polosHijo) && alerta.syncData.polosHijo.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleSincronizarDesdeHijo(alerta)}
                  className="px-2.5 py-1.5 bg-sky-500/20 hover:bg-sky-500 text-sky-300 hover:text-slate-950 border border-sky-500/40 text-[10px] font-bold rounded-lg flex items-center gap-1 cursor-pointer shrink-0 transition-colors"
                  title="Mover circuito del padre a los polos declarados por el hijo"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Sincronizar desde Hijo</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Botón flotante indicador de conflictos cuando el drawer está cerrado */}
      {!isPanelConflictosOpen && totalConflictos > 0 && (
        <div className="fixed bottom-6 left-6 z-45 no-print animate-bounce">
          <button
            type="button"
            onClick={() => setPanelConflictosOpen(true)}
            className="flex items-center gap-2.5 px-4 py-3 bg-amber-550 hover:bg-amber-400 text-slate-950 font-black rounded-2xl shadow-2xl border-2 border-amber-300 transition-all cursor-pointer group hover:scale-105"
            title="Ver conflictos de circuitos e incongruencias detectadas"
          >
            <AlertTriangle className="w-5 h-5 text-slate-950 animate-pulse" />
            <span className="text-xs tracking-wider uppercase font-mono">
              {totalAlertas} {totalAlertas === 1 ? 'Alerta' : 'Alertas'}
            </span>
            <span className="w-2 h-2 rounded-full bg-red-600 animate-ping" />
          </button>
        </div>
      )}

      {/* Drawer / Panel lateral deslizable */}
      {isPanelConflictosOpen && (
        <div className="fixed inset-0 z-55 flex justify-end no-print">
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs transition-opacity animate-in fade-in"
            onClick={() => setPanelConflictosOpen(false)}
          />

          {/* Panel */}
          <div className="relative w-full max-w-lg h-full bg-slate-900 border-l border-slate-800 shadow-2xl flex flex-col z-10 animate-in slide-in-from-right duration-300">
            {/* Header */}
            <div className="p-4 border-b border-slate-800 bg-slate-950 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className={`p-2 rounded-xl border ${
                  criticas.length > 0
                    ? 'bg-rose-500/20 text-rose-400 border-rose-500/30'
                    : 'bg-amber-500/20 text-amber-400 border-amber-500/30'
                }`}>
                  <ShieldAlert className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-slate-100 uppercase tracking-wider font-mono">
                    Auditoría e Incongruencias
                  </h3>
                  <p className="text-[11px] text-slate-400 font-sans">
                    {totalAlertas} {totalAlertas === 1 ? 'alerta activa' : 'alertas activas'} ({criticas.length} críticas, {advertencias.length} advertencias)
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                {totalConflictos > 0 && (
                  <button
                    type="button"
                    onClick={limpiarConflictosCircuitos}
                    className="p-1.5 hover:bg-slate-800 text-slate-400 hover:text-red-400 rounded-lg transition-colors cursor-pointer"
                    title="Limpiar incidencias manuales"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPanelConflictosOpen(false)}
                  className="p-1.5 hover:bg-slate-800 text-slate-400 hover:text-white rounded-lg transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Listado agrupado por severidad */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar">
              {totalAlertas === 0 ? (
                <div className="text-center py-16 space-y-3 text-slate-400">
                  <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto" />
                  <p className="text-xs font-bold text-slate-200">Sin incongruencias en el proyecto</p>
                  <p className="text-[11px] text-slate-500 max-w-xs mx-auto">
                    Todas las relaciones padre-hijo y polos entre tableros y equipos coinciden correctamente.
                  </p>
                </div>
              ) : (
                <>
                  {criticas.length > 0 && (
                    <div className="space-y-2.5">
                      <div className="text-[10px] font-black uppercase tracking-wider text-rose-400 font-mono px-1">
                        Críticas ({criticas.length})
                      </div>
                      {criticas.map(renderAlertaCard)}
                    </div>
                  )}

                  {advertencias.length > 0 && (
                    <div className="space-y-2.5">
                      <div className="text-[10px] font-black uppercase tracking-wider text-amber-400 font-mono px-1">
                        Advertencias ({advertencias.length})
                      </div>
                      {advertencias.map(renderAlertaCard)}
                    </div>
                  )}

                  {conflictosCircuitos.length > 0 && (
                    <div className="space-y-2.5">
                      <div className="text-[10px] font-black uppercase tracking-wider text-slate-400 font-mono px-1">
                        Cola de Solapamientos Registrados ({conflictosCircuitos.length})
                      </div>
                      {conflictosCircuitos.map((conflicto) => {
                        const polosStr = Array.isArray(conflicto.polos)
                          ? conflicto.polos.join(', ')
                          : (conflicto.polos || 'N/A');

                        return (
                          <div
                            key={conflicto.id}
                            className="p-4 bg-slate-950/80 border border-amber-500/30 rounded-2xl space-y-3 shadow-lg"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                                POLO(S): {polosStr}
                              </span>
                              <button
                                type="button"
                                onClick={() => resolverConflictoCircuito(conflicto.id)}
                                className="text-[10px] font-bold text-slate-400 hover:text-emerald-400 flex items-center gap-1 transition-colors cursor-pointer"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" /> Resolver
                              </button>
                            </div>
                            <div>
                              <h4 className="text-xs font-bold text-slate-200 flex items-center gap-1.5 font-mono">
                                <Layers className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                {conflicto.tableroNombre || `Tablero ${conflicto.tableroId || ''}`}
                              </h4>
                              <p className="text-[11px] text-slate-400 font-sans mt-1 leading-relaxed">
                                {conflicto.descripcion}
                              </p>
                            </div>
                            <div className="pt-2 border-t border-slate-900 flex justify-end">
                              <button
                                type="button"
                                onClick={() => {
                                  setPanelConflictosOpen(false);
                                  if (conflicto.empresaId && conflicto.tableroId) {
                                    navigate(`/empresa/${conflicto.empresaId}/tablero/${conflicto.tableroId}#pole-${Array.isArray(conflicto.polos) ? conflicto.polos[0] : conflicto.polos}`);
                                  }
                                }}
                                className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs rounded-xl shadow-md transition-all cursor-pointer flex items-center gap-1.5"
                              >
                                <span>Ir al Tablero</span>
                                <ArrowRight className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Footer */}
            <div className="p-3.5 border-t border-slate-800 bg-slate-950 text-center text-[10px] text-slate-500 font-sans">
              Auditoría Automática de Topología Eléctrica (Selectric)
            </div>
          </div>
        </div>
      )}
    </>
  );
}
