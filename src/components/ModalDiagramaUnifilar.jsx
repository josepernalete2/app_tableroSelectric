import React, { useState, useEffect, useRef, useMemo } from 'react';
import CustomCombobox from './CustomCombobox';
import { 
  X, 
  ExternalLink, 
  Info, 
  Zap, 
  Trash2, 
  Link2, 
  Unlink, 
  Plus, 
  Check, 
  Cpu, 
  ShieldAlert, 
  FolderOpen,
  AlertCircle,
  Eye,
  EyeOff,
  Loader2,
  PanelLeft,
  PanelRight,
  Maximize2,
  Minimize2
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import DiagramaUnifilarBlueprint from './DiagramaUnifilarBlueprint';
import SelectorAlimentadorJerarquico from './SelectorAlimentadorJerarquico';
import useStore, { getElementCode, resolveElementParentDisplay, resolveElementAlimentaADisplay } from '../store/useStore';
import { useConfirm } from '../context/ConfirmContext';

function prepareVectorSvgForPrint(liveSvg, customViewBox = null) {
  const clonedSvg = liveSvg.cloneNode(true);
  clonedSvg.removeAttribute('width');
  clonedSvg.removeAttribute('height');
  clonedSvg.removeAttribute('style');
  clonedSvg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  clonedSvg.setAttribute('text-rendering', 'geometricPrecision');

  // Eliminar rejilla CAD, marco de encuadre y outlines animados de selección
  clonedSvg.querySelectorAll('rect').forEach((r) => {
    const fill = String(r.getAttribute('fill') || '');
    if (fill.includes('cad-grid')) r.remove();
  });
  clonedSvg.querySelectorAll('[data-crop-overlay="true"], .animate-pulse').forEach((el) => el.remove());

  if (customViewBox) {
    clonedSvg.setAttribute('viewBox', customViewBox);
  } else {
    const attrVb = liveSvg.getAttribute('data-crop-viewbox') || liveSvg.getAttribute('data-content-viewbox');
    let minX = 0;
    let minY = 0;
    let bboxW = 1200;
    let bboxH = 800;

    const parsedAttr = String(attrVb || '').trim().split(/\s+/).map(Number);
    if (parsedAttr.length === 4 && parsedAttr.every(Number.isFinite) && parsedAttr[2] > 10 && parsedAttr[3] > 10) {
      [minX, minY, bboxW, bboxH] = parsedAttr;
    } else {
      let rawMinX = Infinity;
      let rawMinY = Infinity;
      let rawMaxX = -Infinity;
      let rawMaxY = -Infinity;
      liveSvg.querySelectorAll('[data-nodeid]').forEach((nodeEl) => {
        const tr = String(nodeEl.getAttribute('transform') || '');
        const m = tr.match(/translate\(\s*([-0-9.]+)\s*,\s*([-0-9.]+)\s*\)/);
        if (m) {
          const nx = parseFloat(m[1]);
          const ny = parseFloat(m[2]);
          rawMinX = Math.min(rawMinX, nx - 110);
          rawMaxX = Math.max(rawMaxX, nx + 175);
          rawMinY = Math.min(rawMinY, ny - 60);
          rawMaxY = Math.max(rawMaxY, ny + 85);
        }
      });
      if (Number.isFinite(rawMinX) && Number.isFinite(rawMaxX)) {
        minX = Math.floor(rawMinX - 50);
        minY = Math.floor(rawMinY - 40);
        bboxW = Math.ceil(rawMaxX - rawMinX + 100);
        bboxH = Math.ceil(rawMaxY - rawMinY + 80);
      }
    }
    clonedSvg.setAttribute('viewBox', `${minX} ${minY} ${bboxW} ${bboxH}`);
  }

  // Calcular boost tipográfico adaptativo según el tamaño del viewBox
  const vbParts = String(clonedSvg.getAttribute('viewBox') || '0 0 1200 800').split(/\s+/).map(Number);
  const vbMax = Math.max(vbParts[2] || 1200, vbParts[3] || 800);
  const scaleBoost = Math.max(1.1, Math.min(1.9, vbMax / 1450));

  // Alto contraste técnico sobre blanco puro + fuentes vectoriales nítidas
  clonedSvg.querySelectorAll('text').forEach((t) => {
    const curFill = String(t.getAttribute('fill') || '').toLowerCase();
    if (!curFill || curFill === '#cbd5e1' || curFill === '#e2e8f0' || curFill === '#f8fafc' || curFill === '#64748b' || curFill === '#94a3b8' || curFill === 'white' || curFill === '#ffffff' || curFill === '#38bdf8') {
      t.setAttribute('fill', '#0f172a');
    }
    const isMono = String(t.getAttribute('class') || '').includes('font-mono');
    t.setAttribute('font-family', isMono ? 'Consolas, "Courier New", monospace' : 'Arial, Helvetica, sans-serif');
    const fs = parseFloat(t.getAttribute('font-size') || '0');
    if (fs > 0 && fs < 10) {
      t.setAttribute('font-size', String(Math.round(fs * scaleBoost * 10) / 10));
    }
  });

  clonedSvg.querySelectorAll('path, line, polyline, polygon, rect, circle').forEach((el) => {
    const stroke = String(el.getAttribute('stroke') || '').toLowerCase();
    const fill = String(el.getAttribute('fill') || '').toLowerCase();
    if (stroke === '#cbd5e1' || stroke === '#94a3b8' || stroke === '#64748b' || stroke === '#334155' || stroke === '#475569') {
      el.setAttribute('stroke', '#0f172a');
    }
    if (fill === '#020617' || fill === '#0f172a' || fill === '#1e293b' || fill === '#082f49' || fill === '#1e1b4b' || fill === '#022c22' || fill === '#311042' || fill === '#083344' || fill === '#0b1526') {
      el.setAttribute('fill', '#ffffff');
    }
  });

  const serializer = new XMLSerializer();
  return serializer.serializeToString(clonedSvg);
}

/**
 * Exporta / Imprime el Diagrama Unifilar en orientación horizontal real (Carta 11×8.5" o Tabloide 17×11"),
 * 100% vectorial, sin recortes y con hojas adicionales por rama cuando hay múltiples ramas.
 */
export function printUnifilarA4Landscape({
  companyName = 'EMPRESA',
  projectName = 'PROYECTO',
  paperSize = null,
  includeBranchZoom = true
} = {}) {
  const liveSvg = document.querySelector('svg[data-unifilar-svg="true"]');
  if (!liveSvg) {
    window.print();
    return;
  }

  const nodeCount = liveSvg.querySelectorAll('[data-nodeid]').length;
  const resolvedPaper = paperSize || (nodeCount > 14 ? 'TABLOID_LANDSCAPE' : 'LETTER_LANDSCAPE');
  const isTabloid = resolvedPaper === 'TABLOID_LANDSCAPE';
  const pageRule = isTabloid ? '17in 11in' : '11in 8.5in';
  const pageMargin = isTabloid ? '10mm' : '8mm';

  let branchesMeta = [];
  try {
    const rawMeta = liveSvg.getAttribute('data-branches-meta');
    if (rawMeta) branchesMeta = JSON.parse(rawMeta);
  } catch {
    branchesMeta = [];
  }

  const pages = [
    {
      code: 'IE-01',
      title: 'DIAGRAMA UNIFILAR GENERAL',
      svgMarkup: prepareVectorSvgForPrint(liveSvg, null)
    }
  ];

  if (includeBranchZoom && Array.isArray(branchesMeta) && branchesMeta.length >= 2) {
    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    branchesMeta.forEach((b, idx) => {
      if (!b?.viewBox) return;
      const suffix = letters[idx] || String(idx + 1);
      pages.push({
        code: `IE-01${suffix}`,
        title: `DETALLE RAMA: ${String(b.rootName || b.rootCode || `Rama ${idx + 1}`).toUpperCase()}`,
        svgMarkup: prepareVectorSvgForPrint(liveSvg, b.viewBox)
      });
    });
  }

  const fechaStr = new Date().toLocaleDateString('es-ES');
  const safeCompany = String(companyName || 'EMPRESA').replace(/</g, '&lt;');
  const safeProject = String(projectName || 'PROYECTO').replace(/</g, '&lt;');
  const encuadreLabel = liveSvg.getAttribute('data-crop-viewbox') ? 'Encuadre Personalizado' : 'Ajuste Automático';
  const formatLabel = isTabloid ? 'Tabloide 17×11"' : 'Carta 11×8.5"';

  const legendMarkup = `
        <div class="legend">
          <strong>Leyenda:</strong>
          <span class="leg-item">
            <svg width="14" height="14" viewBox="0 0 24 24"><rect x="5" y="2" width="14" height="20" fill="none" stroke="#0f172a" stroke-width="1.8"/><line x1="5" y1="8" x2="19" y2="8" stroke="#0f172a" stroke-width="1.5"/><text x="12" y="17" text-anchor="middle" font-size="6" font-weight="bold" fill="#0f172a">kWh</text></svg>
            Medidor
          </span>
          <span class="leg-item">
            <svg width="14" height="14" viewBox="0 0 24 24"><circle cx="12" cy="8" r="5.5" fill="none" stroke="#0f172a" stroke-width="1.8"/><circle cx="12" cy="16" r="5.5" fill="none" stroke="#0f172a" stroke-width="1.8"/></svg>
            Trafo
          </span>
          <span class="leg-item">
            <svg width="14" height="14" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="#0f172a" stroke-width="1.8"/><text x="12" y="15.5" text-anchor="middle" font-size="10" font-weight="bold" fill="#0f172a">G</text></svg>
            Gen.
          </span>
          <span class="leg-item">
            <svg width="14" height="14" viewBox="0 0 24 24"><rect x="2" y="6" width="20" height="12" fill="none" stroke="#0f172a" stroke-width="1.8"/><text x="12" y="14.5" text-anchor="middle" font-size="6.5" font-weight="bold" fill="#0f172a">ATS</text></svg>
            ATS
          </span>
          <span class="leg-item">
            <svg width="14" height="14" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" fill="none" stroke="#0f172a" stroke-width="1.8"/><polygon points="3,20 21,20 21,4" fill="#0f172a"/></svg>
            Tablero
          </span>
          <span class="leg-item">
            <svg width="14" height="14" viewBox="0 0 24 24"><rect x="4" y="3" width="16" height="18" fill="none" stroke="#0f172a" stroke-width="1.8"/><line x1="7" y1="10" x2="17" y2="10" stroke="#0f172a" stroke-width="2"/><line x1="7" y1="14" x2="17" y2="14" stroke="#0f172a" stroke-width="2"/></svg>
            Condens.
          </span>
          <span class="leg-item">
            <svg width="14" height="14" viewBox="0 0 24 24"><rect x="4" y="2" width="16" height="20" fill="none" stroke="#0f172a" stroke-width="1.8"/><line x1="4" y1="6" x2="20" y2="6" stroke="#0f172a" stroke-width="1.4"/><line x1="4" y1="18" x2="20" y2="18" stroke="#0f172a" stroke-width="1.4"/><text x="12" y="14" text-anchor="middle" font-size="5.5" font-weight="bold" fill="#0f172a">MCC</text></svg>
            CCM
          </span>
          <span class="leg-item">
            <svg width="14" height="14" viewBox="0 0 24 24"><rect x="2" y="5" width="20" height="14" rx="2" fill="none" stroke="#0f172a" stroke-width="1.8"/><text x="12" y="14.5" text-anchor="middle" font-size="6" font-weight="bold" fill="#0f172a">VFD</text></svg>
            VFD
          </span>
          <span class="leg-item">
            <svg width="14" height="14" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="#0f172a" stroke-width="1.8"/><text x="12" y="15.5" text-anchor="middle" font-size="9.5" font-weight="bold" fill="#0f172a">M</text></svg>
            Motor
          </span>
          <span class="leg-item">
            <svg width="14" height="14" viewBox="0 0 24 24"><line x1="12" y1="2" x2="12" y2="22" stroke="#0f172a" stroke-width="1.8"/><path d="M 12 7 A 5 5 0 0 1 12 17" fill="none" stroke="#0f172a" stroke-width="1.8"/></svg>
            Breaker
          </span>
          <span class="leg-item">
            <svg width="14" height="14" viewBox="0 0 24 24"><line x1="12" y1="3" x2="12" y2="13" stroke="#0f172a" stroke-width="1.8"/><line x1="5" y1="13" x2="19" y2="13" stroke="#0f172a" stroke-width="1.8"/><line x1="8" y1="17" x2="16" y2="17" stroke="#0f172a" stroke-width="1.8"/></svg>
            SPAT
          </span>
        </div>`;

  const sheetsHtml = pages.map((p, idx) => `
  <div class="sheet${idx < pages.length - 1 ? ' page-break' : ''}">
    <div class="frame">
      <div class="header">
        <div>
          <div class="header-title">${p.title}</div>
          <div style="font-size: 9pt; font-weight: 700; color: #1e293b;">${safeCompany} — ${safeProject}</div>
        </div>
        <div class="header-meta">
          <div><strong>Fecha:</strong> ${fechaStr}</div>
          <div><strong>Plano:</strong> ${p.code} • ${formatLabel} • ${encuadreLabel}</div>
        </div>
      </div>
      <div class="canvas-wrap">${p.svgMarkup}</div>
      <div class="footer">
        ${legendMarkup}
        <span>Selectric CAD • ${p.code}</span>
      </div>
    </div>
  </div>`).join('\n');

  const htmlDoc = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>Diagrama Unifilar - ${safeProject}</title>
  <style>
    @page { size: ${pageRule}; margin: ${pageMargin}; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: 100%;
      height: 100%;
      background: #ffffff;
      color: #0f172a;
      font-family: Arial, Helvetica, sans-serif;
    }
    .sheet {
      width: 100%;
      height: 100vh;
      max-height: 100vh;
      padding: 2mm;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      background: #ffffff;
      overflow: hidden;
      page-break-inside: avoid;
    }
    .sheet.page-break {
      page-break-after: always;
    }
    .frame {
      width: 100%;
      height: 100%;
      border: 1.5px solid #0f172a;
      padding: 4mm;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      overflow: hidden;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-bottom: 1.5px solid #0f172a;
      padding-bottom: 2.5mm;
      margin-bottom: 2mm;
      flex-shrink: 0;
    }
    .header-title { font-size: 12pt; font-weight: 900; letter-spacing: 0.04em; text-transform: uppercase; }
    .header-meta { font-size: 8.5pt; color: #334155; text-align: right; line-height: 1.35; }
    .canvas-wrap {
      flex: 1;
      min-height: 0;
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
      background: #ffffff;
    }
    .canvas-wrap svg {
      width: 100%;
      height: 100%;
      display: block;
    }
    .footer {
      border-top: 1px solid #0f172a;
      padding-top: 2mm;
      margin-top: 2mm;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      font-size: 7.5pt;
      color: #0f172a;
      flex-shrink: 0;
      white-space: nowrap;
      overflow: hidden;
    }
    .legend {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: nowrap;
    }
    .leg-item {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-weight: 600;
    }
  </style>
</head>
<body>
${sheetsHtml}
  <script>
    window.onload = function () {
      setTimeout(function () {
        window.focus();
        window.print();
      }, 150);
    };
  </script>
</body>
</html>`;

  const printWin = window.open('', '_blank', 'width=1200,height=820');
  if (printWin) {
    printWin.document.open();
    printWin.document.write(htmlDoc);
    printWin.document.close();
    return;
  }

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);
  const idoc = iframe.contentWindow?.document;
  if (idoc) {
    idoc.open();
    idoc.write(htmlDoc);
    idoc.close();
    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => iframe.remove(), 2000);
    }, 200);
  }
}

export default function ModalDiagramaUnifilar({ 
  isOpen, 
  onClose, 
  elementos = [], 
  companyName, 
  projectName = 'SISTEMA ELÉCTRICO',
  proyectoId = null,
  companyId = null
}) {
  const navigate = useNavigate();
  const { user, addElementoUnifilar, updateElementoUnifilar, deleteElementoUnifilar, showToast } = useStore();
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [expandedNodeIds, setExpandedNodeIds] = useState([]);
  const [paperSize, setPaperSize] = useState(() => (elementos?.length > 14 ? 'TABLOID_LANDSCAPE' : 'LETTER_LANDSCAPE'));
  const [includeBranchZoom, setIncludeBranchZoom] = useState(true);
  const [deletePassword, setDeletePassword] = useState('');
  const [showDeletePassword, setShowDeletePassword] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);

  const [selectedNodeId, setSelectedNodeId] = useState(null);
  const selectedNode = useMemo(
    () => (selectedNodeId ? elementos.find((e) => e.id === selectedNodeId) || null : null),
    [elementos, selectedNodeId]
  );
  const elementosRef = useRef(elementos);
  elementosRef.current = elementos;
  
  // Estados de edición del nodo seleccionado
  const [editNombre, setEditNombre] = useState('');
  const [editTipo, setEditTipo] = useState('');
  const [editUbicacion, setEditUbicacion] = useState('');
  const [editAlimentadoPor, setEditAlimentadoPor] = useState('');
  const [editAlimentadoPorId, setEditAlimentadoPorId] = useState(null);
  const [editAlimentaA, setEditAlimentaA] = useState('');
  const [editAlimentaAIds, setEditAlimentaAIds] = useState([]);
  const [editKva, setEditKva] = useState('');
  const [editFases, setEditFases] = useState('');
  const [editObservaciones, setEditObservaciones] = useState('');

  // Estados de Modo Conexión
  const [isConnectionMode, setIsConnectionMode] = useState(false);
  const [connectionSource, setConnectionSource] = useState(null); // Nodo origen

  // Paneles laterales independientes y Modo Enfoque ("Expandir Plano")
  const [isNarrowScreen, setIsNarrowScreen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 1024 : false
  );
  const [showLeftPanel, setShowLeftPanel] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [showRightPanel, setShowRightPanel] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const prevPanelsRef = useRef({ left: true, right: true });

  useEffect(() => {
    const handleResize = () => {
      setIsNarrowScreen(window.innerWidth < 1024);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    if (isOpen) {
      const narrow = typeof window !== 'undefined' ? window.innerWidth < 1024 : false;
      setIsNarrowScreen(narrow);
      setShowLeftPanel(!narrow);
      setShowRightPanel(!narrow);
    }
  }, [isOpen]);

  const isFocusMode = !showLeftPanel && !showRightPanel;

  const handleToggleFocusMode = () => {
    if (!isFocusMode) {
      prevPanelsRef.current = { left: showLeftPanel, right: showRightPanel };
      setShowLeftPanel(false);
      setShowRightPanel(false);
    } else {
      const prev = prevPanelsRef.current;
      if (prev.left || prev.right) {
        setShowLeftPanel(prev.left);
        setShowRightPanel(prev.right);
      } else {
        setShowLeftPanel(true);
        setShowRightPanel(true);
      }
    }
  };

  // Hidratar formulario únicamente cuando cambia el ID seleccionado (evita cascadas de setState en tiempo real)
  useEffect(() => {
    const curList = elementosRef.current || [];
    const node = selectedNodeId ? curList.find((e) => e.id === selectedNodeId) || null : null;
    if (node) {
      setEditNombre(node.nombre || '');
      setEditTipo(node.tipoElemento || 'TABLERO');
      setEditUbicacion(node.ubicacion || '');
      const resolvedParentDisplay = resolveElementParentDisplay(node, curList);
      setEditAlimentadoPor(resolvedParentDisplay || node.alimentadoPor || '');
      setEditAlimentadoPorId(node.alimentadoPorId || node.datosTecnicos?.alimentadoPorId || null);

      const downResolved = resolveElementAlimentaADisplay(node, curList);
      setEditAlimentaA(downResolved.text || node.datosTecnicos?.alimentaA || node.alimentaA || '');
      setEditAlimentaAIds(
        downResolved.ids.length > 0
          ? downResolved.ids
          : (node.datosTecnicos?.alimentaAIds || node.alimentaAIds || [])
      );
      setEditKva(node.datosTecnicos?.kva || node.datosTecnicos?.potenciaKva || '');
      setEditFases(node.datosTecnicos?.fases || node.maxPoles || '');
      setEditObservaciones(node.observacionesGenerales || '');
    } else {
      setEditAlimentadoPorId(null);
      setEditAlimentaA('');
      setEditAlimentaAIds([]);
      resetEditForm();
    }
  }, [selectedNodeId]);

  const resetEditForm = () => {
    setEditNombre('');
    setEditTipo('');
    setEditUbicacion('');
    setEditAlimentadoPor('');
    setEditAlimentadoPorId(null);
    setEditKva('');
    setEditFases('');
    setEditObservaciones('');
  };

  // Catálogo de símbolos eléctricos para el panel izquierdo

  const catalogOfSymbols = [
    {
      type: 'PUNTO_SUMINISTRO',
      label: 'Medidor (kWh)',
      desc: 'Punto de suministro',
      icon: (
        <svg width="20" height="22" viewBox="0 0 24 24" className="overflow-visible fill-none stroke-current text-sky-400">
          <rect x="5" y="2" width="14" height="20" rx="1" strokeWidth="1.8" />
          <line x1="5" y1="8" x2="19" y2="8" strokeWidth="1.4" />
          <text x="12" y="17" textAnchor="middle" fontSize="6" fontWeight="bold" fill="currentColor" stroke="none">kWh</text>
        </svg>
      )
    },
    { 
      type: 'TABLERO', 
      label: 'Tablero Eléctrico', 
      desc: 'Panel de distribución', 
      icon: (
        <svg width="22" height="18" viewBox="0 0 24 20" className="overflow-visible stroke-current text-sky-400">
          <rect x="2" y="2" width="20" height="16" fill="none" strokeWidth="1.8" />
          <polygon points="2,18 22,18 22,2" fill="currentColor" />
        </svg>
      )
    },
    { 
      type: 'TRANSFORMADOR', 
      label: 'Transformador', 
      desc: 'Reductor/Elevador', 
      icon: (
        <svg width="20" height="20" viewBox="0 0 20 20" className="overflow-visible fill-none stroke-current text-violet-400">
          <circle cx="10" cy="7" r="5" strokeWidth="1.6" />
          <circle cx="10" cy="13" r="5" strokeWidth="1.6" />
        </svg>
      ) 
    },
    { 
      type: 'GENERADOR', 
      label: 'Generador / Planta', 
      desc: 'Generador auxiliar', 
      icon: <div className="w-5 h-5 rounded-full border border-amber-500 flex items-center justify-center text-[10px] font-bold text-amber-500 bg-amber-950/20">G</div> 
    },
    { 
      type: 'TRANSFER', 
      label: 'Transferencia (ATS)', 
      desc: 'Conmutador ATS / MTS', 
      icon: <div className="w-7 h-4 border border-emerald-500 rounded text-[7px] font-black text-center text-emerald-400 bg-emerald-950/20 leading-tight">ATS</div> 
    },
    {
      type: 'BANCO_CONDENSADOR',
      label: 'Banco Condensadores',
      desc: 'Compensación kVAR',
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" className="overflow-visible fill-none stroke-current text-cyan-400">
          <rect x="4" y="3" width="16" height="18" rx="2" strokeWidth="1.6" />
          <line x1="7" y1="10" x2="17" y2="10" strokeWidth="2.2" />
          <line x1="7" y1="14" x2="17" y2="14" strokeWidth="2.2" />
        </svg>
      )
    },
    {
      type: 'CCM',
      label: 'CCM (MCC)',
      desc: 'Centro Control Motores',
      icon: (
        <svg width="20" height="22" viewBox="0 0 24 24" className="overflow-visible fill-none stroke-current text-slate-200">
          <rect x="4" y="2" width="16" height="20" strokeWidth="1.6" />
          <line x1="4" y1="6" x2="20" y2="6" strokeWidth="1.4" />
          <line x1="4" y1="18" x2="20" y2="18" strokeWidth="1.4" />
          <text x="12" y="14" textAnchor="middle" fontSize="5.5" fontWeight="bold" fill="currentColor" stroke="none">MCC</text>
        </svg>
      )
    },
    {
      type: 'VARIADOR_FRECUENCIA',
      label: 'Variador de Frecuencia (VFD)',
      desc: 'VFD + Cable + Motor (M)',
      icon: (
        <svg width="20" height="22" viewBox="0 0 24 24" className="overflow-visible fill-none stroke-current text-fuchsia-400">
          <rect x="2" y="2" width="20" height="10" rx="2" strokeWidth="1.6" />
          <text x="12" y="9" textAnchor="middle" fontSize="5.5" fontWeight="bold" fill="currentColor" stroke="none">VFD</text>
          <line x1="12" y1="12" x2="12" y2="15" strokeWidth="1.5" />
          <circle cx="12" cy="19" r="4" strokeWidth="1.5" />
          <text x="12" y="21" textAnchor="middle" fontSize="5.5" fontWeight="bold" fill="currentColor" stroke="none">M</text>
        </svg>
      )
    },
    { 
      type: 'SUBESTACION', 
      label: 'Celda / Subestación', 
      desc: 'Módulo de maniobra', 
      icon: <Cpu className="w-4 h-4 text-purple-400" /> 
    },
    { 
      type: 'OTRO', 
      label: 'UPS / Equipo Especial', 
      desc: 'Otros componentes', 
      icon: <Info className="w-4 h-4 text-sky-400" /> 
    }
  ];

  // Agregar nuevo símbolo al lienzo
  const handleAddSymbol = async (type) => {
    const defaultPositions = [
      { x: 250, y: 150 },
      { x: 350, y: 150 },
      { x: 450, y: 150 },
      { x: 550, y: 150 },
      { x: 250, y: 300 },
      { x: 450, y: 300 }
    ];
    // Evitar solapamientos iniciales burdos
    const randomPos = defaultPositions[Math.floor(Math.random() * defaultPositions.length)];
    
    const count = elementos.filter(el => el.tipoElemento === type).length + 1;
    const defaultNames = {
      TABLERO: `Tablero Distribución ${count}`,
      TRANSFORMADOR: `Transformador Principal ${count}`,
      GENERADOR: `Generador Emergencia ${count}`,
      TRANSFER: `Transferencia (ATS/MTS) ${count}`,
      SUBESTACION: `Celda Subestación ${count}`,
      OTRO: `Equipo Especial ${count}`
    };

    const targetCompanyId = companyId || (elementos.length > 0 ? elementos[0].empresaId || elementos[0].companyId : null);

    const payload = {
      nombre: defaultNames[type] || `Equipo ${type} ${count}`,
      tipoElemento: type,
      ubicacion: 'Sala Eléctrica',
      alimentadoPor: '',
      observacionesGenerales: '',
      companyId: targetCompanyId,
      proyectoId: proyectoId,
      datosTecnicos: {
        positionX: randomPos.x,
        positionY: randomPos.y,
        kva: type === 'TRANSFORMADOR' || type === 'GENERADOR' ? '75' : '',
        fases: '3'
      }
    };

    const res = await addElementoUnifilar(proyectoId, payload);
    if (res && res.success) {
      showToast(`${type} agregado al diagrama correctamente.`, 'success');
      setSelectedNodeId(res.elemento?.id || null);
    } else {
      showToast(res?.error || 'Error al agregar elemento.', 'error');
    }
  };

  // Guardar propiedades editadas
  const handleSaveProperties = async (e) => {
    if (e) e.preventDefault();
    if (!selectedNode) return;

    const isTableroTipo = editTipo === 'TABLERO';
    const cleanAlimentaAText = !isTableroTipo && editAlimentaA ? editAlimentaA.trim().toUpperCase() : '';
    const updated = {
      nombre: editNombre.trim().toUpperCase(),
      tipoElemento: editTipo,
      ubicacion: editUbicacion.trim().toUpperCase(),
      alimentadoPor: editAlimentadoPor ? editAlimentadoPor.trim().toUpperCase() : '',
      alimentadoPorId: editAlimentadoPorId || null,
      ...(!isTableroTipo
        ? {
            alimentaA: cleanAlimentaAText,
            alimentaAIds: editAlimentaAIds
          }
        : {}),
      observacionesGenerales: editObservaciones.trim().toUpperCase(),
      datosTecnicos: {
        ...selectedNode.datosTecnicos,
        alimentadoPorId: editAlimentadoPorId || null,
        ...(!isTableroTipo
          ? {
              alimentaA: cleanAlimentaAText,
              alimentaAIds: editAlimentaAIds
            }
          : {}),
        kva: editKva.trim(),
        fases: editFases.trim(),
        positionX: selectedNode.datosTecnicos?.positionX || 300,
        positionY: selectedNode.datosTecnicos?.positionY || 200
      }
    };

    await updateElementoUnifilar(proyectoId || selectedNode.proyectoId, selectedNode.id, updated);
    showToast('Propiedades del elemento actualizadas.', 'success');
  };

  // Obtener elementos aguas abajo que quedarán huérfanos si se elimina el nodo
  const getDownstreamOrphans = (node) => {
    if (!node) return [];
    return elementos.filter(el => {
      if (el.id === node.id) return false;
      const matchName = el.alimentadoPor && el.alimentadoPor.toLowerCase().trim() === (node.nombre || '').toLowerCase().trim();
      const matchId = el.alimentadoPor && (el.alimentadoPor.includes(node.id) || el.alimentadoPor === node.id);
      const matchDirectId = el.alimentadoPorId === node.id || el.origenId === node.id;
      return matchName || matchId || matchDirectId;
    });
  };

  // Abrir modal de eliminación con contraseña de Admin
  const handleDeleteElement = () => {
    if (!selectedNode || user?.role !== 'ADMIN') return;
    setDeletePassword('');
    setShowDeletePassword(false);
    setDeleteError('');
    setShowDeleteModal(true);
  };

  const handleConfirmDeleteElement = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (!selectedNode || isDeleting || user?.role !== 'ADMIN') return;
    if (!deletePassword) {
      setDeleteError('Ingresa tu contraseña de administrador.');
      return;
    }
    setIsDeleting(true);
    setDeleteError('');
    try {
      const idToDelete = selectedNode.id;
      const res = await deleteElementoUnifilar(proyectoId || selectedNode.proyectoId, idToDelete, deletePassword);
      if (!res?.ok) {
        setDeleteError(res?.error || 'Contraseña de administrador incorrecta');
        setIsDeleting(false);
        return;
      }

      // Desconectar huérfanos en memoria tras eliminación exitosa
      for (const el of elementos) {
        if (
          el.alimentadoPor === selectedNode.nombre || 
          el.alimentadoPor === selectedNode.id ||
          el.alimentadoPor?.includes(selectedNode.id) ||
          el.alimentadoPorId === selectedNode.id
        ) {
          await updateElementoUnifilar(proyectoId || el.proyectoId, el.id, { 
            alimentadoPor: '',
            alimentadoPorId: null
          });
        }
      }

      const deletedName = selectedNode.nombre;
      setSelectedNodeId(null);
      setShowDeleteModal(false);
      setDeletePassword('');
      showToast(`Equipo "${deletedName}" eliminado del diagrama.`, 'info');
    } catch (err) {
      setDeleteError(err?.message || 'Error inesperado al eliminar el equipo.');
    } finally {
      setIsDeleting(false);
    }
  };

  // Atajo de teclado: Tecla Delete / Backspace para borrar nodo seleccionado (Solo ADMIN)
  useEffect(() => {
    if (!isOpen || !selectedNode || user?.role !== 'ADMIN' || showDeleteModal) return;

    const handleKeyDown = (e) => {
      const activeTag = document.activeElement?.tagName?.toLowerCase();
      if (activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select') return;

      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        handleDeleteElement();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, selectedNode, elementos, user?.role, showDeleteModal]);

  // Desconectar elemento seleccionado
  const handleDisconnectElement = async () => {
    if (!selectedNode) return;
    setEditAlimentadoPor('');
    setEditAlimentadoPorId(null);
    await updateElementoUnifilar(proyectoId || selectedNode.proyectoId, selectedNode.id, {
      alimentadoPor: '',
      alimentadoPorId: null
    });
    showToast('Conexión de alimentación removida.', 'info');
  };

  // Manejar click en nodo del lienzo
  const handleNodeClick = (node) => {
    if (isConnectionMode) {
      // Flujo de Conexión
      if (!connectionSource) {
        // Seleccionar origen
        setConnectionSource(node);
        showToast(`Origen seleccionado: ${node.nombre}. Haz clic en el equipo destino para conectarlo.`, 'info');
      } else {
        // Seleccionar destino
        if (connectionSource.id === node.id) {
          showToast('No puedes conectar un equipo consigo mismo.', 'error');
          return;
        }
        
        // El destino es alimentado por el origen
        updateElementoUnifilar(proyectoId || node.proyectoId, node.id, { 
          alimentadoPor: connectionSource.nombre,
          alimentadoPorId: connectionSource.id
        });

        showToast(`Conexión establecida: ${connectionSource.nombre} ➔ ${node.nombre}`, 'success');
        
        // Resetear modo conexión
        setIsConnectionMode(false);
        setConnectionSource(null);
      }
    } else {
      setSelectedNodeId(node?.id || null);
      if (isNarrowScreen) {
        setShowRightPanel(true);
      }
    }
  };

  // Lista de posibles alimentadores (excluye al nodo mismo para evitar bucles)
  const potentialFeeders = elementos.filter(el => selectedNode && el.id !== selectedNode.id);

  // Imprimir / Exportar Diagrama Unifilar vectorial horizontal
  const handlePrintDiagrama = () => {
    printUnifilarA4Landscape({ companyName, projectName, paperSize, includeBranchZoom });
  };

  if (!isOpen) return null;

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-3 print:hidden">
        {/* Backdrop */}
        <div className="absolute inset-0 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200" />

        {/* Ventana Principal */}
        <div className={`relative w-full ${isFocusMode ? 'max-w-[98vw]' : 'max-w-[96vw] xl:max-w-7xl'} h-[96vh] bg-slate-900/90 border border-slate-800 rounded-2xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col animate-in zoom-in-95 duration-200`}>
          
          {/* Cabecera */}
          <div className="flex flex-wrap justify-between items-center gap-2 p-3 sm:p-4 border-b border-slate-800 bg-slate-950/45 shrink-0 select-none">
            <div className="flex items-center gap-3 min-w-0">
              <div className="p-2 bg-amber-955 rounded-xl border border-amber-800/40 animate-pulse shrink-0">
                <Zap className="w-5 h-5 text-amber-500 animate-bounce" style={{ animationDuration: '3s' }} />
              </div>
              <div className="min-w-0">
                <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-slate-100 font-mono flex items-center gap-2 truncate">
                  Editor de Diagrama Unifilar CAD <span className="hidden sm:inline text-[10px] text-amber-500 bg-amber-950/60 border border-amber-900 px-2 py-0.5 rounded-full font-sans lowercase">interactivo</span>
                </h3>
                <p className="text-[10px] text-slate-455 font-sans truncate">
                  {companyName} — {projectName} • Arrastra equipos, haz clic para editar o usa el trazador de conexiones.
                </p>
              </div>
            </div>
            
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 no-print">
              {/* Controles independientes de paneles y Modo Enfoque */}
              <button
                type="button"
                onClick={() => setShowLeftPanel((v) => !v)}
                className={`px-2.5 py-1.5 border text-xs font-bold rounded-xl transition-all flex items-center gap-1.5 cursor-pointer min-h-[34px] ${
                  showLeftPanel
                    ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                    : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700 hover:text-white'
                }`}
                title={showLeftPanel ? 'Ocultar Panel de Símbolos' : 'Mostrar Panel de Símbolos'}
              >
                <PanelLeft className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Símbolos</span>
              </button>

              <button
                type="button"
                onClick={() => setShowRightPanel((v) => !v)}
                className={`px-2.5 py-1.5 border text-xs font-bold rounded-xl transition-all flex items-center gap-1.5 cursor-pointer min-h-[34px] ${
                  showRightPanel
                    ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                    : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700 hover:text-white'
                }`}
                title={showRightPanel ? 'Ocultar Panel de Información' : 'Mostrar Panel de Información'}
              >
                <PanelRight className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Información</span>
              </button>

              <button
                type="button"
                onClick={handleToggleFocusMode}
                className={`px-2.5 py-1.5 border text-xs font-black rounded-xl transition-all flex items-center gap-1.5 cursor-pointer min-h-[34px] shadow-sm ${
                  isFocusMode
                    ? 'bg-amber-500 border-amber-400 text-slate-950 hover:bg-amber-400'
                    : 'bg-slate-950 border-slate-700 text-amber-300 hover:border-amber-500/50 hover:bg-slate-900'
                }`}
                title={isFocusMode ? 'Restaurar paneles laterales' : 'Ocultar ambos paneles y expandir el plano al 100%'}
              >
                {isFocusMode ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                <span>{isFocusMode ? 'Restaurar Paneles' : 'Expandir Plano'}</span>
              </button>

              {/* Botón de Modo Conexión */}
              <button
                onClick={() => {
                  setIsConnectionMode(!isConnectionMode);
                  setConnectionSource(null);
                  if(!isConnectionMode) {
                    showToast('Modo de conexión activado. Haz clic en el equipo alimentador (origen).', 'info');
                  }
                }}
                className={`px-3 py-1.5 border text-xs font-black rounded-xl transition-all flex items-center gap-1.5 cursor-pointer shadow-md min-h-[34px] ${
                  isConnectionMode 
                    ? 'bg-amber-500 border-amber-400 text-slate-950 hover:bg-amber-400 animate-pulse' 
                    : 'bg-slate-950 border-slate-800 text-slate-350 hover:text-white hover:border-slate-700'
                }`}
              >
                <Link2 className="w-4 h-4" /> 
                <span className="hidden sm:inline">{isConnectionMode ? 'Conectando...' : 'Trazar Conexión'}</span>
              </button>

              <div className="flex items-center gap-1 bg-slate-950 border border-slate-800 rounded-xl p-0.5">
                <button
                  type="button"
                  onClick={() => setPaperSize('LETTER_LANDSCAPE')}
                  className={`px-2 py-1 rounded-lg text-[10px] font-bold transition-all cursor-pointer ${
                    paperSize === 'LETTER_LANDSCAPE' ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'
                  }`}
                  title="Carta Horizontal (11×8.5 in)"
                >
                  Carta 11×8.5&quot;
                </button>
                <button
                  type="button"
                  onClick={() => setPaperSize('TABLOID_LANDSCAPE')}
                  className={`px-2 py-1 rounded-lg text-[10px] font-bold transition-all cursor-pointer ${
                    paperSize === 'TABLOID_LANDSCAPE' ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'
                  }`}
                  title="Plano Grande Tabloide (17×11 in / A3)"
                >
                  Tabloide 17×11&quot;
                </button>
              </div>

              <label className="hidden xl:flex items-center gap-1.5 text-[10px] font-bold text-slate-300 bg-slate-950 border border-slate-800 px-2.5 py-1.5 rounded-xl cursor-pointer select-none min-h-[34px]" title="Genera hojas adicionales con zoom máximo para cada rama independiente">
                <input
                  type="checkbox"
                  checked={includeBranchZoom}
                  onChange={(e) => setIncludeBranchZoom(e.target.checked)}
                  className="accent-amber-500 cursor-pointer"
                />
                <span>Hojas por rama</span>
              </label>

              <button
                type="button"
                onClick={handlePrintDiagrama}
                className="px-3 py-1.5 bg-slate-950 border border-slate-800 text-slate-355 hover:text-white rounded-xl text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer shadow-md hover:border-slate-700 min-h-[34px]"
              >
                Imprimir / PDF
              </button>
              
              <button 
                onClick={onClose}
                className="p-1.5 hover:bg-slate-855 border border-slate-800 hover:border-slate-700 rounded-xl text-slate-400 hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Banner informativo de Modo Conexión */}
          {isConnectionMode && (
            <div className="bg-amber-500 text-slate-950 font-bold px-5 py-2.5 text-xs text-center flex items-center justify-center gap-2.5 shrink-0 font-mono animate-slideDown select-none">
              <Zap className="w-4 h-4 fill-current animate-bounce" />
              <span>
                {connectionSource 
                  ? `[1/2] Origen seleccionado: ${connectionSource.nombre}. Ahora haz clic en el equipo de DESTINO para conectarlo.` 
                  : 'MODO CONEXIÓN ACTIVO: Haz clic en el equipo de ORIGEN (alimentador principal / tablero de distribución).'}
              </span>
              <button 
                onClick={() => {
                  setIsConnectionMode(false);
                  setConnectionSource(null);
                }}
                className="ml-4 px-2 py-0.5 border border-slate-950/40 rounded text-[9px] hover:bg-slate-950 hover:text-amber-500 font-bold transition-all uppercase"
              >
                Cancelar
              </button>
            </div>
          )}

          {/* Contenido Principal */}
          <div className="flex-1 flex overflow-hidden min-h-0 relative">
            
            {/* Backdrop para paneles superpuestos en pantallas < 1024px */}
            {isNarrowScreen && (showLeftPanel || showRightPanel) && (
              <div
                onClick={() => {
                  setShowLeftPanel(false);
                  setShowRightPanel(false);
                }}
                className="absolute inset-0 bg-slate-950/60 backdrop-blur-[1px] z-20 lg:hidden"
              />
            )}

            {/* 1. PALETA DE SÍMBOLOS (Izquierda - Ocultable / Overlay en Tablet) */}
            {showLeftPanel && (
              <div className={`${
                isNarrowScreen
                  ? 'absolute inset-y-0 left-0 z-30 w-64 bg-slate-950 shadow-2xl'
                  : 'w-56 bg-slate-955/60 shrink-0'
              } p-4 border-r border-slate-800/80 flex flex-col space-y-4 select-none no-print`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="text-[10px] font-bold text-slate-400 uppercase tracking-widest font-mono mb-1">Equipos & Símbolos</h4>
                    <p className="text-[9.5px] text-slate-450 leading-relaxed">
                      Haz clic en cualquier símbolo para insertarlo en el plano interactivo.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowLeftPanel(false)}
                    className="p-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer shrink-0"
                    title="Ocultar panel de símbolos"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                
                <div className="space-y-2 flex-1 overflow-y-auto pr-1">
                  {catalogOfSymbols.map(sym => (
                    <button
                      key={sym.type}
                      onClick={() => {
                        handleAddSymbol(sym.type);
                        if (isNarrowScreen) setShowLeftPanel(false);
                      }}
                      className="w-full p-2.5 bg-slate-900/60 hover:bg-slate-800/80 active:scale-98 border border-slate-800 hover:border-slate-700 rounded-xl flex items-center gap-3 transition-all text-left text-xs group cursor-pointer"
                    >
                      <div className="w-9 h-9 shrink-0 flex items-center justify-center bg-slate-950 rounded-xl text-slate-455 group-hover:text-amber-500 group-hover:bg-slate-900 border border-slate-800 transition-all shadow-inner">
                        {sym.icon}
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-slate-200 group-hover:text-white transition-colors truncate">{sym.label}</div>
                        <div className="text-[9px] text-slate-500 truncate">{sym.desc}</div>
                      </div>
                    </button>
                  ))}
                </div>

                <div className="pt-3 border-t border-slate-800/60 text-[9px] text-slate-500 leading-normal font-sans">
                  💡 <strong>Consejo:</strong> Arrastra libremente los símbolos una vez colocados en el lienzo para organizar el diagrama.
                </div>
              </div>
            )}

            {/* 2. LIENZO (Centro - 100% cuando ambos paneles están ocultos) */}
            <div className="flex-1 min-w-0 overflow-hidden relative flex flex-col bg-slate-950">
              {/* Pestañas flotantes discretas cuando los paneles laterales están ocultos */}
              {!showLeftPanel && (
                <button
                  type="button"
                  onClick={() => setShowLeftPanel(true)}
                  className="absolute top-3 left-3 z-20 px-2.5 py-1.5 bg-slate-900/90 hover:bg-slate-800 border border-slate-700/80 hover:border-amber-500/50 text-slate-200 hover:text-amber-300 rounded-xl text-[11px] font-bold flex items-center gap-1.5 shadow-lg backdrop-blur-sm transition-all cursor-pointer no-print min-h-[34px]"
                  title="Mostrar Panel de Símbolos"
                >
                  <PanelLeft className="w-3.5 h-3.5 text-amber-400" />
                  <span>Símbolos</span>
                </button>
              )}

              {!showRightPanel && (
                <button
                  type="button"
                  onClick={() => setShowRightPanel(true)}
                  className="absolute top-3 right-3 z-20 px-2.5 py-1.5 bg-slate-900/90 hover:bg-slate-800 border border-slate-700/80 hover:border-amber-500/50 text-slate-200 hover:text-amber-300 rounded-xl text-[11px] font-bold flex items-center gap-1.5 shadow-lg backdrop-blur-sm transition-all cursor-pointer no-print min-h-[34px]"
                  title="Mostrar Panel de Información del Elemento"
                >
                  <PanelRight className="w-3.5 h-3.5 text-amber-400" />
                  <span>{selectedNode ? `Info: ${selectedNode.nombre?.slice(0, 14)}` : 'Información'}</span>
                </button>
              )}

              <div className="flex-1 overflow-hidden">
                <DiagramaUnifilarBlueprint
                  elementos={elementos}
                  companyName={companyName}
                  projectName={projectName}
                  proyectoId={proyectoId || elementos?.[0]?.proyectoId || null}
                  interactive={true}
                  selectedNodeId={selectedNode?.id}
                  onNodeSelect={handleNodeClick}
                  expandedNodeIds={expandedNodeIds}
                />
              </div>
            </div>

            {/* 3. PANEL DE PROPIEDADES (Derecha - Ocultable / Overlay en Tablet) */}
            {showRightPanel && (
            <div className={`${
              isNarrowScreen
                ? 'absolute inset-y-0 right-0 z-30 w-80 max-w-[90vw] bg-slate-950 shadow-2xl'
                : 'w-80 bg-slate-955/60 shrink-0'
            } p-5 overflow-y-auto flex flex-col justify-between border-l border-slate-800/80 no-print select-none`}>
              <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-800/80 lg:hidden">
                <span className="text-[10px] font-mono font-bold text-amber-400 uppercase tracking-wider">Información del Equipo</span>
                <button
                  type="button"
                  onClick={() => setShowRightPanel(false)}
                  className="p-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
                  title="Cerrar panel de información"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {selectedNode ? (
                <div className="space-y-5 flex-1 flex flex-col justify-between">
                  <div className="space-y-5">
                    {/* Ficha técnica cabecera */}
                    <div className="space-y-1.5 pb-4 border-b border-slate-850">
                      <div className="flex justify-between items-start">
                        <span className="text-[9px] font-mono font-bold text-slate-550 uppercase tracking-widest">FICHA TÉCNICA</span>
                        <span className="text-[9.5px] font-mono font-bold px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-amber-500 uppercase">
                          {selectedNode.tipoElemento}
                        </span>
                      </div>
                      <h4 className="text-sm font-black text-slate-100 tracking-wide font-mono uppercase truncate">{selectedNode.nombre}</h4>
                      <span className="text-[9.5px] font-mono font-bold text-slate-500">ID: {getElementCode(selectedNode, selectedNode.tipoElemento)}</span>
                    </div>

                    {/* Formulario de Edición */}
                    <form onSubmit={handleSaveProperties} className="space-y-4 text-xs font-mono">
                      <div>
                        <label className="block text-slate-450 font-bold mb-1 uppercase text-[9px] tracking-wider">Nombre del Equipo</label>
                        <input
                          type="text"
                          value={editNombre}
                          onChange={(e) => setEditNombre(e.target.value)}
                          placeholder="Ej. Tablero General A"
                          className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-slate-100 focus:outline-none focus:border-amber-500 font-sans"
                        />
                      </div>

                      <div>
                        <label className="block text-slate-450 font-bold mb-1 uppercase text-[9px] tracking-wider">Tipo de Equipo</label>
                        <CustomCombobox
                          value={editTipo}
                          onChange={(val) => setEditTipo(val)}
                          allowCustom={false}
                          options={[
                            { value: 'TABLERO', label: 'Tablero Eléctrico' },
                            { value: 'TRANSFORMADOR', label: 'Transformador' },
                            { value: 'GENERADOR', label: 'Generador / Planta' },
                            { value: 'TRANSFER', label: 'Transferencia (ATS/MTS)' },
                            { value: 'SUBESTACION', label: 'Celda Subestación' },
                            { value: 'OTRO', label: 'Otro Elemento' }
                          ]}
                          inputClassName="font-sans"
                        />
                      </div>

                      <div>
                        <label className="block text-slate-450 font-bold mb-1 uppercase text-[9px] tracking-wider">Ubicación Física</label>
                        <input
                          type="text"
                          value={editUbicacion}
                          onChange={(e) => setEditUbicacion(e.target.value)}
                          placeholder="Ej. Cuarto de Bombas"
                          className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-slate-100 focus:outline-none focus:border-amber-500 font-sans"
                        />
                      </div>

                      {/* Dropdown de Alimentación Jerárquico (Padre) */}
                      <div>
                        <SelectorAlimentadorJerarquico
                          proyectoId={proyectoId || selectedNode?.proyectoId}
                          tableroActualId={selectedNode?.id}
                          elementosList={elementos}
                          value={editAlimentadoPor}
                          multiple={false}
                          tipoElementoActual={editTipo}
                          direccionRelacion="ALIMENTADO_POR"
                          onChange={(val, primaryObj, ids) => {
                            setEditAlimentadoPor(val ? val.toUpperCase() : '');
                            setEditAlimentadoPorId(primaryObj?.id || ids?.[0] || null);
                          }}
                          label="Alimentado por (Origen de Flujo)"
                          placeholder="Ninguno (Origen del Sistema)..."
                        />
                      </div>

                      {/* Dropdown de Cargas Aguas Abajo (Alimenta A) */}
                      {editTipo !== 'TABLERO' && (
                        <div>
                          <SelectorAlimentadorJerarquico
                            proyectoId={proyectoId || selectedNode?.proyectoId}
                            tableroActualId={selectedNode?.id}
                            elementosList={elementos}
                            value={editAlimentaA}
                            multiple={true}
                            onChange={(formatted, primaryObj, ids) => {
                              setEditAlimentaA(formatted ? formatted.toUpperCase() : '');
                              setEditAlimentaAIds(Array.isArray(ids) ? ids : []);
                            }}
                            label="Alimenta A (Cargas Aguas Abajo / Salidas)"
                            placeholder="Ninguno (Elemento terminal)..."
                          />
                        </div>
                      )}

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-slate-450 font-bold mb-1 uppercase text-[9px] tracking-wider">Capacidad / KVA</label>
                          <input
                            type="text"
                            value={editKva}
                            onChange={(e) => setEditKva(e.target.value)}
                            placeholder="Ej. 150 kVA"
                            className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-slate-100 focus:outline-none focus:border-amber-500 font-sans"
                          />
                        </div>
                        <div>
                          <label className="block text-slate-450 font-bold mb-1 uppercase text-[9px] tracking-wider">Fases / Polos</label>
                          <input
                            type="text"
                            value={editFases}
                            onChange={(e) => setEditFases(e.target.value)}
                            placeholder="Ej. 3F / 42P"
                            className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-slate-100 focus:outline-none focus:border-amber-500 font-sans"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-slate-450 font-bold mb-1 uppercase text-[9px] tracking-wider font-mono">Observaciones</label>
                        <textarea
                          value={editObservaciones}
                          onChange={(e) => setEditObservaciones(e.target.value)}
                          placeholder="Notas del equipo..."
                          rows="3"
                          className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-slate-100 focus:outline-none focus:border-amber-500 font-sans resize-none text-[11px]"
                        />
                      </div>

                      <button
                        type="submit"
                        className="w-full py-2 bg-amber-500 text-slate-950 font-black hover:bg-amber-400 active:scale-98 transition-all rounded-xl cursor-pointer text-center font-sans shadow-md flex items-center justify-center gap-1.5"
                      >
                        <Check className="w-4 h-4" /> Guardar Cambios
                      </button>
                    </form>
                  </div>

                  {/* Acciones Rápidas del Nodo (Navegar y Eliminar) */}
                  <div className="space-y-2.5 pt-4 border-t border-slate-855 mt-6 shrink-0">
                    {selectedNode.tipoElemento === 'TABLERO' && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedNodeIds((prev) =>
                              prev.includes(selectedNode.id)
                                ? prev.filter((id) => id !== selectedNode.id)
                                : [...prev, selectedNode.id]
                            )
                          }
                          className={`w-full px-4 py-2 rounded-xl flex items-center justify-center gap-2 text-xs font-bold transition-all cursor-pointer border ${
                            expandedNodeIds.includes(selectedNode.id)
                              ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                              : 'bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800'
                          }`}
                        >
                          {expandedNodeIds.includes(selectedNode.id) ? 'Contraer circuitos en plano' : 'Expandir circuitos en plano'}
                        </button>
                        <button
                          onClick={() => {
                            onClose();
                            navigate(`/empresa/${selectedNode.empresaId || companyId}/tablero/${selectedNode.id}`);
                          }}
                          className="w-full bg-slate-100 text-slate-950 font-black hover:bg-white active:scale-98 transition-all px-4 py-2.5 rounded-xl flex items-center justify-center gap-2 text-xs cursor-pointer shadow-md"
                        >
                          Abrir Ficha de Polos <ExternalLink className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                    
                    {user?.role === 'ADMIN' && (
                      <button
                        onClick={handleDeleteElement}
                        className="w-full bg-red-950/20 hover:bg-red-900/30 border border-red-900/40 text-red-400 font-bold transition-all px-4 py-2.5 rounded-xl flex items-center justify-center gap-2 text-xs cursor-pointer shadow-sm"
                        title="Eliminar equipo (Atajo: Tecla Supr / Delete)"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Eliminar Equipo (Supr)
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="text-center py-20 space-y-3 flex-1 flex flex-col justify-center items-center">
                  <Info className="w-8 h-8 text-slate-700" />
                  <p className="text-[10px] text-slate-500 max-w-[200px] font-sans leading-relaxed">
                    Haz clic sobre cualquier equipo en el diagrama unifilar para ver o editar sus especificaciones técnicas, cambiar sus conexiones o eliminarlo.
                  </p>
                </div>
              )}
            </div>
            )}

          </div>

        </div>
      </div>

      {showDeleteModal && selectedNode && user?.role === 'ADMIN' && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 print:hidden">
          <div onClick={() => !isDeleting && setShowDeleteModal(false)} className="absolute inset-0 bg-slate-900/70 backdrop-blur-sm" />
          <form
            onSubmit={handleConfirmDeleteElement}
            className="relative w-full max-w-md bg-slate-950 border border-red-900/60 rounded-2xl shadow-2xl p-6 space-y-4"
          >
            <div className="flex items-center gap-2 text-red-400">
              <AlertCircle className="w-5 h-5 shrink-0" />
              <h3 className="text-sm font-bold uppercase tracking-wider">Eliminación de Equipo</h3>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Esta acción eliminará de forma irreversible el equipo <strong>{selectedNode.nombre}</strong> y sus circuitos asociados. Ingresa tu contraseña de administrador para confirmar:
            </p>
            <div className="relative">
              <input
                type={showDeletePassword ? 'text' : 'password'}
                autoFocus
                value={deletePassword}
                onChange={(e) => { setDeletePassword(e.target.value); setDeleteError(''); }}
                placeholder="Contraseña de administrador"
                disabled={isDeleting}
                className="w-full pl-3 pr-10 py-2 bg-slate-900 border border-slate-700 focus:border-red-500 rounded-lg text-xs text-slate-100 focus:outline-none h-9"
              />
              <button
                type="button"
                onClick={() => setShowDeletePassword((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-red-400 p-1 cursor-pointer"
                title={showDeletePassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                tabIndex={-1}
              >
                {showDeletePassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
            {deleteError && (
              <p className="text-[11px] text-rose-400 font-medium">{deleteError}</p>
            )}
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowDeleteModal(false)}
                disabled={isDeleting}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-xs font-bold rounded-lg text-slate-300 cursor-pointer h-9 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isDeleting}
                className="px-4 py-2 bg-red-600 hover:bg-red-500 text-white font-bold rounded-lg text-xs h-9 flex items-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {isDeleting ? (<><Loader2 className="w-3.5 h-3.5 animate-spin" /><span>Eliminando...</span></>) : 'Eliminar Equipo'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Versión invisible para imprimir que se activa con el print CSS */}
      <div className="hidden print:block fixed inset-0 bg-white z-50 w-screen h-screen p-0 m-0">
        <DiagramaUnifilarBlueprint
          elementos={elementos}
          companyName={companyName}
          projectName={projectName}
          interactive={false}
        />
      </div>
    </>
  );
}
