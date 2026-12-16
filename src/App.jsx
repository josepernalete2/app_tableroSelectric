import React, { useEffect, useRef } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useParams, useNavigate } from 'react-router-dom';
import useStore, { formatElementTitleWithId, cleanElementName, getElementCode } from './store/useStore';

// Vistas
import LoginView from './views/LoginView';
import DashboardView from './views/DashboardView';
import EmpresaView from './views/EmpresaView';
import ProyectoView from './views/ProyectoView';
import TableroComponent from './components/TableroComponent';
import SubestacionComponent from './components/SubestacionComponent';
import PuntoMedicionComponent from './components/PuntoMedicionComponent';
import CcmComponent from './components/CcmComponent';
import TransferComponent from './components/TransferComponent';
import VariadorFrecuenciaComponent from './components/VariadorFrecuenciaComponent';
import FichaTecnicaComponent from './components/FichaTecnicaComponent';
import InformeCompiladoView from './views/InformeCompiladoView';
import ReportesView from './views/ReportesView';
import BackupView from './views/BackupView';
import SidebarLayout from './components/SidebarLayout';
import { ArrowLeft, User, LogOut, Printer } from 'lucide-react';

// Wrapper para Rutas Protegidas (espera hidratación de IndexedDB antes de redirigir offline)
const ProtectedRoute = ({ children }) => {
  const user = useStore((state) => state.user);
  const hasHydrated = useStore((state) => state.hasHydrated);
  const hasToken = typeof localStorage !== 'undefined' ? localStorage.getItem('token') : null;

  if (!hasHydrated && !user && !hasToken) {
    return (
      <div className="min-h-screen bg-slate-900 text-slate-100 flex flex-col items-center justify-center p-6 text-center space-y-3 font-sans">
        <div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" />
        <p className="text-sm font-semibold text-slate-300">Cargando datos locales...</p>
      </div>
    );
  }

  if (!user && !hasToken) {
    return <Navigate to="/login" replace />;
  }
  return children;
};

// Wrapper para cargar el TableroComponent, SubestacionComponent, PuntoMedicionComponent o CcmComponent con los parámetros de la URL
const TableroWrapper = () => {
  const { companyId, tableroId } = useParams();
  const navigate = useNavigate();
  const {
    companies,
    hasHydrated,
    isPullingInitialData,
    token,
    pullInitialData,
    subestacionesLocales,
    elementosLocales,
    puntosMedicionLocales,
    ccmLocales,
    updateTablero,
    updateSubestacion,
    updatePuntoMedicion,
    updateCcm,
    updateElementoUnifilar
  } = useStore();
  const user = useStore((state) => state.user);
  const logout = useStore((state) => state.logout);
  const didRetryPullRef = useRef(false);

  const targetIdStr = String(tableroId || '');
  let company = companies.find((c) => String(c.id) === String(companyId));

  // Buscar en elementos unifilares, subestaciones, inspecciones especializadas, puntos de medición o CCM
  let element = null;
  let subestacion = null;
  let puntoMedicion = null;
  let ccmItem = null;
  let targetProyecto = null;

  const searchInProject = (p) => {
    const elList = p.elementosUnifilares || p.tableros || [];
    const el = elList.find((e) => String(e.id) === targetIdStr);
    if (el) {
      element = el;
      targetProyecto = p;
      return true;
    }
    const subList = p.inspeccionesSubestacion || p.subestaciones || [];
    const s = subList.find((sub) => String(sub.id) === targetIdStr);
    if (s) {
      subestacion = s;
      targetProyecto = p;
      return true;
    }
    const termo = (p.inspeccionesTermograficas || []).find((item) => String(item.id) === targetIdStr);
    if (termo) {
      subestacion = { ...termo, tipoElemento: termo.tipoElemento || 'TERMOGRAFICA' };
      targetProyecto = p;
      return true;
    }
    const spat = (p.inspeccionesAterramiento || []).find((item) => String(item.id) === targetIdStr);
    if (spat) {
      subestacion = { ...spat, tipoElemento: spat.tipoElemento || 'SISTEMA_ATERRAMIENTO' };
      targetProyecto = p;
      return true;
    }
    const tk = (p.inspeccionesTanquesCombustible || []).find((item) => String(item.id) === targetIdStr);
    if (tk) {
      subestacion = { ...tk, tipoElemento: tk.tipoElemento || 'TANQUE_COMBUSTIBLE' };
      targetProyecto = p;
      return true;
    }
    const pmList = p.puntosMedicion || [];
    const pm = pmList.find((item) => String(item.id) === targetIdStr);
    if (pm) {
      puntoMedicion = pm;
      targetProyecto = p;
      return true;
    }
    const ccmList = p.ccmList || [];
    const ccm = ccmList.find((item) => String(item.id) === targetIdStr);
    if (ccm) {
      ccmItem = ccm;
      targetProyecto = p;
      return true;
    }
    return false;
  };

  // 1. Buscar en la empresa especificada por URL
  if (company) {
    const compElList = company.elementosUnifilares || [];
    const compEl = compElList.find((e) => String(e.id) === targetIdStr);
    if (compEl) {
      element = compEl;
    } else if (company.proyectos) {
      for (const p of company.proyectos) {
        if (searchInProject(p)) break;
      }
    }
  }

  // 2. Si no se encontró en la empresa dada, buscar transversalmente en todas las empresas de la tienda
  if (!element && !subestacion && !puntoMedicion && !ccmItem) {
    for (const c of companies) {
      if (c.proyectos) {
        for (const p of c.proyectos) {
          if (searchInProject(p)) {
            company = c;
            break;
          }
        }
      }
      if (element || subestacion || puntoMedicion || ccmItem) break;
    }
  }

  // 3. Fallback a arreglos de estado local si el elemento fue recién creado
  if (!element && !subestacion && !puntoMedicion && !ccmItem) {
    const subLocal = (subestacionesLocales || []).find((item) => String(item.id) === targetIdStr);
    if (subLocal) {
      subestacion = subLocal;
    }

    const elLocal = !subestacion ? (elementosLocales || []).find((item) => String(item.id) === targetIdStr) : null;
    if (elLocal) {
      element = elLocal;
    }

    const pmLocal = (puntosMedicionLocales || []).find((item) => String(item.id) === targetIdStr);
    if (pmLocal) {
      puntoMedicion = pmLocal;
    }

    const ccmLocal = (ccmLocales || []).find((item) => String(item.id) === targetIdStr);
    if (ccmLocal) {
      ccmItem = ccmLocal;
    }
  }

  const foundAny = Boolean(element || subestacion || puntoMedicion || ccmItem);

  useEffect(() => {
    if (
      hasHydrated &&
      !isPullingInitialData &&
      !foundAny &&
      !didRetryPullRef.current &&
      token &&
      token !== 'mock-offline-token' &&
      typeof navigator !== 'undefined' &&
      navigator.onLine
    ) {
      didRetryPullRef.current = true;
      pullInitialData?.({ force: true });
    }
  }, [hasHydrated, isPullingInitialData, foundAny, token, pullInitialData]);

  // 3.5. Si el elemento encontrado en elementosUnifilares es un CCM o un Punto de Suministro/Medición, enrutarlo a su componente especializado
  const isUnifilarCcm = Boolean(element && (element.tipoElemento === 'CCM' || element.tipo === 'CCM'));
  const isUnifilarPuntoMedicion = Boolean(element && (element.tipoElemento === 'PUNTO_SUMINISTRO' || element.tipoElemento === 'PUNTO_MEDICION'));

  if (isUnifilarCcm && !ccmItem) {
    ccmItem = {
      ...(element.datosTecnicos || {}),
      ...element,
      proyectoId: element.proyectoId || targetProyecto?.id
    };
  }
  if (isUnifilarPuntoMedicion && !puntoMedicion) {
    puntoMedicion = {
      ...(element.datosTecnicos || {}),
      ...element,
      proyectoId: element.proyectoId || targetProyecto?.id
    };
  }

  const projectElementosList = targetProyecto
    ? [
        ...(targetProyecto.elementosUnifilares || targetProyecto.tableros || []),
        ...(targetProyecto.inspeccionesSubestacion || targetProyecto.subestaciones || []),
        ...(targetProyecto.puntosMedicion || []),
        ...(targetProyecto.ccmList || [])
      ]
    : [];

  const backPath = targetProyecto
    ? `/empresa/${companyId}/proyecto/${targetProyecto.id}`
    : `/empresa/${companyId}`;

  if (!hasHydrated || (!foundAny && isPullingInitialData)) {
    return (
      <div className="min-h-screen bg-slate-900 text-slate-100 flex flex-col items-center justify-center p-6 text-center space-y-3 font-sans">
        <div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" />
        <p className="text-sm font-semibold text-slate-300">Cargando elemento...</p>
      </div>
    );
  }

  if (!foundAny) {
    return (
      <div className="min-h-screen bg-slate-900 text-slate-100 flex flex-col items-center justify-center p-6 text-center space-y-4 font-sans">
        <h2 className="text-lg font-bold">Elemento o Empresa no encontrado</h2>
        <button onClick={() => navigate('/')} className="px-4 py-2 bg-slate-800 rounded-lg text-xs cursor-pointer">
          Volver al Dashboard
        </button>
      </div>
    );
  }

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  // 1. Renderizar Inspección de Subestación
  if (subestacion) {
    return (
      <div className="min-h-screen print:min-h-0 bg-slate-900 print:bg-white text-slate-100 print:text-slate-950 flex flex-col print:block antialiased">
        {/* Top Navbar */}
        <header className="bg-slate-950 border-b border-slate-800 px-4 py-3 md:px-6 md:py-4 flex items-center justify-between shadow-md no-print">
          <div className="flex items-center gap-3">
            <button
              onClick={() => navigate(backPath)}
              className="p-2 hover:bg-slate-900 rounded-xl text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
              title="Volver al Proyecto"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <span className="text-[10px] text-amber-500 font-bold uppercase tracking-wider">
                Inspección en: {company?.nombre || 'Proyecto'}
              </span>
              <div className="flex items-center gap-2.5">
                <h1 className="text-base font-bold text-slate-100 animate-fade-in">
                  {cleanElementName(subestacion.nombre, subestacion.id, subestacion.codigo)}
                </h1>
                <span className="font-mono font-black text-amber-400 bg-slate-900 border border-amber-500/30 px-2.5 py-0.5 rounded-lg text-xs shadow-sm">
                  {subestacion.codigo || getElementCode(subestacion, subestacion.tipoElemento || 'AMBIENTAL_FISICA')}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <button
              onClick={() => window.print()}
              className="px-3.5 py-2 bg-amber-500 hover:bg-amber-400 active:scale-95 text-slate-950 rounded-xl transition-all cursor-pointer flex items-center gap-2 text-xs font-black shadow-sm"
              title="Guardar como PDF o Imprimir esta Inspección"
            >
              <Printer className="w-4 h-4" />
              <span className="hidden sm:inline">Guardar PDF</span>
            </button>
            <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 bg-slate-900 border border-slate-800 rounded-xl">
              <User className="w-4 h-4 text-slate-400" />
              <span className="text-xs font-semibold text-slate-300">{user?.email}</span>
            </div>
            <button
              onClick={handleLogout}
              className="p-2.5 bg-slate-900 hover:bg-red-950/40 hover:text-red-400 border border-slate-800 hover:border-red-900/60 rounded-xl transition-all cursor-pointer"
              title="Cerrar Sesión"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Formulario de Subestación */}
        <main className="flex-1 max-w-7xl print:max-w-none w-full mx-auto px-3 py-4 md:px-6 md:py-8 print:p-0">
          <SubestacionComponent
            subestacionData={subestacion}
            onUpdate={(updatedData) => updateSubestacion(targetProyecto?.id || subestacion?.proyectoId, tableroId, updatedData)}
            readOnly={user?.role === 'CLIENT'}
          />
        </main>
      </div>
    );
  }

  // 1.5. Renderizar Punto de Medición y Suministro
  if (puntoMedicion) {
    return (
      <div className="min-h-screen print:min-h-0 bg-slate-900 print:bg-white text-slate-100 print:text-slate-950 flex flex-col print:block antialiased">
        {/* Top Navbar */}
        <header className="bg-slate-950 border-b border-slate-800 px-4 py-3 md:px-6 md:py-4 flex items-center justify-between shadow-md no-print">
          <div className="flex items-center gap-3">
            <button
              onClick={() => navigate(backPath)}
              className="p-2 hover:bg-slate-900 rounded-xl text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
              title="Volver al Proyecto"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <span className="text-[10px] text-amber-500 font-bold uppercase tracking-wider">
                Punto de Medición en: {company.nombre}
              </span>
              <div className="flex items-center gap-2.5">
                <h1 className="text-base font-bold text-slate-100 animate-fade-in">
                  {cleanElementName(puntoMedicion.nombre, puntoMedicion.id, puntoMedicion.codigo)}
                </h1>
                <span className="font-mono font-black text-amber-400 bg-slate-900 border border-amber-500/30 px-2.5 py-0.5 rounded-lg text-xs shadow-sm">
                  {puntoMedicion.codigo || getElementCode(puntoMedicion, 'PUNTO_MEDICION')}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <button
              onClick={() => window.print()}
              className="px-3.5 py-2 bg-amber-500 hover:bg-amber-400 active:scale-95 text-slate-950 rounded-xl transition-all cursor-pointer flex items-center gap-2 text-xs font-black shadow-sm"
              title="Guardar como PDF o Imprimir este Levantamiento"
            >
              <Printer className="w-4 h-4" />
              <span className="hidden sm:inline">Guardar PDF</span>
            </button>
            <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 bg-slate-900 border border-slate-800 rounded-xl">
              <User className="w-4 h-4 text-slate-400" />
              <span className="text-xs font-semibold text-slate-300">{user?.email}</span>
            </div>
            <button
              onClick={handleLogout}
              className="p-2.5 bg-slate-900 hover:bg-red-950/40 hover:text-red-400 border border-slate-800 hover:border-red-900/60 rounded-xl transition-all cursor-pointer"
              title="Cerrar Sesión"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Formulario de Punto de Medición */}
        <main className="flex-1 max-w-7xl print:max-w-none w-full mx-auto px-3 py-4 md:px-6 md:py-8 print:p-0">
          <PuntoMedicionComponent
            puntoData={puntoMedicion}
            elementosCreados={projectElementosList}
            onUpdate={(updatedData) => {
              const projId = targetProyecto?.id || puntoMedicion?.proyectoId || null;
              if (isUnifilarPuntoMedicion) {
                const { datosTecnicos: incomingDt, ...topFields } = updatedData || {};
                updateElementoUnifilar(projId, tableroId, {
                  ...topFields,
                  datosTecnicos: {
                    ...(element?.datosTecnicos || {}),
                    ...(incomingDt || {}),
                    ...topFields
                  }
                });
              } else {
                updatePuntoMedicion(projId, tableroId, updatedData);
              }
            }}
            readOnly={user?.role === 'CLIENT'}
          />
        </main>
      </div>
    );
  }

  // 1.2 Renderizar Centro de Control de Motores (CCM)
  if (ccmItem) {
    return (
      <div className="min-h-screen print:min-h-0 bg-slate-900 print:bg-white text-slate-100 print:text-slate-950 flex flex-col print:block antialiased">
        {/* Top Navbar */}
        <header className="bg-slate-950 border-b border-slate-800 px-4 py-3 md:px-6 md:py-4 flex items-center justify-between shadow-md no-print">
          <div className="flex items-center gap-3">
            <button
              onClick={() => navigate(backPath)}
              className="p-2 hover:bg-slate-900 rounded-xl text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
              title="Volver al Proyecto"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <span className="text-[10px] text-amber-500 font-bold uppercase tracking-wider">
                Levantamiento de CCM
              </span>
              <div className="flex items-center gap-2.5">
                <h1 className="text-base font-bold text-slate-100 animate-fade-in">
                  {cleanElementName(ccmItem.nombre, ccmItem.id, ccmItem.codigo)}
                </h1>
                <span className="font-mono font-black text-amber-400 bg-slate-900 border border-amber-500/30 px-2.5 py-0.5 rounded-lg text-xs shadow-sm">
                  {ccmItem.codigo || getElementCode(ccmItem, 'CCM')}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <button
              onClick={() => window.print()}
              className="px-3.5 py-2 bg-amber-500 hover:bg-amber-400 active:scale-95 text-slate-950 rounded-xl transition-all cursor-pointer flex items-center gap-2 text-xs font-black shadow-sm"
              title="Guardar como PDF o Imprimir este Levantamiento"
            >
              <Printer className="w-4 h-4" />
              <span className="hidden sm:inline">Guardar PDF</span>
            </button>
            <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 bg-slate-900 border border-slate-800 rounded-xl">
              <User className="w-4 h-4 text-slate-400" />
              <span className="text-xs font-semibold text-slate-300">{user?.email}</span>
            </div>
            <button
              onClick={handleLogout}
              className="p-2.5 bg-slate-900 hover:bg-red-950/40 hover:text-red-400 border border-slate-800 hover:border-red-900/60 rounded-xl transition-all cursor-pointer"
              title="Cerrar Sesión"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Formulario de CCM */}
        <main className="flex-1 max-w-7xl print:max-w-none w-full mx-auto px-3 py-4 md:px-6 md:py-8 print:p-0">
          <CcmComponent
            ccmData={ccmItem}
            elementosCreados={projectElementosList}
            onUpdate={(updatedData) => {
              const projId = targetProyecto?.id || ccmItem?.proyectoId || null;
              if (isUnifilarCcm) {
                return updateElementoUnifilar(projId, tableroId, {
                  ...updatedData,
                  datosTecnicos: {
                    ...(element?.datosTecnicos || {}),
                    ...updatedData
                  }
                });
              } else {
                return updateCcm(projId, tableroId, updatedData);
              }
            }}
            readOnly={user?.role === 'CLIENT'}
          />
        </main>
      </div>
    );
  }

  // 1.3 Renderizar Transferencia Eléctrica (TRANSFER / ATS / MTS)
  if (element && element.tipoElemento === 'TRANSFER') {
    return (
      <div className="min-h-screen print:min-h-0 bg-slate-900 print:bg-white text-slate-100 print:text-slate-950 flex flex-col print:block antialiased">
        {/* Top Navbar */}
        <header className="bg-slate-950 border-b border-slate-800 px-4 py-3 md:px-6 md:py-4 flex items-center justify-between shadow-md no-print">
          <div className="flex items-center gap-3">
            <button
              onClick={() => navigate(backPath)}
              className="p-2 hover:bg-slate-900 rounded-xl text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
              title="Volver al Proyecto"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <span className="text-[10px] text-amber-500 font-bold uppercase tracking-wider">
                Unidad de Transferencia (ATS / MTS)
              </span>
              <div className="flex items-center gap-2.5">
                <h1 className="text-base font-bold text-slate-100 animate-fade-in">
                  {cleanElementName(element.nombre, element.id, element.codigo)}
                </h1>
                <span className="font-mono font-black text-amber-400 bg-slate-900 border border-amber-500/30 px-2.5 py-0.5 rounded-lg text-xs shadow-sm">
                  {element.codigo || getElementCode(element, 'TRANSFER')}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <button
              onClick={() => window.print()}
              className="px-3.5 py-2 bg-amber-500 hover:bg-amber-400 active:scale-95 text-slate-950 rounded-xl transition-all cursor-pointer flex items-center gap-2 text-xs font-black shadow-sm"
              title="Guardar como PDF o Imprimir esta Transferencia"
            >
              <Printer className="w-4 h-4" />
              <span className="hidden sm:inline">Guardar PDF</span>
            </button>
            <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 bg-slate-900 border border-slate-800 rounded-xl">
              <User className="w-4 h-4 text-slate-400" />
              <span className="text-xs font-semibold text-slate-300">{user?.email}</span>
            </div>
            <button
              onClick={handleLogout}
              className="p-2.5 bg-slate-900 hover:bg-red-950/40 hover:text-red-400 border border-slate-800 hover:border-red-900/60 rounded-xl transition-all cursor-pointer"
              title="Cerrar Sesión"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Componente de Transferencia */}
        <main className="flex-1 max-w-7xl print:max-w-none w-full mx-auto px-3 py-4 md:px-6 md:py-8 print:p-0">
          <TransferComponent
            transferData={element}
            onUpdate={(updatedData) => updateElementoUnifilar(targetProyecto?.id || null, tableroId, updatedData)}
            readOnly={user?.role === 'CLIENT'}
          />
        </main>
      </div>
    );
  }

  // 1.4 Renderizar Variador de Frecuencia (VARIADOR_FRECUENCIA / VFD)
  if (element && element.tipoElemento === 'VARIADOR_FRECUENCIA') {
    return (
      <div className="min-h-screen print:min-h-0 bg-slate-900 print:bg-white text-slate-100 print:text-slate-950 flex flex-col print:block antialiased">
        <header className="bg-slate-950 border-b border-slate-800 px-4 py-3 md:px-6 md:py-4 flex items-center justify-between shadow-md no-print">
          <div className="flex items-center gap-3">
            <button
              onClick={() => navigate(backPath)}
              className="p-2 hover:bg-slate-900 rounded-xl text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
              title="Volver al Proyecto"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <span className="text-[10px] text-fuchsia-400 font-bold uppercase tracking-wider">
                Variador de Frecuencia (VFD / VSD)
              </span>
              <div className="flex items-center gap-2.5">
                <h1 className="text-base font-bold text-slate-100 animate-fade-in">
                  {cleanElementName(element.nombre, element.id, element.codigo)}
                </h1>
                <span className="font-mono font-black text-fuchsia-300 bg-slate-900 border border-fuchsia-500/30 px-2.5 py-0.5 rounded-lg text-xs shadow-sm">
                  {element.codigo || getElementCode(element, 'VARIADOR_FRECUENCIA')}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <button
              onClick={() => window.print()}
              className="px-3.5 py-2 bg-amber-500 hover:bg-amber-400 active:scale-95 text-slate-950 rounded-xl transition-all cursor-pointer flex items-center gap-2 text-xs font-black shadow-sm"
              title="Guardar como PDF o Imprimir este Variador"
            >
              <Printer className="w-4 h-4" />
              <span className="hidden sm:inline">Guardar PDF</span>
            </button>
            <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 bg-slate-900 border border-slate-800 rounded-xl">
              <User className="w-4 h-4 text-slate-400" />
              <span className="text-xs font-semibold text-slate-300">{user?.email}</span>
            </div>
            <button
              onClick={handleLogout}
              className="p-2.5 bg-slate-900 hover:bg-red-950/40 hover:text-red-400 border border-slate-800 hover:border-red-900/60 rounded-xl transition-all cursor-pointer"
              title="Cerrar Sesión"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        <main className="flex-1 max-w-7xl print:max-w-none w-full mx-auto px-3 py-4 md:px-6 md:py-8 print:p-0">
          <VariadorFrecuenciaComponent
            vfdData={element}
            onUpdate={(updatedData) => updateElementoUnifilar(targetProyecto?.id || null, tableroId, updatedData)}
            readOnly={user?.role === 'CLIENT'}
          />
        </main>
      </div>
    );
  }

  // 2. Renderizar Elemento Especial (Generador / Trafo / Otro)
  if (element && element.tipoElemento !== 'TABLERO') {
    return (
      <div className="min-h-screen print:min-h-0 bg-slate-900 print:bg-white text-slate-100 print:text-slate-950 flex flex-col print:block antialiased">
        {/* Top Navbar */}
        <header className="bg-slate-950 border-b border-slate-800 px-4 py-3 md:px-6 md:py-4 flex items-center justify-between shadow-md no-print">
          <div className="flex items-center gap-3">
            <button
              onClick={() => navigate(backPath)}
              className="p-2 hover:bg-slate-900 rounded-xl text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
              title="Volver al Proyecto"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <span className="text-[10px] text-amber-500 font-bold uppercase tracking-wider">
                Ficha Técnica en: {company.nombre}
              </span>
              <div className="flex items-center gap-2.5">
                <h1 className="text-base font-bold text-slate-100">
                  {cleanElementName(element.nombre, element.id, element.codigo)}
                </h1>
                <span className="font-mono font-black text-amber-400 bg-slate-900 border border-amber-500/30 px-2.5 py-0.5 rounded-lg text-xs shadow-sm">
                  {element.codigo || getElementCode(element, element.tipoElemento || 'TABLERO')}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <button
              onClick={() => window.print()}
              className="px-3.5 py-2 bg-amber-500 hover:bg-amber-400 active:scale-95 text-slate-950 rounded-xl transition-all cursor-pointer flex items-center gap-2 text-xs font-black shadow-sm"
              title="Guardar como PDF o Imprimir esta Ficha Técnica"
            >
              <Printer className="w-4 h-4" />
              <span className="hidden sm:inline">Guardar PDF</span>
            </button>
            <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 bg-slate-900 border border-slate-800 rounded-xl">
              <User className="w-4 h-4 text-slate-400" />
              <span className="text-xs font-semibold text-slate-300">{user?.email}</span>
            </div>
            <button
              onClick={handleLogout}
              className="p-2.5 bg-slate-900 hover:bg-red-950/40 hover:text-red-400 border border-slate-800 hover:border-red-900/60 rounded-xl transition-all cursor-pointer"
              title="Cerrar Sesión"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Ficha Técnica del Elemento */}
        <main className="flex-1 max-w-7xl print:max-w-none w-full mx-auto px-3 py-4 md:px-6 md:py-8 print:p-0">
          <ErrorBoundary title="Error al cargar la ficha técnica del elemento">
            <FichaTecnicaComponent
              elementoData={element}
              onUpdate={(updatedData) => updateElementoUnifilar(targetProyecto?.id || null, tableroId, updatedData)}
              readOnly={user?.role === 'CLIENT'}
            />
          </ErrorBoundary>
        </main>
      </div>
    );
  }

  // 3. Renderizar Ficha de Tablero Termográfico (TABLERO)
  const enrichedTablero = {
    id: element?.id || tableroId,
    nombre: element?.nombre || 'Tablero Eléctrico',
    ubicacion: element?.ubicacion || '',
    alimentadoPor: element?.alimentadoPor || '',
    alimentadoPorId: element?.alimentadoPorId || element?.datosTecnicos?.alimentadoPorId || element?.datosTecnicos?.alimentadorId || null,
    foto: element?.foto || null,
    fotoBlob: element?.fotoBlob || null,
    observacionesGenerales: element?.observacionesGenerales || '',
    proyectoId: targetProyecto?.id || element?.proyectoId || null,
    empresaId: company?.id || null,
    ...(element?.datosTecnicos || {}),
    circuits: Array.isArray(element?.datosTecnicos?.circuits)
      ? element.datosTecnicos.circuits
      : (Array.isArray(element?.circuits) ? element.circuits : []),
    nombreEmpresa: company?.nombre || ''
  };

  const handleUpdateTablero = (updatedData) => {
    const { 
      id, nombre, ubicacion, alimentadoPor, alimentadoPorId, foto, fotoBlob, eliminarFoto, observacionesGenerales, 
      nombreEmpresa, ...datosTecnicos 
    } = updatedData;

    const nextCircuits = updatedData.circuits !== undefined 
      ? updatedData.circuits 
      : (datosTecnicos.circuits !== undefined ? datosTecnicos.circuits : (element?.circuits || []));

    const nextAlimentadoPorId = alimentadoPorId !== undefined
      ? alimentadoPorId
      : (datosTecnicos.alimentadoPorId !== undefined
          ? datosTecnicos.alimentadoPorId
          : (datosTecnicos.alimentadorId !== undefined ? datosTecnicos.alimentadorId : (element?.alimentadoPorId ?? null)));

    return updateElementoUnifilar(targetProyecto?.id || element?.proyectoId || null, tableroId, {
      nombre,
      ubicacion,
      alimentadoPor,
      alimentadoPorId: nextAlimentadoPorId,
      foto: eliminarFoto ? null : (foto !== undefined ? foto : (element?.foto || null)),
      fotoBlob: eliminarFoto ? null : (fotoBlob !== undefined ? fotoBlob : (element?.fotoBlob || null)),
      eliminarFoto: Boolean(eliminarFoto),
      observacionesGenerales,
      circuits: nextCircuits,
      datosTecnicos: {
        ...datosTecnicos,
        alimentadoPorId: nextAlimentadoPorId,
        circuits: nextCircuits
      }
    });
  };

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 flex flex-col antialiased print:min-h-0 print:bg-white print:text-slate-950 print:block">
      {/* Top Navbar */}
      <header className="bg-slate-950 border-b border-slate-800 px-4 py-3 md:px-6 md:py-4 flex items-center justify-between shadow-md no-print">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate(backPath)}
            className="p-2 hover:bg-slate-900 rounded-xl text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
            title="Volver al Proyecto"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <span className="text-[10px] text-amber-500 font-bold uppercase tracking-wider">
              Inspeccionando para: {company.nombre}
            </span>
            <div className="flex items-center gap-2.5">
              <h1 className="text-base font-bold text-slate-100">
                {cleanElementName(element.nombre, element.id, element.codigo)}
              </h1>
              <span className="font-mono font-black text-amber-400 bg-slate-900 border border-amber-500/30 px-2.5 py-0.5 rounded-lg text-xs shadow-sm">
                {element.codigo || getElementCode(element, 'TABLERO')}
              </span>
            </div>
          </div>
        </div>

        {/* User / Logout */}
        <div className="flex items-center gap-4">
          <button
            onClick={() => window.print()}
            className="px-3.5 py-2 bg-amber-500 hover:bg-amber-400 active:scale-95 text-slate-950 rounded-xl transition-all cursor-pointer flex items-center gap-2 text-xs font-black shadow-sm"
            title="Guardar como PDF o Imprimir esta Plantilla"
          >
            <Printer className="w-4 h-4" />
            <span className="hidden sm:inline">Guardar PDF</span>
          </button>
          <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 bg-slate-900 border border-slate-800 rounded-xl">
            <User className="w-4 h-4 text-slate-400" />
            <span className="text-xs font-semibold text-slate-300">{user?.email}</span>
          </div>
          <button
            onClick={handleLogout}
            className="p-2.5 bg-slate-900 hover:bg-red-950/40 hover:text-red-400 border border-slate-800 hover:border-red-900/60 rounded-xl transition-all cursor-pointer"
            title="Cerrar Sesión"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Renders Tablero Component */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-3 py-4 md:px-6 md:py-8 print:p-0 print:max-w-none print:w-full">
        <ErrorBoundary title="Error al cargar la planilla del tablero">
          <TableroComponent
            tableroData={enrichedTablero}
            onUpdateTablero={handleUpdateTablero}
            readOnly={user?.role === 'CLIENT'}
          />
        </ErrorBoundary>
      </main>
    </div>
  );
};

import SyncStatusBanner from './components/SyncStatusBanner';
import ToastNotification from './components/ToastNotification';
import PanelConflictosCircuitos from './components/PanelConflictosCircuitos';
import ErrorBoundary from './components/ErrorBoundary';
import { ConfirmProvider } from './context/ConfirmContext';

export function App() {
  return (
    <ErrorBoundary title="Error general en la aplicación">
      <BrowserRouter>
        <ConfirmProvider>
          <SyncStatusBanner />
          <ToastNotification />
          <PanelConflictosCircuitos />
        <Routes>
          <Route path="/login" element={<LoginView />} />
          
          {/* Rutas protegidas bajo el Layout con Barra Lateral */}
          <Route element={<ProtectedRoute><SidebarLayout /></ProtectedRoute>}>
            <Route path="/" element={<DashboardView />} />
            <Route path="/reportes" element={<ReportesView />} />
            <Route path="/backups" element={<BackupView />} />
            <Route path="/backup" element={<BackupView />} />
            <Route path="/empresa/:companyId" element={<EmpresaView />} />
            <Route path="/empresa/:companyId/proyecto/:proyectoId" element={<ProyectoView />} />
            <Route path="/empresa/:companyId/proyecto/:proyectoId/informe" element={<InformeCompiladoView />} />
            <Route path="/empresa/:companyId/tablero/:tableroId" element={<TableroWrapper />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </ConfirmProvider>
    </BrowserRouter>
    </ErrorBoundary>
  );
}

export default App;
