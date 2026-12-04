import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  ImageRun,
  Packer,
  PageBreak,
  PageNumber,
  PageOrientation,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableLayoutType,
  TableOfContents,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
  convertInchesToTwip
} from 'docx';
import {
  getElementCode,
  cleanElementName,
  resolveElementParentDisplay,
  resolveElementAlimentaADisplay,
  resolveElementUbicacionDisplay
} from '../store/useStore';
import { calcularPotenciaEstimadaTablero } from './potenciaTablero';
import { calcularCensoCarga } from './calculoCensoCarga';
import { getCleanImageUrl } from './imageUtils';
import { API_BASE_URL } from './api';

// Paleta corporativa sobria de ingeniería eléctrica
const COLORS = {
  PRIMARY: '0F2942',      // Azul Marino Oscuro
  ACCENT: 'B45309',       // Ámbar Oscuro
  SLATE: '475569',        // Slate secundario
  TEXT: '1E293B',         // Texto principal oscuro
  MUTED: '64748B',        // Texto secundario
  BG_ICE: 'F4F6F9',       // Gris hielo (filas alternas y metadatos)
  BG_WHITE: 'FFFFFF',
  BORDER: 'CBD5E1',       // Bordes finos 0.5pt
  SEV_HIGH_FG: '991B1B',
  SEV_HIGH_BG: 'FEE2E2',
  SEV_MED_FG: '92400E',
  SEV_MED_BG: 'FEF3C7',
  SEV_INFO_FG: '1E3A8A',
  SEV_INFO_BG: 'EFF6FF'
};

const FONT_FAMILY = 'Calibri';

export const FORMAL_TYPE_LABELS = {
  PUNTO_SUMINISTRO: 'Punto de Suministro / Medición',
  PUNTO_MEDICION: 'Punto de Suministro / Medición',
  TRANSFORMADOR: 'Transformador',
  GENERADOR: 'Grupo Electrógeno',
  TRANSFER: 'Unidad de Transferencia (ATS/MTS)',
  TABLERO: 'Tablero Eléctrico',
  BANCO_CONDENSADOR: 'Banco de Condensadores',
  CCM: 'Centro de Control de Motores (CCM)',
  SUBESTACION: 'Subestación Eléctrica',
  PUESTA_TIERRA: 'Sistema de Puesta a Tierra',
  SISTEMA_ATERRAMIENTO: 'Sistema de Puesta a Tierra',
  TERMOGRAFICA: 'Inspección Termográfica',
  TANQUE_COMBUSTIBLE: 'Tanque de Combustible',
  OTRO: 'Equipo Auxiliar'
};

const ENUM_FORMAL_MAP = {
  TRIFASICO_ESTRELLA: 'Trifásico Estrella',
  TRIFASICO_DELTA: 'Trifásico Delta',
  TRIFASICO: 'Trifásico',
  MONOFASICO: 'Monofásico',
  BIFASICO: 'Bifásico',
  CAJA_MOLDADA: 'Caja Moldada',
  RIEL_DIN: 'Riel DIN',
  'EMPOTRAR / EMBUTIR': 'Empotrado',
  EMPOTRAR: 'Empotrado',
  EMBUTIR: 'Empotrado',
  EMPOTRADO: 'Empotrado',
  SUPERFICIAL: 'Superficial',
  AUTOPORTANTE: 'Autoportante',
  PEDESTAL: 'Pedestal',
  AEREO: 'Aéreo',
  INTERIOR: 'Interior',
  INTEMPERIE: 'Intemperie',
  SUBTERRANEA: 'Subterránea',
  SECO: 'Seco',
  ACEITE: 'Sumergido en Aceite'
};

function getFormalTypeLabel(tipo) {
  const key = String(tipo || 'OTRO').trim().toUpperCase();
  return FORMAL_TYPE_LABELS[key] || 'Equipo Auxiliar';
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
 * Limpia textos crudos, enums internos, repeticiones "N/A N/A N/A" y guiones colgantes.
 */
export function cleanTechnicalText(val, fallback = '—') {
  if (val === undefined || val === null) return fallback;
  let s = String(val).trim();
  if (!s) return fallback;

  // Eliminar repeticiones de N/A / NA / null / undefined
  if (/^(?:n\/?a|null|undefined|s\/i|-|—)(?:\s*[•/|,\-]?\s*(?:n\/?a|null|undefined|s\/i|-|—))*$/i.test(s)) {
    return fallback;
  }

  // Reemplazar tokens N/A sueltos dentro de cadenas compuestas
  s = s
    .replace(/\b(?:N\/A|NA)\b/gi, '')
    .replace(/(?:^[\s\-—•/|]+|[\s\-—•/|]+$)/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (!s) return fallback;

  // Convertir enums conocidos
  const upper = s.toUpperCase();
  if (ENUM_FORMAL_MAP[upper]) return ENUM_FORMAL_MAP[upper];

  Object.entries(ENUM_FORMAL_MAP).forEach(([k, v]) => {
    const rx = new RegExp(`\\b${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi');
    s = s.replace(rx, v);
  });

  // Limpiar separadores duplicados tras reemplazos
  s = s
    .replace(/\s*\/\s*$/g, '')
    .replace(/^\s*\/\s*/g, '')
    .replace(/\s*•\s*•\s*/g, ' • ')
    .replace(/(?:^[\s\-—•/|]+|[\s\-—•/|]+$)/g, '')
    .trim();

  return s || fallback;
}

function cleanVal(val, fallback = '—') {
  return cleanTechnicalText(val, fallback);
}

function hasRealValue(val) {
  return cleanTechnicalText(val, '') !== '';
}

function isEmptyObservation(obs) {
  const clean = cleanTechnicalText(obs, '');
  if (!clean) return true;
  return /^(ninguna|ninguno|sin observaciones|sin novedad|no aplica|no posee|sin comentarios)\.?$/i.test(clean);
}

/**
 * Comparador natural por código de elemento:
 * MED-1, MED-2, ..., MED-10; TRA-1, TRA-2, TRA-3; TAB-1, TAB-2, ..., TAB-24.
 */
export function compareElementCodeNatural(a, b) {
  const codeA = getElementCode(a, a?.tipoElemento || 'OTRO') || '';
  const codeB = getElementCode(b, b?.tipoElemento || 'OTRO') || '';

  const parseParts = (c) => {
    const m = String(c).trim().toUpperCase().match(/^([A-ZÁÉÍÓÚÑ]+)?[\s\-_]*(\d+)?(.*)$/);
    return {
      prefix: m?.[1] || '',
      num: m?.[2] ? parseInt(m[2], 10) : Number.MAX_SAFE_INTEGER,
      rest: m?.[3] || '',
      raw: String(c).toUpperCase()
    };
  };

  const pa = parseParts(codeA);
  const pb = parseParts(codeB);

  if (pa.prefix !== pb.prefix) return pa.prefix.localeCompare(pb.prefix, 'es');
  if (pa.num !== pb.num) return pa.num - pb.num;
  if (pa.rest !== pb.rest) return pa.rest.localeCompare(pb.rest, 'es');
  return pa.raw.localeCompare(pb.raw, 'es');
}

function getCircuitFirstPole(c) {
  if (!c) return Number.MAX_SAFE_INTEGER;
  if (Array.isArray(c.poles) && c.poles.length > 0) {
    const nums = c.poles.map((p) => parseInt(p, 10)).filter((n) => !isNaN(n));
    if (nums.length > 0) return Math.min(...nums);
  }
  const pos = parseInt(String(c.posicionPolo || c.polo || '').match(/\d+/)?.[0] || '', 10);
  return isNaN(pos) ? Number.MAX_SAFE_INTEGER : pos;
}

function parseTrafoKvaVal(raw) {
  if (raw === undefined || raw === null) return 0;
  const s = String(raw).trim().replace(/,/g, '.');
  const bankMatch = s.match(/(\d+(?:\.\d+)?)\s*[xX*×]\s*(\d+(?:\.\d+)?)/);
  if (bankMatch) {
    const qty = parseFloat(bankMatch[1]);
    const unit = parseFloat(bankMatch[2]);
    if (!isNaN(qty) && !isNaN(unit)) return qty * unit;
  }
  const singleMatch = s.match(/(\d+(?:\.\d+)?)/);
  if (singleMatch) {
    const v = parseFloat(singleMatch[1]);
    return isNaN(v) ? 0 : v;
  }
  return 0;
}

function formatKvaNumber(num) {
  const rounded = Math.round(num * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function formatTextParagraphs(text, opts = {}) {
  const lines = String(text || '')
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];
  return lines.map(
    (line) =>
      new Paragraph({
        alignment: opts.alignment || AlignmentType.JUSTIFIED,
        spacing: { after: 120, line: 276 },
        children: [
          new TextRun({
            text: line,
            font: FONT_FAMILY,
            size: opts.size || 20,
            color: opts.color || COLORS.TEXT,
            bold: Boolean(opts.bold),
            italics: Boolean(opts.italics)
          })
        ]
      })
  );
}

const THIN_BORDERS = {
  top: { style: BorderStyle.SINGLE, size: 4, color: COLORS.BORDER },
  bottom: { style: BorderStyle.SINGLE, size: 4, color: COLORS.BORDER },
  left: { style: BorderStyle.SINGLE, size: 4, color: COLORS.BORDER },
  right: { style: BorderStyle.SINGLE, size: 4, color: COLORS.BORDER },
  insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: COLORS.BORDER },
  insideVertical: { style: BorderStyle.SINGLE, size: 4, color: COLORS.BORDER }
};

const CELL_MARGIN = { top: 80, bottom: 80, left: 110, right: 110 };

function makeCell(text, {
  bold = false,
  italics = false,
  color = COLORS.TEXT,
  bg = null,
  size = 18,
  align = AlignmentType.LEFT,
  widthPct = null,
  colSpan = 1,
  vAlign = VerticalAlign.CENTER,
  children = null
} = {}) {
  const cellChildren = children || [
    new Paragraph({
      alignment: align,
      spacing: { before: 0, after: 0, line: 240 },
      children: [
        new TextRun({
          text: String(text ?? '—'),
          font: FONT_FAMILY,
          size,
          bold,
          italics,
          color
        })
      ]
    })
  ];

  const cellConfig = {
    children: cellChildren,
    margins: CELL_MARGIN,
    verticalAlign: vAlign
  };

  if (colSpan > 1) cellConfig.columnSpan = colSpan;
  if (widthPct !== null) {
    cellConfig.width = { size: widthPct, type: WidthType.PERCENTAGE };
  }
  if (bg) {
    cellConfig.shading = { type: ShadingType.CLEAR, color: 'auto', fill: bg };
  }

  return new TableCell(cellConfig);
}

function buildDataTable(headers = [], rows = [], colWidthsPct = null) {
  if (!rows || rows.length === 0) return null;

  const headerRow = new TableRow({
    tableHeader: true,
    cantSplit: true,
    children: headers.map((h, i) =>
      makeCell(h, {
        bold: true,
        color: COLORS.BG_WHITE,
        bg: COLORS.PRIMARY,
        size: 18,
        widthPct: colWidthsPct ? colWidthsPct[i] : null
      })
    )
  });

  const dataRows = rows.map((row, rIdx) => {
    const defaultBg = rIdx % 2 === 1 ? COLORS.BG_ICE : COLORS.BG_WHITE;
    return new TableRow({
      cantSplit: true,
      children: row.map((cellVal, cIdx) => {
        if (cellVal && typeof cellVal === 'object' && cellVal.__cell) {
          return makeCell(cellVal.text, {
            bold: Boolean(cellVal.bold),
            color: cellVal.color || COLORS.TEXT,
            bg: cellVal.bg || defaultBg,
            size: cellVal.size || 17,
            align: cellVal.align || AlignmentType.LEFT,
            widthPct: colWidthsPct ? colWidthsPct[cIdx] : null
          });
        }
        return makeCell(cellVal ?? '—', {
          color: COLORS.TEXT,
          bg: defaultBg,
          size: 17,
          widthPct: colWidthsPct ? colWidthsPct[cIdx] : null
        });
      })
    });
  });

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    layout: TableLayoutType.FIXED,
    borders: THIN_BORDERS,
    rows: [headerRow, ...dataRows]
  });
}

function makeHeading1(text) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_1,
    keepNext: true,
    spacing: { before: 260, after: 120 },
    border: {
      bottom: { style: BorderStyle.SINGLE, size: 8, color: COLORS.ACCENT, space: 4 }
    },
    children: [
      new TextRun({
        text,
        font: FONT_FAMILY,
        size: 28,
        bold: true,
        color: COLORS.PRIMARY
      })
    ]
  });
}

function makeHeading2(text) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2,
    keepNext: true,
    spacing: { before: 200, after: 90 },
    children: [
      new TextRun({
        text,
        font: FONT_FAMILY,
        size: 23,
        bold: true,
        color: COLORS.PRIMARY
      })
    ]
  });
}

function makeHeading3(text) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_3,
    keepNext: true,
    spacing: { before: 150, after: 70 },
    children: [
      new TextRun({
        text,
        font: FONT_FAMILY,
        size: 20,
        bold: true,
        color: COLORS.ACCENT
      })
    ]
  });
}

/**
 * Convierte el SVG del Diagrama Unifilar a PNG Ultra-HD (3400px-4200px de ancho, ~350-400 DPI)
 * aplicando escalado tipográfico adaptativo y contraste puro #000000 sobre #FFFFFF.
 */
async function svgToHighResPngData(svgEl, customViewBox = null) {
  if (!svgEl) return null;
  try {
    const cloned = svgEl.cloneNode(true);
    cloned.querySelectorAll('rect').forEach((r) => {
      if (String(r.getAttribute('fill') || '').includes('cad-grid')) r.remove();
    });
    cloned.querySelectorAll('[data-crop-overlay="true"], .animate-pulse').forEach((el) => el.remove());

    const vbRaw =
      customViewBox ||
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
    cloned.setAttribute('text-rendering', 'geometricPrecision');

    const scaleBoost = Math.max(1.1, Math.min(1.9, Math.max(vbW, vbH) / 1450));

    cloned.querySelectorAll('text').forEach((t) => {
      const f = String(t.getAttribute('fill') || '').toLowerCase();
      if (!f || f === '#cbd5e1' || f === '#e2e8f0' || f === '#f8fafc' || f === '#64748b' || f === '#94a3b8' || f === 'white' || f === '#ffffff' || f === '#38bdf8') {
        t.setAttribute('fill', '#0F172A');
      }
      const isMono = String(t.getAttribute('class') || '').includes('font-mono');
      t.setAttribute('font-family', isMono ? 'Consolas, "Courier New", monospace' : 'Calibri, Arial, sans-serif');
      const fs = parseFloat(t.getAttribute('font-size') || '0');
      if (fs > 0 && fs < 10) {
        t.setAttribute('font-size', String(Math.round(fs * scaleBoost * 10) / 10));
      }
    });

    cloned.querySelectorAll('path, line, polyline, polygon, rect, circle').forEach((el) => {
      const stroke = String(el.getAttribute('stroke') || '').toLowerCase();
      const fill = String(el.getAttribute('fill') || '').toLowerCase();
      if (stroke === '#cbd5e1' || stroke === '#94a3b8' || stroke === '#64748b' || stroke === '#334155' || stroke === '#475569') {
        el.setAttribute('stroke', '#0F172A');
      }
      if (fill === '#020617' || fill === '#0f172a' || fill === '#1e293b' || fill === '#082f49' || fill === '#1e1b4b' || fill === '#022c22' || fill === '#311042' || fill === '#083344' || fill === '#0b1526') {
        el.setAttribute('fill', '#ffffff');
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

    // Alta densidad real: 3400px - 4200px de ancho para zoom nítido en Word
    const targetW = Math.min(4200, Math.max(3400, Math.round(vbW * 3)));
    const targetH = Math.max(900, Math.round(targetW * (vbH / Math.max(1, vbW))));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    URL.revokeObjectURL(url);

    const pngBlob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!pngBlob) return null;
    const buffer = await pngBlob.arrayBuffer();
    return {
      data: new Uint8Array(buffer),
      width: targetW,
      height: targetH,
      type: 'png'
    };
  } catch {
    return null;
  }
}

/**
 * Descarga una fotografía (R2, local o data URI) como Uint8Array leyendo sus
 * dimensiones naturales reales sin abortar ante fallos.
 */
async function fetchImageWithDimensions(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  try {
    let blob = null;
    if (rawUrl.startsWith('data:image/')) {
      const res = await fetch(rawUrl);
      blob = await res.blob();
    } else {
      const cleanUrl = getCleanImageUrl(rawUrl, API_BASE_URL);
      if (!cleanUrl) return null;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(cleanUrl, { mode: 'cors', signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) return null;
      blob = await res.blob();
    }

    if (!blob || blob.size === 0) return null;

    const objUrl = URL.createObjectURL(blob);
    const dims = await new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve({ w: img.naturalWidth || 800, h: img.naturalHeight || 600 });
      img.onerror = () => resolve({ w: 800, h: 600 });
      img.src = objUrl;
    });
    URL.revokeObjectURL(objUrl);

    const mime = String(blob.type || '').toLowerCase();
    let imgType = 'jpg';
    let finalBuffer;

    if (mime.includes('png')) {
      imgType = 'png';
      finalBuffer = await blob.arrayBuffer();
    } else if (mime.includes('jpeg') || mime.includes('jpg')) {
      imgType = 'jpg';
      finalBuffer = await blob.arrayBuffer();
    } else {
      const convUrl = URL.createObjectURL(blob);
      finalBuffer = await new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
          try {
            const canvas = document.createElement('canvas');
            canvas.width = img.naturalWidth || dims.w;
            canvas.height = img.naturalHeight || dims.h;
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0);
            canvas.toBlob(async (b) => {
              URL.revokeObjectURL(convUrl);
              resolve(b ? await b.arrayBuffer() : null);
            }, 'image/jpeg', 0.9);
          } catch {
            URL.revokeObjectURL(convUrl);
            resolve(null);
          }
        };
        img.onerror = () => {
          URL.revokeObjectURL(convUrl);
          resolve(null);
        };
        img.src = convUrl;
      });
    }

    if (!finalBuffer) return null;
    return {
      data: new Uint8Array(finalBuffer),
      width: dims.w,
      height: dims.h,
      type: imgType
    };
  } catch {
    return null;
  }
}

function fitDimensions(naturalW, naturalH, maxW, maxH) {
  const w = Math.max(1, naturalW || maxW);
  const h = Math.max(1, naturalH || maxH);
  const ratio = Math.min(maxW / w, maxH / h);
  return {
    width: Math.max(40, Math.round(w * ratio)),
    height: Math.max(30, Math.round(h * ratio))
  };
}

function buildCorporateHeader(companyName, projectName, reportCode) {
  return new Header({
    children: [
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: {
          top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
          left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
          right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
          insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
          insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
          bottom: { style: BorderStyle.SINGLE, size: 6, color: COLORS.PRIMARY }
        },
        rows: [
          new TableRow({
            children: [
              new TableCell({
                width: { size: 65, type: WidthType.PERCENTAGE },
                margins: { top: 20, bottom: 50, left: 0, right: 60 },
                children: [
                  new Paragraph({
                    spacing: { after: 0 },
                    children: [
                      new TextRun({
                        text: 'SELECTRIC — INGENIERÍA Y AUDITORÍA ELÉCTRICA',
                        font: FONT_FAMILY,
                        size: 16,
                        bold: true,
                        color: COLORS.PRIMARY
                      })
                    ]
                  }),
                  new Paragraph({
                    spacing: { after: 0 },
                    children: [
                      new TextRun({
                        text: `${companyName} • ${projectName}`,
                        font: FONT_FAMILY,
                        size: 15,
                        color: COLORS.SLATE
                      })
                    ]
                  })
                ]
              }),
              new TableCell({
                width: { size: 35, type: WidthType.PERCENTAGE },
                margins: { top: 20, bottom: 50, left: 60, right: 0 },
                children: [
                  new Paragraph({
                    alignment: AlignmentType.RIGHT,
                    spacing: { after: 0 },
                    children: [
                      new TextRun({
                        text: reportCode,
                        font: FONT_FAMILY,
                        size: 16,
                        bold: true,
                        color: COLORS.ACCENT
                      })
                    ]
                  })
                ]
              })
            ]
          })
        ]
      })
    ]
  });
}

function buildCorporateFooter(projectName) {
  return new Footer({
    children: [
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: {
          bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
          left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
          right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
          insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
          insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
          top: { style: BorderStyle.SINGLE, size: 4, color: COLORS.BORDER }
        },
        rows: [
          new TableRow({
            children: [
              new TableCell({
                width: { size: 70, type: WidthType.PERCENTAGE },
                margins: { top: 50, bottom: 0, left: 0, right: 60 },
                children: [
                  new Paragraph({
                    spacing: { after: 0 },
                    children: [
                      new TextRun({
                        text: `Informe Técnico de Ingeniería Eléctrica — ${projectName}`,
                        font: FONT_FAMILY,
                        size: 15,
                        color: COLORS.MUTED
                      })
                    ]
                  })
                ]
              }),
              new TableCell({
                width: { size: 30, type: WidthType.PERCENTAGE },
                margins: { top: 50, bottom: 0, left: 60, right: 0 },
                children: [
                  new Paragraph({
                    alignment: AlignmentType.RIGHT,
                    spacing: { after: 0 },
                    children: [
                      new TextRun({ text: 'Página ', font: FONT_FAMILY, size: 15, color: COLORS.MUTED }),
                      new TextRun({ children: [PageNumber.CURRENT], font: FONT_FAMILY, size: 15, bold: true, color: COLORS.PRIMARY }),
                      new TextRun({ text: ' de ', font: FONT_FAMILY, size: 15, color: COLORS.MUTED }),
                      new TextRun({ children: [PageNumber.TOTAL_PAGES], font: FONT_FAMILY, size: 15, bold: true, color: COLORS.PRIMARY })
                    ]
                  })
                ]
              })
            ]
          })
        ]
      })
    ]
  });
}

function buildSectionBannerRow(title) {
  return new TableRow({
    cantSplit: true,
    children: [
      makeCell(title, {
        bold: true,
        color: COLORS.BG_WHITE,
        bg: COLORS.PRIMARY,
        size: 17,
        colSpan: 4
      })
    ]
  });
}

function buildKeyValueBlockTable(sectionTitle, pairs) {
  const rows = [];
  if (sectionTitle) {
    rows.push(buildSectionBannerRow(sectionTitle));
  }
  for (let i = 0; i < pairs.length; i += 2) {
    const left = pairs[i];
    const right = pairs[i + 1] || null;
    rows.push(
      new TableRow({
        cantSplit: true,
        children: [
          makeCell(left[0], { bold: true, color: COLORS.PRIMARY, bg: COLORS.BG_ICE, size: 16, widthPct: 22 }),
          makeCell(cleanTechnicalText(left[1]), { color: COLORS.TEXT, bg: COLORS.BG_WHITE, size: 16, widthPct: 28 }),
          makeCell(right ? right[0] : '', { bold: true, color: COLORS.PRIMARY, bg: COLORS.BG_ICE, size: 16, widthPct: 22 }),
          makeCell(right ? cleanTechnicalText(right[1]) : '', { color: COLORS.TEXT, bg: COLORS.BG_WHITE, size: 16, widthPct: 28 })
        ]
      })
    );
  }
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    layout: TableLayoutType.FIXED,
    borders: THIN_BORDERS,
    rows
  });
}

function resolveMedidorFields(item, dt) {
  const marca = cleanTechnicalText(
    item?.marcaMedidor || dt?.marcaMedidor || item?.marcaModeloMedidor || dt?.marcaModeloMedidor,
    '—'
  );
  const numero = cleanTechnicalText(
    item?.numeroMedidor || dt?.numeroMedidor || item?.serialMedidor || dt?.serialMedidor || item?.numeroSerieAno || dt?.numeroSerieAno || item?.serialMedicion || dt?.serialMedicion,
    '—'
  );
  return { marca, numero };
}

function formatCircuitLoadLabel(c) {
  if (!c) return 'RESERVA';
  const list = Array.isArray(c.elementosConectados) && c.elementosConectados.length > 0
    ? c.elementosConectados
    : (Array.isArray(c.destinos) ? c.destinos : []);
  if (list.length > 0) {
    const names = list
      .map((d) => cleanTechnicalText(d?.nombre || d?.codigo || d?.equipo || d?.descripcion, ''))
      .filter(Boolean);
    if (names.length > 0) return names.join(' + ');
  }
  return cleanTechnicalText(c.equipo || c.descripcion, 'RESERVA');
}

function appendPhotoBlock(children, photoObj, name, figCounterRef) {
  if (!photoObj) return;
  const dims = fitDimensions(photoObj.width, photoObj.height, 340, 240);
  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      keepNext: true,
      spacing: { before: 140, after: 40 },
      children: [
        new ImageRun({
          data: photoObj.data,
          transformation: { width: dims.width, height: dims.height },
          type: photoObj.type
        })
      ]
    })
  );
  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 180 },
      children: [
        new TextRun({
          text: `Figura A.${figCounterRef.value} — ${name}`,
          font: FONT_FAMILY,
          size: 16,
          italics: true,
          color: COLORS.SLATE
        })
      ]
    })
  );
  figCounterRef.value += 1;
}

function buildPlanillaAnexoItem(children, item, idx, todosElementosJerarquia, photoObj, figCounterRef) {
  const dt = parseDt(item?.datosTecnicos);
  const tipo = String(item?.tipoElemento || 'OTRO').toUpperCase();
  const code = getElementCode(item, tipo);
  const name = cleanElementName(item?.nombre, item?.id, item?.codigo);
  const tipoLabel = getFormalTypeLabel(tipo);
  const ubic = cleanTechnicalText(resolveElementUbicacionDisplay(item));
  const parent = cleanTechnicalText(resolveElementParentDisplay(item, todosElementosJerarquia));
  const alimenta = cleanTechnicalText(
    resolveElementAlimentaADisplay(item, todosElementosJerarquia)?.text || item?.alimentaA || dt?.alimentaA || dt?.cargasAlimentadas
  );
  const obsRaw = item?.observacionesGenerales || item?.observaciones || dt?.observacionTransferencia || dt?.observacionesGenerales || dt?.observaciones;
  const obs = isEmptyObservation(obsRaw) ? 'Sin observaciones registradas.' : cleanTechnicalText(obsRaw, 'Sin observaciones registradas.');

  // Salto de página inteligente antes de cada Tablero Eléctrico (excepto el primero) para mantener planillas limpias
  if (idx > 0 && tipo === 'TABLERO') {
    children.push(new Paragraph({ children: [new PageBreak()] }));
  }

  // Título limpio de Planilla (sin código interno confuso cuando es Tablero)
  children.push(makeHeading2(`A.${idx + 1} ${name} (${tipoLabel})`));

  // Banda de Encabezado de Planilla
  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      layout: TableLayoutType.FIXED,
      borders: THIN_BORDERS,
      rows: [
        new TableRow({
          cantSplit: true,
          children: [
            makeCell(`PLANILLA TÉCNICA: ${name}`, { bold: true, color: COLORS.BG_WHITE, bg: COLORS.PRIMARY, size: 17, widthPct: 52 }),
            makeCell(`Ref. Interna: ${code}`, { bold: true, color: COLORS.PRIMARY, bg: COLORS.BG_ICE, size: 16, widthPct: 22 }),
            makeCell(`Ubicación: ${ubic}`, { color: COLORS.TEXT, bg: COLORS.BG_ICE, size: 16, widthPct: 26 })
          ]
        })
      ]
    })
  );

  if (tipo === 'TABLERO') {
    const est = calcularPotenciaEstimadaTablero(item);
    const potText = est?.kva !== null ? `${est.texto} (${est.metodoLabel})` : 'Sin medición';
    const bp = item.breakerPrincipal || dt.breakerPrincipal || {};
    const poseeBp = bp.amp || bp.marca || dt.interruptorPrincipal ? 'Sí' : (bp.tiene === false ? 'No' : '—');
    const spt = dt.puestaTierra || item.puestaTierra || {};

    children.push(
      buildKeyValueBlockTable('BLOQUE 1 — FICHA TÉCNICA Y ALIMENTACIÓN', [
        ['Uso Eléctrico', dt.usoElectrico || dt.uso || item.uso],
        ['Capacidad / Fases', [dt.capacidadBarraje || dt.amperajeNominal, dt.fases || dt.sistemaFases].filter(hasRealValue).join(' • ') || '—'],
        ['Cantidad de Polos', dt.maxPoles || item.maxPoles],
        ['Montaje', dt.montaje || dt.tipoMontaje],
        ['Hermeticidad (NEMA/IP)', dt.hermeticidad || dt.gradoNema || dt.nema],
        ['Tensión Nominal', dt.voltajeAcometida || dt.tensionNominal || item.tensionNominal],
        ['Alimentado Por', parent],
        ['Alimenta A', alimenta],
        ['Estado General', dt.estado || item.estado || 'Operativo'],
        ['Potencia Medida / Reg.', potText]
      ])
    );

    children.push(
      buildKeyValueBlockTable('BLOQUE 2 — INTERRUPTOR PRINCIPAL Y PROTECCIONES', [
        ['Interruptor Principal', poseeBp],
        ['Marca Interruptor', bp.marca],
        ['Tipo Protección', bp.tipo],
        ['Amperaje (A)', bp.amp || dt.amperajePrincipal],
        ['Polos Interruptor', bp.polos],
        ['Calibre Acometida', dt.calibreAcometida || dt.conductorAcometida || dt.acometidaCalibre]
      ])
    );

    // Bloque 3 — Mediciones Eléctricas y SPT
    const voltObj = (typeof dt.voltaje === 'object' && dt.voltaje) || dt.mediciones?.voltajes || {};
    const barrasObj = item.barrasPrincipales || dt.barrasPrincipales || dt.mediciones?.corrientes || {};
    const hasMediciones = [
      voltObj.vab, voltObj.vbc, voltObj.vca, voltObj.va, voltObj.vb, voltObj.vc,
      barrasObj.ia, barrasObj.ib, barrasObj.ic, barrasObj.in
    ].some(hasRealValue);

    if (hasMediciones) {
      children.push(
        buildKeyValueBlockTable('BLOQUE 3 — PARÁMETROS ELÉCTRICOS MEDIDOS Y PUESTA A TIERRA (SPT)', [
          ['Voltajes L-L (Vab/Vbc/Vca)', [voltObj.vab, voltObj.vbc, voltObj.vca].map((v) => cleanVal(v)).join(' / ')],
          ['Voltajes L-N (Va/Vb/Vc)', [voltObj.va, voltObj.vb, voltObj.vc].map((v) => cleanVal(v)).join(' / ')],
          ['Corrientes (IA / IB / IC)', [barrasObj.ia, barrasObj.ib, barrasObj.ic].map((v) => cleanVal(v)).join(' / ')],
          ['Corriente Neutro (IN)', barrasObj.in],
          ['Calibre Tierra (SPT)', spt.calibre],
          ['Barra Tierra / Neutro', [spt.barraTierra, spt.barraNeutro].filter(hasRealValue).join(' • ') || '—'],
          ['Observación SPT', spt.observaciones]
        ])
      );
    } else {
      children.push(
        buildKeyValueBlockTable('BLOQUE 3 — PARÁMETROS ELÉCTRICOS MEDIDOS Y PUESTA A TIERRA (SPT)', [
          ['Mediciones Operativas', 'Sin mediciones operativas registradas'],
          ['Calibre Tierra (SPT)', spt.calibre],
          ['Barra Tierra / Neutro', [spt.barraTierra, spt.barraNeutro].filter(hasRealValue).join(' • ') || '—'],
          ['Observación SPT', spt.observaciones]
        ])
      );
    }

    // Bloque 4 — Cuadro de Circuitos Completo ordenado por polo
    const rawCircuits = Array.isArray(item?.circuits) ? item.circuits : (Array.isArray(dt?.circuits) ? dt.circuits : []);
    if (rawCircuits.length > 0) {
      const sortedCircuits = [...rawCircuits].sort((ca, cb) => getCircuitFirstPole(ca) - getCircuitFirstPole(cb));
      children.push(makeHeading3(`Cuadro de Circuitos — ${name}`));
      const cktTable = buildDataTable(
        ['Polos', 'Equipo / Carga Alimentada', 'Breaker (A / Tipo / Marca)', 'Calibre / Conductor', 'Estado'],
        sortedCircuits.map((c) => {
          const polosTxt = Array.isArray(c.poles) && c.poles.length > 0 ? c.poles.join(', ') : cleanVal(c.posicionPolo || c.polo);
          const cargaTxt = formatCircuitLoadLabel(c);
          const brkTxt = cleanTechnicalText([c.breaker?.amp ? `${c.breaker.amp}A` : '', c.breaker?.tipo, c.breaker?.marca].filter(Boolean).join(' '));
          const estadoTxt = cargaTxt === 'RESERVA' ? 'RESERVA' : cleanTechnicalText(c.estado, 'ACTIVO');
          return [polosTxt, cargaTxt, brkTxt, cleanTechnicalText(c.conductor || c.calibre), estadoTxt];
        }),
        [10, 38, 22, 17, 13]
      );
      if (cktTable) children.push(cktTable);
    }
  } else if (tipo === 'TRANSFORMADOR') {
    const spt = dt.spt || {};
    const prot = dt.protecciones || {};
    children.push(
      buildKeyValueBlockTable('FICHA TÉCNICA COMPLETA DEL TRANSFORMADOR', [
        ['Tipo / Configuración', dt.configuracion || dt.arregloBanco || (String(dt.kva || dt.potenciaKva || '').includes('x') ? `Banco (${dt.kva || dt.potenciaKva})` : 'Unidad')],
        ['Potencia Nominal (kVA)', dt.kva || dt.capacidadKva || dt.potenciaKva || dt.potencia],
        ['Grupo / Conexión', dt.tipoConexion || dt.conexion],
        ['Tensión Primaria', dt.voltajePrimario || dt.tensionPrimaria],
        ['Tensión Secundaria', dt.voltajeSecundario || dt.tensionSecundaria],
        ['Marca / Fabricante', dt.marca || dt.fabricante],
        ['Serial / Placa', dt.serial || dt.numeroSerie],
        ['Enfriamiento / Aislante', dt.tipo || dt.sistemaEnfriamiento || dt.tipoRefrigeracion],
        ['Montaje', dt.montaje || dt.tipoMontaje],
        ['Impedancia (%Z)', dt.impedancia || dt.zPorcentaje],
        ['Protecciones Prim./Sec.', [prot.cortacorrientes || dt.cortacorrientes, prot.fusible || dt.fusible, prot.pararrayos || dt.pararrayos, prot.copas || dt.copasTerminales].filter(hasRealValue).join(' • ') || '—'],
        ['Puesta a Tierra (SPT)', [spt.conductorCalibre, spt.electrodoCantidad ? `${spt.electrodoCantidad} electrodos` : '', spt.conexionSoldadura].filter(hasRealValue).join(' • ') || '—'],
        ['Alimentado Por', parent],
        ['Alimenta A', alimenta]
      ])
    );
  } else if (tipo === 'PUNTO_SUMINISTRO' || tipo === 'PUNTO_MEDICION') {
    const { marca, numero } = resolveMedidorFields(item, dt);
    children.push(
      buildKeyValueBlockTable('FICHA TÉCNICA UNIFICADA DE SUMINISTRO Y MEDICIÓN', [
        ['Código de Referencia', code],
        ['Nombre / Identificación', name],
        ['Empresa Distribuidora', item.empresaDistribuidora || dt.empresaDistribuidora],
        ['N° Contrato / NIC', item.numeroContrato || dt.numeroContrato || item.nic || dt.nic],
        ['Marca / Modelo Medidor', marca],
        ['Número de Medidor / Serie', numero],
        ['Año de Fabricación', item.anoFabricacion || dt.anoFabricacion],
        ['Tensión de Servicio', item.nivelTensionContrato || dt.nivelTensionContrato || item.nivelTension || dt.nivelTension || item.tensionNominal || dt.tensionNominal],
        ['Fases / Hilos', item.fases || dt.fases || dt.sistemaFases],
        ['Carga Contratada', item.potenciaContratada || dt.potenciaContratada || item.capacidadContratadaKva || dt.capacidadContratadaKva || item.cargaContratadaKva || dt.cargaContratadaKva],
        ['Alimentado Por', parent],
        ['Estado / Tipo Medición', item.tipoMedicion || dt.tipoMedicion || item.estado || 'Operativo']
      ])
    );
  } else if (tipo === 'TRANSFER') {
    children.push(
      buildKeyValueBlockTable('FICHA TÉCNICA DE UNIDAD DE TRANSFERENCIA (ATS / MTS)', [
        ['Tipo de Transferencia', dt.tipoTransferencia || dt.tipoTransferenciaOperativa || dt.modoOperativo],
        ['Marca / Modelo / Control.', [dt.marca, dt.modelo || dt.controladorAts].filter(hasRealValue).join(' • ') || '—'],
        ['Capacidad (A)', dt.capacidadAmperios || dt.amperajeNominal || dt.amperaje || dt.capacidadNominal],
        ['Polos', dt.polos],
        ['Tensión Nominal', dt.tensionNominal],
        ['Frecuencia', dt.frecuencia || '60 Hz'],
        ['Tipo de Transición', dt.tipoTransicion || dt.transicion],
        ['Estado de Operatividad', dt.estado || item.estado || 'Operativo'],
        ['Fuente Normal', dt.fuenteNormal || parent],
        ['Fuente Emergencia', dt.fuenteEmergencia],
        ['Cargas / Equipos Alimenta', alimenta],
        ['Puesta a Tierra (SPT)', dt.tierraConductor || dt.tierra]
      ])
    );
  } else if (tipo === 'GENERADOR') {
    children.push(
      buildKeyValueBlockTable('FICHA TÉCNICA DE GRUPO ELECTRÓGENO', [
        ['Marca / Modelo', [dt.marca, dt.modelo].filter(hasRealValue).join(' • ') || '—'],
        ['Potencia Prime / Standby', [dt.kva || dt.potenciaKva, dt.kw || dt.potenciaKw].filter(hasRealValue).join(' / ') || '—'],
        ['Tensión de Generación', dt.voltajeGeneracion || dt.voltaje],
        ['Fases / Frecuencia', [dt.fases, dt.frecuencia || '60 Hz'].filter(hasRealValue).join(' • ')],
        ['Combustible', dt.combustible || dt.tipoCombustible],
        ['Capacidad de Tanque', dt.capacidadTanque || dt.tanqueLitros],
        ['Interruptor Principal', [dt.interruptorMarca, dt.interruptorAmp || dt.interruptorPrincipalAmp || dt.amperaje].filter(hasRealValue).join(' ') || '—'],
        ['Alimenta A', alimenta],
        ['Estado General', dt.estado || item.estado || 'Operativo'],
        ['Ubicación', ubic]
      ])
    );
  } else {
    // CCM, BANCO_CONDENSADOR, SUBESTACION, INSPECCIONES, OTRO
    const params = item.parametrosElectricos || {};
    const pairs = [
      ['Categoría / Tipo', tipoLabel],
      ['Ubicación', ubic],
      ['Nivel de Tensión', item.nivelTension || dt.nivelTension || params.tensionPrincipal?.medido || params.tensionNominal || dt.tensionNominal || item.tensionOperativa],
      ['Alimentado Por', parent]
    ];
    if (tipo === 'CCM') {
      pairs.push(['Fabricante / NEMA', [item.fabricanteMarca, item.gradoNemaIp].filter(hasRealValue).join(' • ') || '—']);
      pairs.push(['Capacidad Bus Principal', params.busPrincipal?.medido || params.busPrincipal?.nominal || item.capacidadBarraAmperios]);
    } else if (tipo === 'BANCO_CONDENSADOR') {
      pairs.push(['Capacidad Reactiva (kVAR)', dt.potenciaReactivaTotal || dt.kvarTotal]);
      pairs.push(['Tipo / Pasos', `${cleanVal(dt.tipoCompensacion, 'Automático')}${dt.numPasos ? ` (${dt.numPasos} pasos)` : ''}`]);
    } else {
      if (item.puestaTierra?.resistenciaOhms) pairs.push(['Resistencia SPT (Ω)', `${item.puestaTierra.resistenciaOhms} Ω`]);
      if (item.puestaTierra?.cumplimientoIeee80) pairs.push(['Cumplimiento IEEE 80', item.puestaTierra.cumplimientoIeee80]);
      if (item.equiposPrincipales?.deltaT !== undefined && item.equiposPrincipales?.deltaT !== '') {
        pairs.push(['Delta T Termografía', `${item.equiposPrincipales.deltaT} °C (${item.equiposPrincipales.severidadNeta || 'NORMAL'})`]);
      }
      if (item.estadoEntorno?.capacidadLitros) {
        pairs.push(['Capacidad / Nivel Tanque', `${item.estadoEntorno.capacidadLitros} L (${item.estadoEntorno.nivelPorcentaje || '—'}%)`]);
      }
    }
    children.push(buildKeyValueBlockTable(`FICHA TÉCNICA — ${tipoLabel.toUpperCase()}`, pairs));

    if (tipo === 'CCM' && Array.isArray(item?.gavetasBucketLog) && item.gavetasBucketLog.length > 0) {
      children.push(makeHeading3(`Detalle de Gavetas — ${name}`));
      const gavTable = buildDataTable(
        ['Gaveta', 'Motor / Carga', 'HP / kW', 'Arrancador / Breaker', 'Estado'],
        item.gavetasBucketLog.map((g, gi) => [
          cleanVal(g.numero || g.codigo, `G-${gi + 1}`),
          cleanTechnicalText(g.equipo || g.descripcion),
          cleanVal(g.potenciaHp || g.hp || g.kw),
          cleanTechnicalText(g.arrancador || g.breaker),
          cleanTechnicalText(g.estado, 'OPERATIVO')
        ]),
        [12, 32, 16, 24, 16]
      );
      if (gavTable) children.push(gavTable);
    }
  }

  // Bloque de Observaciones de la Planilla
  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      layout: TableLayoutType.FIXED,
      borders: THIN_BORDERS,
      rows: [
        new TableRow({
          cantSplit: true,
          children: [
            makeCell('OBSERVACIONES TÉCNICAS', { bold: true, color: COLORS.PRIMARY, bg: COLORS.BG_ICE, size: 16, widthPct: 24 }),
            makeCell(obs, { color: COLORS.TEXT, bg: COLORS.BG_WHITE, size: 16, widthPct: 76 })
          ]
        })
      ]
    })
  );

  // Fotografía siempre al final de su propia planilla y centrada con su pie de figura
  appendPhotoBlock(children, photoObj, name, figCounterRef);
}

/**
 * Genera y descarga un informe técnico nativo en formato Word (.docx)
 * estructurado en múltiples secciones (Portada, Cuerpo Portrait, Plano Landscape, Cierre y Anexo A).
 */
export async function exportarInformeADocx({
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
  kpiStats = {},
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
  const companyName = cleanVal(company?.nombre, 'Cliente');
  const projectName = cleanVal(proyecto?.nombre, 'Proyecto Eléctrico');
  const reportCode = `INF-${String(proyecto?.codigo || proyecto?.id || 'IE01').slice(0, 12).toUpperCase()}`;

  // Ordenamiento natural estricto de menor a mayor en todas las colecciones
  const sPuntos = [...vPuntosMedicion].sort(compareElementCodeNatural);
  const sTrafos = [...vTransformadores].sort(compareElementCodeNatural);
  const sGen = [...vGeneradores].sort(compareElementCodeNatural);
  const sTransfer = [...vTransferencias].sort(compareElementCodeNatural);
  const sTableros = [...vTableros].sort(compareElementCodeNatural);
  const sBancos = [...vBancosCondensadores].sort(compareElementCodeNatural);
  const sCcm = [...vCcmList].sort(compareElementCodeNatural);
  const sSubest = [...vSubestaciones].sort(compareElementCodeNatural);
  const sOtros = [...vOtros].sort(compareElementCodeNatural);
  const sDiagram = [...diagramElementos].sort(compareElementCodeNatural);

  // 1. Capturar Diagrama Unifilar SVG en Ultra-HD (3400px-4200px) + planos por rama si hay >12 equipos y >=2 ramas
  const liveSvg = document.querySelector('svg[data-unifilar-svg="true"]');
  const diagramImg = await svgToHighResPngData(liveSvg, null);

  let branchDiagrams = [];
  if (liveSvg && sDiagram.length > 12) {
    try {
      const rawMeta = liveSvg.getAttribute('data-branches-meta');
      const branchesMeta = rawMeta ? JSON.parse(rawMeta) : [];
      if (Array.isArray(branchesMeta) && branchesMeta.length >= 2) {
        const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
        const captured = await Promise.all(
          branchesMeta.map(async (b, idx) => {
            if (!b?.viewBox) return null;
            const img = await svgToHighResPngData(liveSvg, b.viewBox);
            if (!img) return null;
            const suffix = letters[idx] || String(idx + 1);
            return {
              code: `IE-01${suffix}`,
              title: `Plano IE-01${suffix} — Detalle Rama: ${b.rootName || b.rootCode || `Rama ${idx + 1}`}`,
              img
            };
          })
        );
        branchDiagrams = captured.filter(Boolean);
      }
    } catch {
      branchDiagrams = [];
    }
  }

  // 2. Descargar fotos de equipos visibles tolerando fallos individuales
  const orderedEquipments = [
    ...sPuntos,
    ...sTrafos,
    ...sGen,
    ...sTransfer,
    ...sTableros,
    ...sBancos,
    ...sCcm,
    ...sSubest,
    ...sOtros
  ];

  const photoMap = new Map();
  await Promise.all(
    orderedEquipments.map(async (item) => {
      try {
        const dt = parseDt(item?.datosTecnicos);
        const rawFoto =
          item?.foto ||
          item?.fotoUrl ||
          item?.fotoPrincipal ||
          item?.fotoTablero ||
          dt?.foto ||
          dt?.__foto ||
          (Array.isArray(item?.fotos) && item.fotos[0]) ||
          (Array.isArray(dt?.fotos) && dt.fotos[0]) ||
          null;
        if (rawFoto) {
          const imgObj = await fetchImageWithDimensions(rawFoto);
          if (imgObj) photoMap.set(String(item.id), imgObj);
        }
      } catch {
        // Silencioso: nunca abortar la generación por una foto
      }
    })
  );

  const sharedHeader = buildCorporateHeader(companyName, projectName, reportCode);
  const sharedFooter = buildCorporateFooter(projectName);

  // ==================== SECCIÓN 1: PORTADA EJECUTIVA ====================
  const controlRows = [
    ['Cliente / Razón Social', companyName],
    ['RIF / Identificación', cleanVal(company?.rif || company?.identificacion)],
    ['Proyecto', projectName],
    ['Ubicación / Dirección', cleanVal(direccionUbicacion)],
    ['Código de Informe', reportCode],
    ['Revisión', 'Rev. 0 — Emisión Inicial'],
    ['Fecha de Emisión', cleanVal(fechaEmision)],
    ['Responsable Técnico', `${cleanVal(responsableNombre)} | Tel: ${cleanVal(responsableTelefono)} | ${cleanVal(responsableEmail)}`],
    ['Normativa Aplicada', 'COVENIN 200 (CEN) / COVENIN 159:1997 / IEEE 80 / NFPA 70']
  ];

  const coverChildren = [
    new Paragraph({
      spacing: { before: 120, after: 40 },
      children: [
        new TextRun({
          text: 'INGENIERÍA Y AUDITORÍA ELÉCTRICA — SELECTRIC',
          font: FONT_FAMILY,
          size: 22,
          bold: true,
          color: COLORS.PRIMARY
        })
      ]
    }),
    new Paragraph({
      spacing: { after: 900 },
      border: { bottom: { style: BorderStyle.SINGLE, size: 12, color: COLORS.ACCENT, space: 6 } },
      children: [
        new TextRun({
          text: `Documento Técnico: ${reportCode}  |  Año ${currentYear || new Date().getFullYear()}`,
          font: FONT_FAMILY,
          size: 18,
          color: COLORS.SLATE
        })
      ]
    }),
    new Paragraph({
      alignment: AlignmentType.LEFT,
      spacing: { before: 400, after: 200 },
      children: [
        new TextRun({
          text: String(coverTitle || 'INFORME TÉCNICO DE AUDITORÍA ELÉCTRICA Y DIAGRAMA UNIFILAR').toUpperCase(),
          font: FONT_FAMILY,
          size: 40,
          bold: true,
          color: COLORS.PRIMARY
        })
      ]
    }),
    new Paragraph({
      alignment: AlignmentType.LEFT,
      spacing: { after: 320 },
      border: { bottom: { style: BorderStyle.SINGLE, size: 16, color: COLORS.ACCENT, space: 10 } },
      children: [
        new TextRun({
          text: coverSubtitle || 'Levantamiento de Campo, Evaluación de Cargas y Conformidad Normativa',
          font: FONT_FAMILY,
          size: 24,
          color: COLORS.SLATE
        })
      ]
    }),
    new Paragraph({
      spacing: { before: 500, after: 140 },
      children: [
        new TextRun({
          text: 'CUADRO DE CONTROL DEL DOCUMENTO',
          font: FONT_FAMILY,
          size: 20,
          bold: true,
          color: COLORS.PRIMARY
        })
      ]
    }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      layout: TableLayoutType.FIXED,
      borders: THIN_BORDERS,
      rows: controlRows.map(([k, v]) =>
        new TableRow({
          cantSplit: true,
          children: [
            makeCell(k, { bold: true, color: COLORS.PRIMARY, bg: COLORS.BG_ICE, size: 19, widthPct: 32 }),
            makeCell(v, { color: COLORS.TEXT, bg: COLORS.BG_WHITE, size: 19, widthPct: 68 })
          ]
        })
      )
    })
  ];

  // ==================== SECCIÓN 2: CUERPO PRINCIPAL (PORTRAIT) ====================
  const bodyChildren = [];

  bodyChildren.push(makeHeading1('Índice de Contenidos'));
  bodyChildren.push(
    new TableOfContents('Tabla de Contenido', {
      hyperlink: true,
      headingStyleRange: '1-3'
    })
  );
  bodyChildren.push(
    new Paragraph({
      spacing: { before: 80, after: 240 },
      children: [
        new TextRun({
          text: 'Nota: Si realiza ediciones en Microsoft Word, presione F9 (o clic derecho → Actualizar campos) sobre el índice para recalcular la numeración de páginas.',
          font: FONT_FAMILY,
          size: 16,
          italics: true,
          color: COLORS.MUTED
        })
      ]
    })
  );

  // 1. Introducción, Alcance y Marco Normativo
  bodyChildren.push(makeHeading1('1. Introducción, Alcance y Marco Normativo'));
  bodyChildren.push(...formatTextParagraphs(introText));
  bodyChildren.push(makeHeading2('1.1 Normativa Técnica de Referencia'));
  const normTable = buildDataTable(
    ['Norma / Código', 'Ámbito de Aplicación en el Estudio'],
    [
      ['COVENIN 200 (CEN)', 'Código Eléctrico Nacional: dimensionamiento de conductores, protecciones y tableros.'],
      ['COVENIN 159:1997', 'Tensiones normalizadas de servicio y tolerancias en redes de distribución.'],
      ['IEEE Std 80', 'Seguridad y criterio de diseño/medición en Sistemas de Puesta a Tierra (SPT).'],
      ['NFPA 70 / NFPA 70E', 'Seguridad eléctrica en instalaciones industriales, rotulado y mantenimiento preventivo.']
    ],
    [28, 72]
  );
  if (normTable) bodyChildren.push(normTable);

  // 2. Resumen Ejecutivo e Inventario de Activos
  bodyChildren.push(makeHeading1('2. Resumen Ejecutivo e Inventario de Activos'));
  const totalActivos = kpiStats?.totalActivosVisibles ?? orderedEquipments.length;

  let tablerosKvaNum = 0;
  let tablerosMedidosCount = 0;
  sTableros.forEach((t) => {
    const est = calcularPotenciaEstimadaTablero(t);
    if (est?.kva !== null && est.kva > 0) {
      tablerosKvaNum += est.kva;
      tablerosMedidosCount += 1;
    }
  });
  const tablerosKvaTxt = tablerosMedidosCount > 0 ? `${tablerosKvaNum.toFixed(1)} kVA` : '—';

  const trafoKvaNum = sTrafos.reduce((acc, t) => {
    const dt = parseDt(t.datosTecnicos);
    return acc + parseTrafoKvaVal(dt.kva || dt.capacidadKva || dt.potenciaKva || dt.potencia || '0');
  }, 0);
  const trafoKvaTxt = `${formatKvaNumber(trafoKvaNum)} kVA`;

  const genKvaNum = sGen.reduce((acc, g) => {
    const dt = parseDt(g.datosTecnicos);
    const val = parseFloat(String(dt.kva || dt.potenciaKva || '0').replace(/,/g, '.').replace(/[^\d.]/g, ''));
    return acc + (isNaN(val) ? 0 : val);
  }, 0);
  const genKvaTxt = `${formatKvaNumber(genKvaNum)} kVA`;

  const hallazgosCount = auditFindings.filter((f) => f.severidad !== 'INFO').length;

  const kpiTable = buildDataTable(
    ['Total Activos', 'Potencia Medida Tableros', 'Capacidad Trafo (kVA)', 'Generación Respaldo (kVA)', 'Hallazgos Detectados'],
    [[
      { __cell: true, text: String(totalActivos), bold: true, align: AlignmentType.CENTER, size: 22, color: COLORS.PRIMARY },
      { __cell: true, text: tablerosKvaTxt, bold: true, align: AlignmentType.CENTER, size: 22, color: COLORS.PRIMARY },
      { __cell: true, text: trafoKvaTxt, bold: true, align: AlignmentType.CENTER, size: 22, color: COLORS.PRIMARY },
      { __cell: true, text: genKvaTxt, bold: true, align: AlignmentType.CENTER, size: 22, color: COLORS.PRIMARY },
      {
        __cell: true,
        text: String(hallazgosCount),
        bold: true,
        align: AlignmentType.CENTER,
        size: 22,
        color: hallazgosCount > 0 ? COLORS.SEV_HIGH_FG : COLORS.SEV_INFO_FG,
        bg: hallazgosCount > 0 ? COLORS.SEV_HIGH_BG : COLORS.SEV_INFO_BG
      }
    ]],
    [20, 20, 20, 20, 20]
  );
  if (kpiTable) bodyChildren.push(kpiTable);

  bodyChildren.push(
    new Paragraph({
      spacing: { before: 70, after: 140 },
      children: [
        new TextRun({
          text: 'Nota técnica: La capacidad de transformación totaliza la potencia nominal de unidades individuales y bancos (p. ej. 3×50 = 150 kVA). La potencia de tableros refleja únicamente paneles con medición operativa en barras, cargas registradas en Watts o potencia nominal declarada.',
          font: FONT_FAMILY,
          size: 16,
          italics: true,
          color: COLORS.MUTED
        })
      ]
    })
  );

  let invSubIdx = 1;
  const pushInventoryBlock = (title, headers, rows, widths) => {
    if (!rows || rows.length === 0) return;
    bodyChildren.push(makeHeading2(`2.${invSubIdx} ${title} (${rows.length})`));
    invSubIdx += 1;
    const t = buildDataTable(headers, rows, widths);
    if (t) bodyChildren.push(t);
  };

  pushInventoryBlock(
    'Puntos de Suministro y Medición',
    ['ID', 'Nombre', 'Distribuidora / Contrato', 'Marca / N° Medidor', 'Tensión / Carga'],
    sPuntos.map((p) => {
      const dt = parseDt(p.datosTecnicos);
      const { marca, numero } = resolveMedidorFields(p, dt);
      const medidorTxt = [marca !== '—' ? marca : '', numero !== '—' ? `N° ${numero}` : ''].filter(Boolean).join(' • ') || '—';
      const tensionTxt = cleanTechnicalText(p.nivelTensionContrato || dt.nivelTensionContrato || p.nivelTension || dt.nivelTension || p.tensionNominal || dt.tensionNominal);
      const cargaTxt = cleanTechnicalText(p.potenciaContratada || dt.potenciaContratada || p.capacidadContratadaKva || dt.capacidadContratadaKva || p.cargaContratadaKva || dt.cargaContratadaKva);
      const tcStr = [tensionTxt !== '—' ? tensionTxt : '', cargaTxt !== '—' ? cargaTxt : ''].filter(Boolean).join(' / ') || '—';
      return [
        getElementCode(p, p.tipoElemento || 'PUNTO_SUMINISTRO'),
        cleanElementName(p.nombre, p.id, p.codigo),
        [p.empresaDistribuidora || dt.empresaDistribuidora, p.numeroContrato || dt.numeroContrato || p.nic || dt.nic].filter(hasRealValue).join(' • ') || '—',
        medidorTxt,
        tcStr
      ];
    }),
    [12, 24, 23, 21, 20]
  );

  pushInventoryBlock(
    'Transformadores de Potencia',
    ['ID', 'Nombre', 'Potencia / Conexión', 'Tensión Prim. / Sec.', 'Marca / Tipo', 'Alimentado Por'],
    sTrafos.map((tr) => {
      const dt = parseDt(tr.datosTecnicos);
      const potTxt = cleanTechnicalText(dt.kva || dt.capacidadKva || dt.potenciaKva || dt.potencia);
      const connTxt = cleanTechnicalText(dt.tipoConexion || dt.conexion);
      const vp = cleanTechnicalText(dt.voltajePrimario || dt.tensionPrimaria);
      const vs = cleanTechnicalText(dt.voltajeSecundario || dt.tensionSecundaria);
      return [
        getElementCode(tr, 'TRANSFORMADOR'),
        cleanElementName(tr.nombre, tr.id, tr.codigo),
        connTxt !== '—' ? `${potTxt} (${connTxt})` : potTxt,
        [vp !== '—' ? vp : '', vs !== '—' ? vs : ''].filter(Boolean).join(' / ') || '—',
        [dt.marca || dt.fabricante, dt.tipo || dt.sistemaEnfriamiento].filter(hasRealValue).map((x) => cleanTechnicalText(x)).join(' • ') || '—',
        cleanTechnicalText(resolveElementParentDisplay(tr, todosElementosJerarquia))
      ];
    }),
    [11, 20, 17, 17, 17, 18]
  );

  pushInventoryBlock(
    'Grupos Electrógenos / Generadores',
    ['ID', 'Nombre', 'Potencia / Voltaje', 'Interruptor / Combustible', 'Alimenta A'],
    sGen.map((g) => {
      const dt = parseDt(g.datosTecnicos);
      const volt = cleanTechnicalText(dt.voltajeGeneracion || dt.voltaje);
      const pot = cleanTechnicalText(dt.kva || dt.potenciaKva);
      return [
        getElementCode(g, 'GENERADOR'),
        cleanElementName(g.nombre, g.id, g.codigo),
        volt !== '—' ? `${pot} (${volt})` : pot,
        `${cleanTechnicalText([dt.interruptorMarca, dt.interruptorAmp || dt.amperaje].filter(Boolean).join(' '))} • ${cleanTechnicalText(dt.combustible || dt.tipoCombustible, 'Diésel')}`,
        cleanTechnicalText(resolveElementAlimentaADisplay(g, todosElementosJerarquia)?.text || g.alimentaA || dt.alimentaA)
      ];
    }),
    [12, 22, 20, 24, 22]
  );

  pushInventoryBlock(
    'Unidades de Transferencia (ATS / MTS)',
    ['ID', 'Nombre', 'Tipo / Modelo', 'Capacidad / Tensión', 'Fuentes Vinculadas', 'Alimenta A'],
    sTransfer.map((tr) => {
      const dt = parseDt(tr.datosTecnicos);
      const alimenta = cleanTechnicalText(
        resolveElementAlimentaADisplay(tr, todosElementosJerarquia)?.text || tr.alimentaA || dt.alimentaA || dt.cargasAlimentadas
      );
      return [
        getElementCode(tr, 'TRANSFER'),
        cleanElementName(tr.nombre, tr.id, tr.codigo),
        [dt.tipoTransferencia || dt.tipoTransferenciaOperativa, dt.modelo || dt.controladorAts].filter(hasRealValue).map((x) => cleanTechnicalText(x)).join(' • ') || 'ATS/MTS',
        `${cleanTechnicalText(dt.capacidadAmperios || dt.amperajeNominal || dt.amperaje)} (${cleanTechnicalText(dt.tensionNominal)})`,
        cleanTechnicalText(resolveElementParentDisplay(tr, todosElementosJerarquia)),
        alimenta
      ];
    }),
    [10, 18, 18, 18, 18, 18]
  );

  pushInventoryBlock(
    'Tableros Eléctricos',
    ['ID', 'Nombre', 'Polos / Tensión', 'Interruptor Principal', 'Potencia Medida', 'Alimentado Por'],
    sTableros.map((tab) => {
      const dt = parseDt(tab.datosTecnicos);
      const bp = tab.breakerPrincipal || dt.breakerPrincipal || {};
      const est = calcularPotenciaEstimadaTablero(tab);
      return [
        getElementCode(tab, 'TABLERO'),
        cleanElementName(tab.nombre, tab.id, tab.codigo),
        `${dt.maxPoles || tab.maxPoles || '—'}P • ${cleanTechnicalText(dt.voltajeAcometida || dt.tensionNominal || tab.tensionNominal, '208Y/120V')}`,
        cleanTechnicalText([bp.marca, bp.tipo, bp.amp].filter(Boolean).join(' ')) !== '—'
          ? cleanTechnicalText([bp.marca, bp.tipo, bp.amp].filter(Boolean).join(' '))
          : cleanTechnicalText(dt.amperajeNominal || dt.interruptorPrincipal),
        est?.texto || 'Sin medición',
        cleanTechnicalText(resolveElementParentDisplay(tab, todosElementosJerarquia))
      ];
    }),
    [11, 21, 18, 18, 13, 19]
  );

  pushInventoryBlock(
    'Bancos de Condensadores',
    ['ID', 'Nombre', 'Capacidad (kVAR)', 'Tipo / Pasos', 'Tensión', 'Alimentado Por'],
    sBancos.map((b) => {
      const dt = parseDt(b.datosTecnicos);
      return [
        getElementCode(b, 'BANCO_CONDENSADOR'),
        cleanElementName(b.nombre, b.id, b.codigo),
        cleanTechnicalText(dt.potenciaReactivaTotal || dt.kvarTotal),
        `${cleanTechnicalText(dt.tipoCompensacion, 'Automático')}${dt.numPasos ? ` (${dt.numPasos} pasos)` : ''}`,
        cleanTechnicalText(dt.tensionNominal || dt.tensionCondensador),
        cleanTechnicalText(resolveElementParentDisplay(b, todosElementosJerarquia))
      ];
    }),
    [12, 22, 16, 18, 14, 18]
  );

  pushInventoryBlock(
    'Centros de Control de Motores (CCM)',
    ['ID', 'Nombre', 'Ubicación / Planta', 'Fabricante / NEMA', 'Tensión / Bus'],
    sCcm.map((c) => {
      const params = c.parametrosElectricos || {};
      return [
        getElementCode(c, 'CCM'),
        cleanElementName(c.nombre, c.id, c.codigo),
        cleanTechnicalText(resolveElementUbicacionDisplay(c) || c.plantaInstalacion),
        [c.fabricanteMarca, c.gradoNemaIp].filter(hasRealValue).join(' • ') || '—',
        `${cleanTechnicalText(params.tensionPrincipal?.medido || params.tensionNominal || c.tensionOperativa)} / ${cleanTechnicalText(params.busPrincipal?.medido || c.capacidadBarraAmperios)}`
      ];
    }),
    [12, 22, 22, 22, 22]
  );

  pushInventoryBlock(
    'Inspecciones Técnicas y Equipos Auxiliares',
    ['ID', 'Nombre', 'Tipo Formal', 'Ubicación'],
    [...sSubest, ...sOtros].map((el) => [
      getElementCode(el, el.tipoElemento || 'OTRO'),
      cleanElementName(el.nombre, el.id, el.codigo),
      getFormalTypeLabel(el.tipoElemento),
      cleanTechnicalText(resolveElementUbicacionDisplay(el))
    ]),
    [14, 30, 28, 28]
  );

  const censosConCarga = (Array.isArray(proyecto?.censosCarga) ? proyecto.censosCarga : [])
    .filter((c) => !c?.deletedAt)
    .map((c) => {
      const calc = c.resumenCalculado && typeof c.resumenCalculado === 'object' ? c.resumenCalculado : calcularCensoCarga(c);
      return { censo: c, calc };
    })
    .filter(({ censo, calc }) => {
      const itemsCount = Array.isArray(censo.items) ? censo.items.length : 0;
      return (Number(calc?.totalKw) || 0) > 0 || itemsCount > 0;
    });

  if (censosConCarga.length > 0) {
    bodyChildren.push(makeHeading2(`2.${invSubIdx} Resumen de Censo de Carga Eléctrica`));
    const censoTable = buildDataTable(
      ['Área / Censo', 'Carga Instalada (kW)', 'Consumo Diario (kWh/día)', 'Consumo Mensual (kWh/mes)', 'kVA por Censo', 'kVA a Contratar'],
      censosConCarga.map(({ censo, calc }) => [
        censo.nombre || 'Censo Principal',
        `${calc.totalKw ?? 0} kW`,
        `${calc.totalKwhDia ?? 0}`,
        `${calc.totalKwhMes ?? 0}`,
        `${calc.kvaPorCenso ?? calc.totalKva ?? 0} kVA`,
        `${calc.kvaAContratar ?? 0} kVA`
      ]),
      [25, 15, 16, 16, 14, 14]
    );
    if (censoTable) bodyChildren.push(censoTable);
  }

  // ==================== SECCIÓN 3: PLANO UNIFILAR (LANDSCAPE) ====================
  const landscapeChildren = [makeHeading1('3. Diagrama Unifilar General (Plano IE-01)')];

  if (diagramImg) {
    // Máximo aprovechamiento en Carta Horizontal (~9.5in × 5.9in = 912 × 566 px a 96dpi)
    const fitted = fitDimensions(diagramImg.width, diagramImg.height, 912, 566);
    landscapeChildren.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 60, after: 100 },
        children: [
          new ImageRun({
            data: diagramImg.data,
            transformation: { width: fitted.width, height: fitted.height },
            type: diagramImg.type
          })
        ]
      })
    );
  } else {
    landscapeChildren.push(
      new Paragraph({
        spacing: { before: 120, after: 180 },
        children: [
          new TextRun({
            text: 'No se encontró una vista SVG activa del diagrama unifilar al momento de la exportación.',
            font: FONT_FAMILY,
            size: 20,
            italics: true,
            color: COLORS.MUTED
          })
        ]
      })
    );
  }

  const cajetinTable = buildDataTable(
    ['Empresa / Cliente', 'Proyecto', 'Plano', 'Fecha de Emisión', 'Escala'],
    [[companyName, projectName, 'IE-01 — Diagrama Unifilar General', cleanVal(fechaEmision), 'S/E (Esquemático)']],
    [25, 27, 22, 14, 12]
  );
  if (cajetinTable) landscapeChildren.push(cajetinTable);

  // Hojas horizontales adicionales por rama independiente cuando hay >12 equipos y >=2 ramas
  branchDiagrams.forEach((bd) => {
    landscapeChildren.push(new Paragraph({ children: [new PageBreak()] }));
    landscapeChildren.push(makeHeading2(bd.title));
    const fittedB = fitDimensions(bd.img.width, bd.img.height, 912, 550);
    landscapeChildren.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 60, after: 100 },
        children: [
          new ImageRun({
            data: bd.img.data,
            transformation: { width: fittedB.width, height: fittedB.height },
            type: bd.img.type
          })
        ]
      })
    );
    const branchCajetin = buildDataTable(
      ['Empresa / Cliente', 'Proyecto', 'Plano', 'Fecha de Emisión', 'Escala'],
      [[companyName, projectName, bd.title, cleanVal(fechaEmision), 'Zoom por Rama']],
      [25, 27, 22, 14, 12]
    );
    if (branchCajetin) landscapeChildren.push(branchCajetin);
  });

  // ==================== SECCIÓN 4: CIERRE Y ANEXO A (PORTRAIT) ====================
  const closingChildren = [];

  closingChildren.push(makeHeading2('3.1 Matriz de Jerarquía y Alimentación Eléctrica'));
  if (sDiagram.length > 0) {
    const jerTable = buildDataTable(
      ['ID', 'Equipo', 'Tipo', 'Alimentado Por', 'Ubicación'],
      sDiagram.map((el) => [
        getElementCode(el, el.tipoElemento),
        cleanElementName(el.nombre, el.id, el.codigo),
        getFormalTypeLabel(el.tipoElemento),
        cleanTechnicalText(resolveElementParentDisplay(el, todosElementosJerarquia), 'Fuente Primaria / Sin padre'),
        cleanTechnicalText(resolveElementUbicacionDisplay(el))
      ]),
      [11, 24, 21, 24, 20]
    );
    if (jerTable) closingChildren.push(jerTable);
  }

  closingChildren.push(makeHeading1('4. Diagnóstico de Hallazgos y Sistema de Puesta a Tierra (SPT)'));
  const sevOrder = { ALTA: 0, CRITICA: 0, MEDIA: 1, INFO: 2 };
  const sortedFindings = [...auditFindings].sort(
    (a, b) => (sevOrder[a.severidad] ?? 9) - (sevOrder[b.severidad] ?? 9)
  );

  closingChildren.push(makeHeading2('4.1 Registro de Hallazgos Técnicos'));
  if (sortedFindings.length > 0) {
    const findingsTable = buildDataTable(
      ['Severidad', 'Equipo / ID', 'Categoría', 'Hallazgo y Detalle Técnico'],
      sortedFindings.map((f) => {
        const isHigh = f.severidad === 'ALTA' || f.severidad === 'CRITICA';
        const isMed = f.severidad === 'MEDIA';
        return [
          {
            __cell: true,
            text: f.severidad || 'INFO',
            bold: true,
            align: AlignmentType.CENTER,
            color: isHigh ? COLORS.SEV_HIGH_FG : (isMed ? COLORS.SEV_MED_FG : COLORS.SEV_INFO_FG),
            bg: isHigh ? COLORS.SEV_HIGH_BG : (isMed ? COLORS.SEV_MED_BG : COLORS.SEV_INFO_BG)
          },
          `${f.equipo} [${f.codigo}]`,
          f.categoria || 'General',
          cleanTechnicalText(f.descripcion || f.recomendacion)
        ];
      }),
      [13, 25, 18, 44]
    );
    if (findingsTable) closingChildren.push(findingsTable);
  } else {
    closingChildren.push(
      new Paragraph({
        spacing: { after: 120 },
        children: [
          new TextRun({
            text: 'No se detectaron hallazgos críticos o no conformidades relevantes en la vista filtrada.',
            font: FONT_FAMILY,
            size: 20,
            color: COLORS.TEXT
          })
        ]
      })
    );
  }

  closingChildren.push(makeHeading2('4.2 Consolidado de Puesta a Tierra (SPT)'));
  const sortedSpt = [...sptConsolidatedRows].sort((a, b) =>
    compareElementCodeNatural({ codigo: a.codigo, id: a.id }, { codigo: b.codigo, id: b.id })
  );
  if (sortedSpt.length > 0) {
    const sptTable = buildDataTable(
      ['ID', 'Equipo', 'Tipo', 'Ubicación', 'Calibre / Ω', 'Estado / Observación SPT'],
      sortedSpt.map((r) => [
        r.codigo,
        r.equipo,
        r.tipo,
        cleanTechnicalText(r.ubicacion),
        cleanTechnicalText(r.calibre),
        cleanTechnicalText(r.estadoObs)
      ]),
      [11, 21, 15, 17, 13, 23]
    );
    if (sptTable) closingChildren.push(sptTable);
  } else {
    closingChildren.push(
      new Paragraph({
        spacing: { after: 120 },
        children: [
          new TextRun({
            text: 'Sin registros específicos de puesta a tierra en los equipos evaluados.',
            font: FONT_FAMILY,
            size: 20,
            italics: true,
            color: COLORS.MUTED
          })
        ]
      })
    );
  }

  // 5. Observaciones de Campo y Plan de Recomendaciones
  closingChildren.push(makeHeading1('5. Observaciones de Campo y Plan de Recomendaciones'));
  closingChildren.push(makeHeading2('5.1 Observaciones Registradas en Campo'));
  const realObservations = conclusionSummaryItems
    .filter((it) => !isEmptyObservation(it.observacion))
    .sort((a, b) => compareElementCodeNatural({ codigo: a.codigo, id: a.id }, { codigo: b.codigo, id: b.id }));

  if (realObservations.length > 0) {
    const obsTable = buildDataTable(
      ['ID', 'Equipo', 'Categoría', 'Observación del Inspector'],
      realObservations.map((it) => [
        it.codigo,
        it.nombre,
        getFormalTypeLabel(it.categoria),
        cleanTechnicalText(it.observacion)
      ]),
      [12, 24, 20, 44]
    );
    if (obsTable) closingChildren.push(obsTable);
  } else {
    closingChildren.push(
      new Paragraph({
        spacing: { after: 120 },
        children: [
          new TextRun({
            text: 'No se registraron observaciones o anomalías adicionales por el inspector durante el levantamiento en campo.',
            font: FONT_FAMILY,
            size: 20,
            color: COLORS.TEXT
          })
        ]
      })
    );
  }

  closingChildren.push(makeHeading2('5.2 Recomendaciones de Ingeniería'));
  if (activeRecommendations.length > 0) {
    const recTable = buildDataTable(
      ['#', 'Prioridad', 'Área / Equipo', 'Recomendación Técnica'],
      activeRecommendations.map((r, idx) => {
        const prio = r.prioridad || (idx === 0 && hallazgosCount > 0 ? 'ALTA' : 'MEDIA');
        return [
          { __cell: true, text: String(idx + 1), bold: true, align: AlignmentType.CENTER },
          {
            __cell: true,
            text: prio,
            bold: true,
            align: AlignmentType.CENTER,
            color: prio === 'ALTA' ? COLORS.SEV_HIGH_FG : COLORS.SEV_MED_FG,
            bg: prio === 'ALTA' ? COLORS.SEV_HIGH_BG : COLORS.SEV_MED_BG
          },
          r.area || 'General',
          cleanTechnicalText(r.recomendacion)
        ];
      }),
      [7, 13, 28, 52]
    );
    if (recTable) closingChildren.push(recTable);
  }

  // 6. Validación y Aprobación de Ingeniería
  closingChildren.push(makeHeading1('6. Validación y Aprobación de Ingeniería'));
  closingChildren.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      layout: TableLayoutType.FIXED,
      borders: THIN_BORDERS,
      rows: [
        new TableRow({
          tableHeader: true,
          cantSplit: true,
          children: [
            makeCell('POR LA FIRMA DE INGENIERÍA (SELECTRIC)', { bold: true, color: COLORS.BG_WHITE, bg: COLORS.PRIMARY, size: 18, widthPct: 50, align: AlignmentType.CENTER }),
            makeCell(`POR EL CLIENTE (${companyName.toUpperCase()})`, { bold: true, color: COLORS.BG_WHITE, bg: COLORS.PRIMARY, size: 18, widthPct: 50, align: AlignmentType.CENTER })
          ]
        }),
        new TableRow({
          cantSplit: true,
          children: [
            makeCell('', {
              widthPct: 50,
              children: [
                new Paragraph({ spacing: { before: 700, after: 40 }, alignment: AlignmentType.CENTER, children: [new TextRun({ text: '________________________________________', font: FONT_FAMILY, size: 18, color: COLORS.SLATE })] }),
                new Paragraph({ spacing: { after: 20 }, alignment: AlignmentType.CENTER, children: [new TextRun({ text: cleanVal(responsableNombre), font: FONT_FAMILY, size: 19, bold: true, color: COLORS.PRIMARY })] }),
                new Paragraph({ spacing: { after: 40 }, alignment: AlignmentType.CENTER, children: [new TextRun({ text: 'Ingeniero Responsable / Inspector', font: FONT_FAMILY, size: 17, color: COLORS.MUTED })] })
              ]
            }),
            makeCell('', {
              widthPct: 50,
              children: [
                new Paragraph({ spacing: { before: 700, after: 40 }, alignment: AlignmentType.CENTER, children: [new TextRun({ text: '________________________________________', font: FONT_FAMILY, size: 18, color: COLORS.SLATE })] }),
                new Paragraph({ spacing: { after: 20 }, alignment: AlignmentType.CENTER, children: [new TextRun({ text: 'Representante Autorizado / Cliente', font: FONT_FAMILY, size: 19, bold: true, color: COLORS.PRIMARY })] }),
                new Paragraph({ spacing: { after: 40 }, alignment: AlignmentType.CENTER, children: [new TextRun({ text: `Fecha de Recepción: ____ / ____ / ${currentYear || new Date().getFullYear()}`, font: FONT_FAMILY, size: 17, color: COLORS.MUTED })] })
              ]
            })
          ]
        })
      ]
    })
  );

  // ==================== ANEXO A: PLANILLAS TÉCNICAS COMPLETAS ====================
  if (orderedEquipments.length > 0) {
    closingChildren.push(new Paragraph({ children: [new PageBreak()] }));
    closingChildren.push(makeHeading1('Anexo A — Planillas Técnicas Completas por Equipo'));

    const figCounterRef = { value: 1 };
    orderedEquipments.forEach((item, idx) => {
      const photoObj = photoMap.get(String(item.id)) || null;
      buildPlanillaAnexoItem(closingChildren, item, idx, todosElementosJerarquia, photoObj, figCounterRef);
    });
  }

  // ==================== ARMAR DOCUMENTO OPENXML (.docx) ====================
  const LETTER_W = convertInchesToTwip(8.5);
  const LETTER_H = convertInchesToTwip(11);
  const PORTRAIT_MARGINS = {
    top: convertInchesToTwip(0.75),
    bottom: convertInchesToTwip(0.75),
    left: convertInchesToTwip(0.7),
    right: convertInchesToTwip(0.7)
  };
  const LANDSCAPE_MARGINS = {
    top: convertInchesToTwip(0.6),
    bottom: convertInchesToTwip(0.6),
    left: convertInchesToTwip(0.65),
    right: convertInchesToTwip(0.65)
  };

  const doc = new Document({
    creator: 'Selectric Engineering App',
    title: coverTitle || `Informe Técnico - ${projectName}`,
    description: `Informe Técnico de Ingeniería Eléctrica — ${companyName} / ${projectName}`,
    features: { updateFields: true },
    styles: {
      default: {
        document: {
          run: {
            font: FONT_FAMILY,
            size: 20,
            color: COLORS.TEXT
          },
          paragraph: {
            spacing: { after: 100, line: 264 }
          }
        },
        heading1: {
          run: {
            font: FONT_FAMILY,
            size: 28,
            bold: true,
            color: COLORS.PRIMARY
          },
          paragraph: {
            keepNext: true,
            spacing: { before: 240, after: 120 }
          }
        },
        heading2: {
          run: {
            font: FONT_FAMILY,
            size: 23,
            bold: true,
            color: COLORS.PRIMARY
          },
          paragraph: {
            keepNext: true,
            spacing: { before: 180, after: 90 }
          }
        },
        heading3: {
          run: {
            font: FONT_FAMILY,
            size: 20,
            bold: true,
            color: COLORS.ACCENT
          },
          paragraph: {
            keepNext: true,
            spacing: { before: 140, after: 70 }
          }
        }
      }
    },
    sections: [
      {
        properties: {
          titlePage: true,
          page: {
            size: { width: LETTER_W, height: LETTER_H, orientation: PageOrientation.PORTRAIT },
            margin: {
              top: convertInchesToTwip(0.9),
              bottom: convertInchesToTwip(0.9),
              left: convertInchesToTwip(0.85),
              right: convertInchesToTwip(0.85)
            }
          }
        },
        headers: { first: new Header({ children: [] }) },
        footers: { first: new Footer({ children: [] }) },
        children: coverChildren
      },
      {
        properties: {
          page: {
            size: { width: LETTER_W, height: LETTER_H, orientation: PageOrientation.PORTRAIT },
            margin: PORTRAIT_MARGINS
          }
        },
        headers: { default: sharedHeader },
        footers: { default: sharedFooter },
        children: bodyChildren
      },
      {
        properties: {
          page: {
            size: { width: LETTER_W, height: LETTER_H, orientation: PageOrientation.LANDSCAPE },
            margin: LANDSCAPE_MARGINS
          }
        },
        headers: { default: sharedHeader },
        footers: { default: sharedFooter },
        children: landscapeChildren
      },
      {
        properties: {
          page: {
            size: { width: LETTER_W, height: LETTER_H, orientation: PageOrientation.PORTRAIT },
            margin: PORTRAIT_MARGINS
          }
        },
        headers: { default: sharedHeader },
        footers: { default: sharedFooter },
        children: closingChildren
      }
    ]
  });

  const blob = await Packer.toBlob(doc);
  if (!blob || blob.size === 0) {
    throw new Error('No se pudo generar el archivo Word (.docx).');
  }

  const cleanProj = String(proyecto?.nombre || 'Informe_Selectric')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 40);
  const fechaFile = new Date().toISOString().slice(0, 10);
  const fileName = `Informe_${cleanProj}_${fechaFile}.docx`;

  const downloadUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = downloadUrl;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(downloadUrl), 1500);

  return { ok: true, fileName, size: blob.size };
}
