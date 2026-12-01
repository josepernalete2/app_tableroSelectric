import React, { useMemo } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, ShieldAlert, ArrowRight } from 'lucide-react';
import useStore from '../store/useStore';
import { detectarIncongruenciasProyecto } from '../utils/auditoriaIncongruencias';

/**
 * Banner compacto contextual que muestra si el elemento abierto tiene
 * alguna incongruencia activa con otro equipo o en sus propios polos.
 */
export default function BannerIncongruenciasElemento({ elementoId, proyecto: proyectoProp = null }) {
  const navigate = useNavigate();
  const { empresaId: routeEmpresaId } = useParams();
  const companies = useStore((state) => state.companies);

  const resolvedContext = useMemo(() => {
    if (proyectoProp) {
      return {
        proyecto: proyectoProp,
        empresaId: routeEmpresaId || proyectoProp.empresaId || proyectoProp.companyId || ''
      };
    }
    if (!elementoId) return { proyecto: null, empresaId: routeEmpresaId || '' };

    for (const c of companies || []) {
      for (const p of c.proyectos || []) {
        const pools = [
          p.elementosUnifilares,
          p.tableros,
          p.inspeccionesSubestacion,
          p.subestaciones,
          p.ccms,
          p.puntosMedicion,
          p.alimentadores
        ];
        const found = pools.some((arr) => Array.isArray(arr) && arr.some((item) => String(item?.id) === String(elementoId)));
        if (found) {
          return { proyecto: p, empresaId: routeEmpresaId || c.id };
        }
      }
    }
    return { proyecto: null, empresaId: routeEmpresaId || '' };
  }, [proyectoProp, companies, elementoId, routeEmpresaId]);

  const alertasElemento = useMemo(() => {
    if (!resolvedContext.proyecto || !elementoId) return [];
    const todas = detectarIncongruenciasProyecto(resolvedContext.proyecto);
    return todas.filter(
      (a) =>
        String(a.elementoA?.id) === String(elementoId) ||
        String(a.elementoB?.id) === String(elementoId)
    );
  }, [resolvedContext.proyecto, elementoId]);

  if (alertasElemento.length === 0) return null;

  const hasCritica = alertasElemento.some((a) => a.severidad === 'CRITICA');

  return (
    <div
      className={`no-print mb-4 rounded-2xl border p-3.5 shadow-lg space-y-2 ${
        hasCritica
          ? 'bg-rose-950/40 border-rose-500/45 text-rose-100'
          : 'bg-amber-950/35 border-amber-500/45 text-amber-100'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {hasCritica ? (
            <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
          )}
          <span className="text-xs font-black uppercase tracking-wider truncate">
            {alertasElemento.length === 1
              ? '1 Incongruencia Detectada en este Elemento'
              : `${alertasElemento.length} Incongruencias Detectadas en este Elemento`}
          </span>
        </div>
      </div>

      <div className="space-y-1.5">
        {alertasElemento.map((alerta) => {
          const otroElemento =
            String(alerta.elementoA?.id) === String(elementoId)
              ? alerta.elementoB
              : alerta.elementoA;

          return (
            <div
              key={alerta.id}
              className="flex flex-wrap items-center justify-between gap-2 bg-slate-950/60 border border-slate-800/80 rounded-xl px-3 py-2 text-xs"
            >
              <div className="flex items-start gap-2 min-w-0 flex-1">
                <span
                  className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold uppercase shrink-0 mt-0.5 ${
                    alerta.severidad === 'CRITICA'
                      ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                      : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                  }`}
                >
                  {alerta.severidad}
                </span>
                <p className="text-slate-200 leading-snug break-words">{alerta.descripcion}</p>
              </div>

              {otroElemento?.id && resolvedContext.empresaId && (
                <button
                  type="button"
                  onClick={() => navigate(`/empresa/${resolvedContext.empresaId}/tablero/${otroElemento.id}`)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500 text-amber-300 hover:text-slate-950 border border-amber-500/40 text-[11px] font-bold transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                >
                  <span>Ir a {otroElemento.codigo || otroElemento.nombre}</span>
                  <ArrowRight className="w-3 h-3 shrink-0" />
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
