import { getElementCode, cleanElementName, resolveElementParentDisplay, resolveElementUbicacionDisplay } from '../store/useStore';
import { calcularPotenciaEstimadaTablero } from './potenciaTablero';
import { calcularCensoCarga } from './calculoCensoCarga';
import { getCleanImageUrl } from './imageUtils';
import { API_BASE_URL } from './api';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function parseDt(dt) {
  if (!dt) return {};
  if (typeof dt === 'string') {
    try {
      const p = JSON.parse(dt);
      return p && typeof p === 'object' ? p : {};
    } catch {
      return {};
    }
  }
  return typeof dt === 'object' ? dt : {};
}

/**
 * Serializa y rasteriza un <svg> a PNG en alta resolución (scale = 2, fondo #ffffff).
 */
export async function svgToPngBase64(svgEl, scale = 2) {
  if (!svgEl) return null;
  try {
    const cloned = svgEl.cloneNode(true);
    cloned.querySelectorAll('rect').forEach((r) => {
      if (String(r.getAttribute('fill') || '').includes('cad-grid')) r.remove();
    });
    cloned.querySelectorAll('[data-crop-overlay="true"], .animate-pulse').forEach((el) => el.remove());

    const vbRaw =
      svgEl.getAttribute('data-crop-viewbox') ||
      svgEl.getAttribute('data-content-viewbox') ||
      svgEl.getAttribute('viewBox') ||
      '0 0 1200 700';

    const vbParts = String(vbRaw).trim().split(/\s+/).map(Number);
    const vbW = vbParts.length === 4 && vbParts[2] > 10 ? vbParts[2] : 1200;
    const vbH = vbParts.length === 4 && vbParts[3] > 10 ? vbParts[3] : 700;

    cloned.setAttribute('viewBox', vbParts.length === 4 ? vbParts.join(' ') : `0 0 ${vbW} ${vbH}`);
    cloned.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    cloned.setAttribute('width', String(vbW));
    cloned.setAttribute('height', String(vbH));
    cloned.setAttribute('preserveAspectRatio', 'xMidYMid meet');

    // Alto contraste sobre fondo blanco
    cloned.querySelectorAll('text').forEach((t) => {
      const f = String(t.getAttribute('fill') || '').toLowerCase();
      if (!f || f === '#cbd5e1' || f === '#e2e8f0' || f === '#f8fafc' || f === '#64748b' || f === '#94a3b8' || f === 'white' || f === '#ffffff') {
        t.setAttribute('fill', '#0f172a');
      }
    });

    const serializer = new XMLSerializer();
    const svgStr = serializer.serializeToString(cloned);
    const svgBlob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);

    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = url;
    });

    const targetW = Math.min(2000, Math.max(600, Math.round(vbW * scale)));
    const targetH = Math.max(300, Math.round(targetW * (vbH / Math.max(1, vbW))));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    URL.revokeObjectURL(url);
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

/**
 * Convierte una URL de foto (R2 / local / data URI) a Base64 JPEG embebible en Word.
 */
export async function imageUrlToBase64(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  if (rawUrl.startsWith('data:image/')) return rawUrl;

  try {
    const cleanUrl = getCleanImageUrl(rawUrl, API_BASE_URL);
    if (!cleanUrl) return null;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    const res = await fetch(cleanUrl, { mode: 'cors', signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;

    const blob = await res.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

function buildStyledTable(headers = [], rows = []) {
  if (!rows || rows.length === 0) return '';
  const ths = headers
    .map(
      (h) =>
        `<th style="background:#0f172a;color:#ffffff;font-weight:bold;padding:6px 8px;border:1px solid #cbd5e1;text-align:left;font-size:9pt;">${esc(h)}</th>`
    )
    .join('');

  const trs = rows
    .map((row, idx) => {
      const bg = idx % 2 === 1 ? '#f8fafc' : '#ffffff';
      const tds = row
        .map(
          (cell) =>
            `<td style="padding:5px 8px;border:1px solid #cbd5e1;background:${bg};color:#0f172a;font-size:8.5pt;vertical-align:top;">${esc(cell ?? '—')}</td>`
        )
        .join('');
      return `<tr>${tds}</tr>`;
    })
    .join('');

  return `
    <table style="width:100%;border-collapse:collapse;margin:8px 0 14px 0;font-family:Calibri,Arial,sans-serif;">
      <thead><tr>${ths}</tr></thead>
      <tbody>${trs}</tbody>
    </table>
  `;
}

/**
 * Genera y descarga el Informe Técnico Compilado en formato Microsoft Word (.doc) en Carta (8.5in x 11in).
 */
export async function exportInformeToWord({
  company,
  proyecto,
  coverTitle,
  coverSubtitle,
  introText,
  direccionUbicacion,
  responsableNombre,
  responsableTelefono,
  responsableEmail,
  fechaEmision,
  currentYear,
  vPuntosMedicion = [],
  vTransformadores = [],
  vGeneradores = [],
  vTransferencias = [],
  vTableros = [],
  vBancosCondensadores = [],
  vCcmList = [],
  vSubestaciones = [],
  vOtros = [],
  diagramElementos = [],
  todosElementosJerarquia = [],
  auditFindings = [],
  sptConsolidatedRows = [],
  activeRecommendations = [],
  conclusionSummaryItems = []
}) {
  // 1. Capturar Diagrama Unifilar SVG a PNG de alta resolución
  const liveSvg = document.querySelector('svg[data-unifilar-svg="true"]');
  const diagramPng = await svgToPngBase64(liveSvg, 2);

  // 2. Convertir fotos de equipos visibles a Base64 (en paralelo, tolerante a fallos)
  const allVisibleItems = [
    ...vPuntosMedicion,
    ...vTransformadores,
    ...vGeneradores,
    ...vTransferencias,
    ...vTableros,
    ...vBancosCondensadores,
    ...vCcmList,
    ...vSubestaciones,
    ...vOtros
  ];

  const photoMap = new Map();
  await Promise.all(
    allVisibleItems.map(async (item) => {
      const dt = parseDt(item?.datosTecnicos);
      const rawFoto = item?.foto || item?.fotoUrl || dt?.foto || dt?.__foto || null;
      if (rawFoto) {
        const b64 = await imageUrlToBase64(rawFoto);
        if (b64) photoMap.set(String(item.id), b64);
      }
    })
  );

  // 3. Construir secciones en HTML compatible con Microsoft Word
  const censosActivos = Array.isArray(proyecto?.censosCarga)
    ? proyecto.censosCarga.filter((c) => !c?.deletedAt)
    : [];

  const kpiHtml = `
    <table style="width:100%;border-collapse:collapse;margin:10px 0 16px 0;">
      <tr>
        <td style="width:25%;border:1px solid #cbd5e1;background:#f8fafc;padding:8px;text-align:center;">
          <div style="font-size:8pt;color:#64748b;font-weight:bold;text-transform:uppercase;">Tableros Eléctricos</div>
          <div style="font-size:15pt;font-weight:bold;color:#0f172a;">${vTableros.length}</div>
        </td>
        <td style="width:25%;border:1px solid #cbd5e1;background:#f8fafc;padding:8px;text-align:center;">
          <div style="font-size:8pt;color:#64748b;font-weight:bold;text-transform:uppercase;">Transformadores / Gen.</div>
          <div style="font-size:15pt;font-weight:bold;color:#0f172a;">${vTransformadores.length + vGeneradores.length}</div>
        </td>
        <td style="width:25%;border:1px solid #cbd5e1;background:#f8fafc;padding:8px;text-align:center;">
          <div style="font-size:8pt;color:#64748b;font-weight:bold;text-transform:uppercase;">ATS / CCM / Bancos</div>
          <div style="font-size:15pt;font-weight:bold;color:#0f172a;">${vTransferencias.length + vCcmList.length + vBancosCondensadores.length}</div>
        </td>
        <td style="width:25%;border:1px solid #cbd5e1;background:#fef3c7;padding:8px;text-align:center;">
          <div style="font-size:8pt;color:#92400e;font-weight:bold;text-transform:uppercase;">Inspecciones / Otros</div>
          <div style="font-size:15pt;font-weight:bold;color:#92400e;">${vSubestaciones.length + vPuntosMedicion.length + vOtros.length}</div>
        </td>
      </tr>
    </table>
  `;

  const secTitle = (text) =>
    `<h2 style="font-size:12pt;font-weight:bold;color:#0f172a;border-bottom:2px solid #d97706;padding-bottom:4px;margin:16px 0 8px 0;text-transform:uppercase;">${esc(text)}</h2>`;
  const subTitle = (text) =>
    `<h3 style="font-size:10pt;font-weight:bold;color:#1e293b;margin:10px 0 4px 0;">${esc(text)}</h3>`;

  // Inventarios Sección 2
  const invTables = [];
  if (vPuntosMedicion.length > 0) {
    invTables.push(subTitle(`Puntos de Suministro / Medición (${vPuntosMedicion.length})`));
    invTables.push(
      buildStyledTable(
        ['ID', 'Nombre', 'Tensión', 'Carga Contratada', 'Ubicación'],
        vPuntosMedicion.map((p) => {
          const dt = parseDt(p.datosTecnicos);
          return [
            getElementCode(p, 'PUNTO_SUMINISTRO'),
            cleanElementName(p.nombre, p.id, p.codigo),
            dt.nivelTension || p.nivelTensionContrato || '—',
            dt.cargaContratadaKva || dt.capacidadContratadaKva || p.potenciaContratada || '—',
            resolveElementUbicacionDisplay(p) || '—'
          ];
        })
      )
    );
  }
  if (vTransformadores.length > 0) {
    invTables.push(subTitle(`Transformadores (${vTransformadores.length})`));
    invTables.push(
      buildStyledTable(
        ['ID', 'Nombre', 'Potencia', 'Tensión 1ria / 2ria', 'Ubicación'],
        vTransformadores.map((t) => {
          const dt = parseDt(t.datosTecnicos);
          return [
            getElementCode(t, 'TRANSFORMADOR'),
            cleanElementName(t.nombre, t.id, t.codigo),
            dt.potenciaKva || dt.kva || '—',
            `${dt.tensionPrimaria || dt.voltajePrimario || '—'} / ${dt.tensionSecundaria || dt.voltajeSecundario || '—'}`,
            resolveElementUbicacionDisplay(t) || '—'
          ];
        })
      )
    );
  }
  if (vGeneradores.length > 0) {
    invTables.push(subTitle(`Generadores / Plantas (${vGeneradores.length})`));
    invTables.push(
      buildStyledTable(
        ['ID', 'Nombre', 'Potencia', 'Voltaje / Frecuencia', 'Ubicación'],
        vGeneradores.map((g) => {
          const dt = parseDt(g.datosTecnicos);
          return [
            getElementCode(g, 'GENERADOR'),
            cleanElementName(g.nombre, g.id, g.codigo),
            dt.kva || dt.potenciaKva || '—',
            `${dt.voltajeGeneracion || dt.voltaje || '—'} • ${dt.frecuencia || dt.hz || '60 Hz'}`,
            resolveElementUbicacionDisplay(g) || '—'
          ];
        })
      )
    );
  }
  if (vTransferencias.length > 0) {
    invTables.push(subTitle(`Transferencias ATS / MTS (${vTransferencias.length})`));
    invTables.push(
      buildStyledTable(
        ['ID', 'Nombre', 'Capacidad / Polos', 'Tensión Nominal', 'Ubicación'],
        vTransferencias.map((tr) => {
          const dt = parseDt(tr.datosTecnicos);
          return [
            getElementCode(tr, 'TRANSFER'),
            cleanElementName(tr.nombre, tr.id, tr.codigo),
            `${dt.amperaje || '—'} A • ${dt.polos || '—'}`,
            dt.tensionNominal || '—',
            resolveElementUbicacionDisplay(tr) || '—'
          ];
        })
      )
    );
  }
  if (vTableros.length > 0) {
    invTables.push(subTitle(`Tableros Eléctricos (${vTableros.length})`));
    invTables.push(
      buildStyledTable(
        ['ID', 'Nombre', 'Polos', 'Tensión', 'Potencia Est.', 'Alimentado Por'],
        vTableros.map((tab) => {
          const dt = parseDt(tab.datosTecnicos);
          const est = calcularPotenciaEstimadaTablero(tab);
          return [
            getElementCode(tab, 'TABLERO'),
            cleanElementName(tab.nombre, tab.id, tab.codigo),
            dt.maxPoles || tab.maxPoles || '—',
            tab.tension || dt.tensionNominal || '—',
            est.texto,
            resolveElementParentDisplay(tab, todosElementosJerarquia) || '—'
          ];
        })
      )
    );
  }
  if (vCcmList.length > 0 || vBancosCondensadores.length > 0 || vSubestaciones.length > 0) {
    invTables.push(subTitle('CCM, Bancos de Condensadores e Inspecciones'));
    invTables.push(
      buildStyledTable(
        ['ID', 'Nombre', 'Tipo', 'Ubicación'],
        [...vCcmList, ...vBancosCondensadores, ...vSubestaciones].map((el) => [
          getElementCode(el, el.tipoElemento || 'EQUIPO'),
          cleanElementName(el.nombre, el.id, el.codigo),
          el.tipoElemento || 'INSPECCIÓN',
          resolveElementUbicacionDisplay(el) || '—'
        ])
      )
    );
  }
  if (censosActivos.length > 0) {
    invTables.push(subTitle('Resumen de Censos de Carga Eléctrica'));
    invTables.push(
      buildStyledTable(
        ['Censo', 'Perfil', 'Carga Instalada', 'kWh/día', 'kWh/mes', 'kVA a Contratar'],
        censosActivos.map((c) => {
          const calc = c.resumenCalculado && typeof c.resumenCalculado === 'object' ? c.resumenCalculado : calcularCensoCarga(c);
          return [
            c.nombre,
            c.perfil || 'RESIDENCIAL',
            `${calc.totalKw ?? 0} kW (${calc.totalWatts ?? 0} W)`,
            calc.totalKwhDia ?? 0,
            calc.totalKwhMes ?? 0,
            `${calc.kvaAContratar ?? 0} kVA`
          ];
        })
      )
    );
  }

  // Sección 3: Diagrama Unifilar + Jerarquía
  const jerarquiaRows = diagramElementos.map((el) => [
    getElementCode(el, el.tipoElemento),
    cleanElementName(el.nombre, el.id, el.codigo),
    el.tipoElemento || '—',
    resolveElementParentDisplay(el, todosElementosJerarquia) || 'Fuente Primaria / Sin padre'
  ]);

  // Sección 5: Fichas Técnicas Resumidas + Circuitos + Fotos
  const fichasHtml = allVisibleItems
    .map((item) => {
      const dt = parseDt(item.datosTecnicos);
      const code = getElementCode(item, item.tipoElemento);
      const name = cleanElementName(item.nombre, item.id, item.codigo);
      const fotoB64 = photoMap.get(String(item.id));
      const circuits = Array.isArray(item.circuits) ? item.circuits : (Array.isArray(dt.circuits) ? dt.circuits : []);

      const circuitsHtml =
        item.tipoElemento === 'TABLERO' && circuits.length > 0
          ? buildStyledTable(
              ['Polos', 'Equipo / Carga Alimentada', 'Breaker', 'Conductor'],
              circuits
                .filter((c) => c && (c.equipo && c.equipo !== 'RESERVA' && c.equipo !== 'DISPONIBLE' || c.breaker?.amp))
                .map((c) => [
                  Array.isArray(c.poles) ? c.poles.join(', ') : c.posicionPolo || '—',
                  c.equipo || 'RESERVA',
                  [c.breaker?.amp, c.breaker?.tipo, c.breaker?.marca].filter(Boolean).join(' ') || '—',
                  c.conductor || '—'
                ])
            )
          : '';

      return `
        <div style="border:1px solid #cbd5e1;padding:10px;margin-bottom:12px;page-break-inside:avoid;">
          <div style="background:#0f172a;color:#ffffff;padding:5px 8px;font-weight:bold;font-size:9.5pt;margin-bottom:6px;">
            ${esc(code)} — ${esc(name)} (${esc(item.tipoElemento || 'EQUIPO')})
          </div>
          <table style="width:100%;border-collapse:collapse;font-size:8.5pt;">
            <tr>
              <td style="width:65%;vertical-align:top;padding-right:8px;">
                <p style="margin:2px 0;"><strong>Ubicación:</strong> ${esc(resolveElementUbicacionDisplay(item) || 'No especificada')}</p>
                <p style="margin:2px 0;"><strong>Alimentado por:</strong> ${esc(resolveElementParentDisplay(item, todosElementosJerarquia) || '—')}</p>
                <p style="margin:2px 0;"><strong>Observaciones:</strong> ${esc(item.observacionesGenerales || item.observaciones || 'Sin observaciones adicionales.')}</p>
              </td>
              ${
                fotoB64
                  ? `<td style="width:35%;text-align:right;vertical-align:top;"><img src="${fotoB64}" width="170" style="border:1px solid #cbd5e1;max-height:130px;" /></td>`
                  : ''
              }
            </tr>
          </table>
          ${circuitsHtml}
        </div>
      `;
    })
    .join('');

  const wordHtml = `
    <html xmlns:o="urn:schemas-microsoft-com:office:office"
          xmlns:w="urn:schemas-microsoft-com:office:word"
          xmlns="http://www.w3.org/TR/REC-html40">
    <head>
      <meta charset="utf-8" />
      <title>${esc(coverTitle)} - ${esc(proyecto?.nombre || 'Proyecto')}</title>
      <!--[if gte mso 9]>
      <xml>
        <w:WordDocument>
          <w:View>Print</w:View>
          <w:Zoom>100</w:Zoom>
          <w:DoNotOptimizeForBrowser/>
        </w:WordDocument>
      </xml>
      <![endif]-->
      <style>
        @page Section1 {
          size: 8.5in 11.0in;
          margin: 0.7in 0.65in 0.7in 0.65in;
          mso-header-margin: 0.35in;
          mso-footer-margin: 0.35in;
        }
        div.Section1 {
          page: Section1;
          font-family: Calibri, Arial, sans-serif;
          color: #0f172a;
        }
      </style>
    </head>
    <body>
      <div class="Section1">
        <!-- PORTADA -->
        <table style="width:100%;border-collapse:collapse;border-bottom:3px solid #d97706;margin-bottom:40px;">
          <tr>
            <td style="padding:10px 0;font-size:10pt;font-weight:bold;color:#0f172a;">AUDITORÍA &amp; INGENIERÍA ELÉCTRICA — SELECTRIC</td>
            <td style="padding:10px 0;text-align:right;font-size:9pt;color:#64748b;">Emisión: ${esc(fechaEmision)}</td>
          </tr>
        </table>

        <div style="text-align:center;margin:60px 0;">
          <h1 style="font-size:22pt;font-weight:bold;color:#0f172a;text-transform:uppercase;margin:0 0 12px 0;">${esc(coverTitle)}</h1>
          <div style="width:120px;height:4px;background:#d97706;margin:0 auto 14px auto;"></div>
          <p style="font-size:11pt;color:#334155;font-weight:bold;text-transform:uppercase;">${esc(coverSubtitle)}</p>
        </div>

        <table style="width:100%;border-collapse:collapse;border:1px solid #cbd5e1;background:#f8fafc;margin-top:40px;">
          <tr>
            <td style="width:50%;padding:12px;border-right:1px solid #cbd5e1;vertical-align:top;">
              <div style="font-size:8pt;font-weight:bold;color:#d97706;text-transform:uppercase;margin-bottom:4px;">Datos del Cliente y Proyecto</div>
              <div style="font-size:11pt;font-weight:bold;color:#0f172a;">${esc(company?.nombre)}</div>
              <div style="font-size:9.5pt;color:#1e293b;margin-top:4px;"><strong>Proyecto:</strong> ${esc(proyecto?.nombre)}</div>
              <div style="font-size:9pt;color:#475569;margin-top:2px;"><strong>Ubicación:</strong> ${esc(direccionUbicacion)}</div>
            </td>
            <td style="width:50%;padding:12px;vertical-align:top;">
              <div style="font-size:8pt;font-weight:bold;color:#d97706;text-transform:uppercase;margin-bottom:4px;">Equipo Técnico Responsable</div>
              <div style="font-size:10pt;font-weight:bold;color:#0f172a;">${esc(responsableNombre)}</div>
              <div style="font-size:9pt;color:#334155;margin-top:4px;"><strong>Tel:</strong> ${esc(responsableTelefono)}</div>
              <div style="font-size:9pt;color:#334155;margin-top:2px;"><strong>Email:</strong> ${esc(responsableEmail)}</div>
            </td>
          </tr>
        </table>

        <p style="text-align:center;font-size:8.5pt;color:#64748b;margin-top:80px;">Edición ${esc(currentYear)} • Formato Carta Ejecutivo</p>
        <br clear="all" style="page-break-before:always" />

        <!-- SECCIÓN 1 Y 2 -->
        ${secTitle('1. Introducción y Alcance de la Auditoría')}
        <p style="font-size:9.5pt;line-height:1.5;color:#1e293b;white-space:pre-line;">${esc(introText)}</p>

        ${secTitle('2. Inventario Técnico y Resumen Ejecutivo')}
        ${kpiHtml}
        ${invTables.join('')}

        <!-- SECCIÓN 3 -->
        ${secTitle('3. Jerarquía y Diagrama Unifilar Gráfico')}
        ${
          diagramPng
            ? `<div style="text-align:center;border:1px solid #cbd5e1;padding:8px;background:#ffffff;margin-bottom:10px;"><img src="${diagramPng}" width="640" style="max-width:100%;height:auto;" /></div>`
            : '<p style="font-size:9pt;color:#64748b;font-style:italic;">Diagrama unifilar no disponible.</p>'
        }
        ${buildStyledTable(['ID', 'Equipo', 'Tipo', 'Alimentado Por'], jerarquiaRows)}

        <!-- SECCIÓN 4 -->
        ${secTitle('4. Hallazgos de Auditoría y Puesta a Tierra (SPT)')}
        ${
          auditFindings.length > 0
            ? buildStyledTable(
                ['Equipo', 'Categoría', 'Severidad', 'Detalle / Hallazgo'],
                auditFindings.map((f) => [`${f.equipo} (${f.codigo})`, f.categoria, f.severidad, f.detalle])
              )
            : '<p style="font-size:9pt;color:#15803d;">No se registraron hallazgos críticos de auditoría.</p>'
        }
        ${
          sptConsolidatedRows.length > 0
            ? subTitle('Consolidado de Puesta a Tierra (SPT)') +
              buildStyledTable(
                ['Equipo', 'Ubicación', 'Calibre / Resistencia', 'Estado / Observación'],
                sptConsolidatedRows.map((r) => [r.equipo, r.ubicacion, r.calibre, r.estadoObs])
              )
            : ''
        }

        <!-- SECCIÓN 5 -->
        ${secTitle('5. Fichas Técnicas Detalladas por Equipo')}
        ${fichasHtml}

        <!-- SECCIÓN 6 Y 7 -->
        ${secTitle('6. Observaciones Técnicas y Recomendaciones')}
        ${buildStyledTable(
          ['Equipo / Área', 'Categoría', 'Observación'],
          conclusionSummaryItems.map((c) => [`${c.nombre} (${c.codigo})`, c.categoria, c.observacion || c.defaultMsg])
        )}
        ${subTitle('Recomendaciones de Ingeniería')}
        ${buildStyledTable(
          ['Área / Equipo', 'Recomendación Técnica'],
          activeRecommendations.map((r) => [r.area, r.recomendacion])
        )}

        ${secTitle('7. Validación y Firmas')}
        <table style="width:100%;border-collapse:collapse;margin-top:24px;">
          <tr>
            <td style="width:50%;padding:24px 16px 8px 16px;text-align:center;">
              <div style="border-top:1px solid #0f172a;padding-top:6px;font-size:9pt;font-weight:bold;">Ing. Inspector Responsable</div>
              <div style="font-size:8pt;color:#64748b;">${esc(responsableNombre)}</div>
            </td>
            <td style="width:50%;padding:24px 16px 8px 16px;text-align:center;">
              <div style="border-top:1px solid #0f172a;padding-top:6px;font-size:9pt;font-weight:bold;">Representante del Cliente</div>
              <div style="font-size:8pt;color:#64748b;">${esc(company?.nombre)}</div>
            </td>
          </tr>
        </table>
      </div>
    </body>
    </html>
  `;

  const blob = new Blob(['\ufeff', wordHtml], { type: 'application/msword;charset=utf-8' });
  if (!blob || blob.size === 0) {
    throw new Error('El documento Word generado está vacío.');
  }

  const cleanProj = String(proyecto?.nombre || 'Proyecto')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40) || 'Proyecto';
  const fechaFile = new Date().toISOString().split('T')[0];
  const fileName = `Informe_${cleanProj}_${fechaFile}.doc`;

  const dlUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = dlUrl;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(dlUrl), 1500);

  return { ok: true, fileName, size: blob.size };
}
