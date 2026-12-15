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
import { esTransformadorDePotencia } from './calculoTransformador';
import { calcularCensoCarga } from './calculoCensoCarga';
import { calcularResumenInspeccion, normalizeInspeccionTipo, getInspeccionConfig } from './inspeccionesConfig';
import { getCleanImageUrl } from './imageUtils';
import { API_BASE_URL } from './api';

const COLORS = {
  PRIMARY: '0F2942',
  ACCENT: 'B45309',
  SLATE: '475569',
  TEXT: '1E293B',
  MUTED: '64748B',
  BG_ICE: 'F4F6F9',
  BG_WHITE: 'FFFFFF',
  BORDER: 'CBD5E1',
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
  VARIADOR_FRECUENCIA: 'Variador de Frecuencia (VFD)',
  CCM: 'Centro de Control de Motores (CCM)',
  SUBESTACION: 'Inspección Ambiental / Física',
  AMBIENTAL_FISICA: 'Inspección Ambiental / Física',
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

function parseJsonSafe(raw) {
  if (!raw) return {};
  if (typeof raw === 'string') {
    try {
      const p = JSON.parse(raw);
      return p && typeof p === 'object' ? p : {};
    } catch {
      return {};
    }
  }
  return typeof raw === 'object' ? raw : {};
}

/**
 * Aplana 1 nivel de datosTecnicos.datosTecnicos para recuperar campos reales
 * como tensionNominal o nivelHermeticidad sin bucles recursivos.
 */
export function flattenDatosTecnicos(rawDt) {
  const dt = parseJsonSafe(rawDt);
  const nested = dt.datosTecnicos && typeof dt.datosTecnicos === 'object' ? dt.datosTecnicos : {};
  const merged = { ...nested };
  Object.entries(dt).forEach(([k, v]) => {
    if (k === 'datosTecnicos') return;
    if (v !== undefined && v !== null && v !== '') {
      merged[k] = v;
    } else if (!(k in merged)) {
      merged[k] = v;
    }
  });
  return merged;
}

export function cleanTechnicalText(val, fallback = '—') {
  if (val === undefined || val === null) return fallback;
  let s = String(val).trim();
  if (!s) return fallback;

  if (/^(?:n\/?a|null|undefined|s\/i|-|—)(?:\s*[•/|,\-]?\s*(?:n\/?a|null|undefined|s\/i|-|—))*$/i.test(s)) {
    return fallback;
  }

  s = s
    .replace(/\b(?:N\/A|NA)\b/gi, '')
    .replace(/(?:^[\s\-—•/|]+|[\s\-—•/|]+$)/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (!s) return fallback;

  const upper = s.toUpperCase();
  if (ENUM_FORMAL_MAP[upper]) return ENUM_FORMAL_MAP[upper];

  Object.entries(ENUM_FORMAL_MAP).forEach(([k, v]) => {
    const rx = new RegExp(`\\b${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi');
    s = s.replace(rx, v);
  });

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

function hasRealMeasurementVal(val) {
  const s = cleanTechnicalText(val, '');
  if (!s) return false;
  return !/^0+(?:[.,]0+)?(?:\s*[vVaA])?$/.test(s);
}

function isEmptyObservation(obs) {
  const clean = cleanTechnicalText(obs, '');
  if (!clean) return true;
  return /^(ninguna|ninguno|sin observaciones|sin novedad|no aplica|no posee|sin comentarios)\.?$/i.test(clean);
}

export function compareElementCodeNatural(a, b) {
  const codeA = typeof a === 'string' ? a : (getElementCode(a, a?.tipoElemento || 'OTRO') || '');
  const codeB = typeof b === 'string' ? b : (getElementCode(b, b?.tipoElemento || 'OTRO') || '');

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

const COMPACT_MARGIN = { top: 45, bottom: 45, left: 75, right: 75 };
const STANDARD_MARGIN = { top: 75, bottom: 75, left: 100, right: 100 };

function makeCell(text, {
  bold = false,
  italics = false,
  color = COLORS.TEXT,
  bg = null,
  size = 17,
  align = AlignmentType.LEFT,
  widthPct = null,
  colSpan = 1,
  rowSpan = 1,
  vAlign = VerticalAlign.CENTER,
  keepNext = false,
  margins = STANDARD_MARGIN,
  children = null
} = {}) {
  const cellChildren = children || [
    new Paragraph({
      alignment: align,
      keepNext,
      spacing: { before: 0, after: 0, line: 220 },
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
    margins,
    verticalAlign: vAlign
  };

  if (colSpan > 1) cellConfig.columnSpan = colSpan;
  if (rowSpan > 1) cellConfig.rowSpan = rowSpan;
  if (widthPct !== null) {
    cellConfig.width = { size: widthPct, type: WidthType.PERCENTAGE };
  }
  if (bg) {
    cellConfig.shading = { type: ShadingType.CLEAR, color: 'auto', fill: bg };
  }

  return new TableCell(cellConfig);
}

function buildDataTable(headers = [], rows = [], colWidthsPct = null, opts = {}) {
  if (!rows || rows.length === 0) return null;
  const keepAllNext = Boolean(opts.keepAllNext);
  const keepLastRowNext = Boolean(opts.keepLastRowNext);
  const margins = opts.compact ? COMPACT_MARGIN : STANDARD_MARGIN;
  const headerSize = opts.headerSize || (opts.compact ? 16 : 18);
  const bodySize = opts.bodySize || (opts.compact ? 15 : 17);

  const headerRow = new TableRow({
    tableHeader: true,
    cantSplit: true,
    children: headers.map((h, i) =>
      makeCell(h, {
        bold: true,
        color: COLORS.BG_WHITE,
        bg: COLORS.PRIMARY,
        size: headerSize,
        keepNext: keepAllNext,
        margins,
        widthPct: colWidthsPct ? colWidthsPct[i] : null
      })
    )
  });

  const dataRows = rows.map((row, rIdx) => {
    const isLast = rIdx === rows.length - 1;
    const rowKeepNext = keepAllNext && (!isLast || keepLastRowNext);
    const defaultBg = rIdx % 2 === 1 ? COLORS.BG_ICE : COLORS.BG_WHITE;
    return new TableRow({
      cantSplit: true,
      children: row.map((cellVal, cIdx) => {
        if (cellVal && typeof cellVal === 'object' && cellVal.__cell) {
          return makeCell(cellVal.text, {
            bold: Boolean(cellVal.bold),
            color: cellVal.color || COLORS.TEXT,
            bg: cellVal.bg || defaultBg,
            size: cellVal.size || bodySize,
            align: cellVal.align || AlignmentType.LEFT,
            keepNext: rowKeepNext,
            margins,
            widthPct: colWidthsPct ? colWidthsPct[cIdx] : null
          });
        }
        return makeCell(cellVal ?? '—', {
          color: COLORS.TEXT,
          bg: defaultBg,
          size: bodySize,
          keepNext: rowKeepNext,
          margins,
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
    spacing: { before: 240, after: 110 },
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

function makeHeading2(text, opts = {}) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2,
    keepNext: true,
    pageBreakBefore: Boolean(opts.pageBreakBefore),
    spacing: { before: opts.pageBreakBefore ? 60 : 180, after: 80 },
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
    spacing: { before: 120, after: 60 },
    children: [
      new TextRun({
        text,
        font: FONT_FAMILY,
        size: 19,
        bold: true,
        color: COLORS.ACCENT
      })
    ]
  });
}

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
                width: { size: 70, type: WidthType.PERCENTAGE },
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
                        text: companyName === projectName ? companyName : `${companyName} • ${projectName}`,
                        font: FONT_FAMILY,
                        size: 15,
                        color: COLORS.SLATE
                      })
                    ]
                  })
                ]
              }),
              new TableCell({
                width: { size: 30, type: WidthType.PERCENTAGE },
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
                        text: `Memoria Técnica de Ingeniería Eléctrica — ${projectName}`,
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

function buildSectionBannerRow(title, colSpan = 4, keepNext = false) {
  return new TableRow({
    cantSplit: true,
    children: [
      makeCell(title, {
        bold: true,
        color: COLORS.BG_WHITE,
        bg: COLORS.PRIMARY,
        size: 16,
        colSpan,
        keepNext,
        margins: COMPACT_MARGIN
      })
    ]
  });
}

function buildKeyValueBlockTable(sectionTitle, pairs, opts = {}) {
  if (!pairs || pairs.length === 0) return null;
  const keepAllNext = Boolean(opts.keepAllNext);
  const keepLastNext = Boolean(opts.keepLastNext);
  const rows = [];
  if (sectionTitle) {
    rows.push(buildSectionBannerRow(sectionTitle, 4, keepAllNext));
  }
  const pairRowsCount = Math.ceil(pairs.length / 2);
  for (let i = 0; i < pairs.length; i += 2) {
    const rowIdx = Math.floor(i / 2);
    const isLast = rowIdx === pairRowsCount - 1;
    const rowKeepNext = keepAllNext && (!isLast || keepLastNext);
    const left = pairs[i];
    const right = pairs[i + 1] || null;
    rows.push(
      new TableRow({
        cantSplit: true,
        children: [
          makeCell(left[0], { bold: true, color: COLORS.PRIMARY, bg: COLORS.BG_ICE, size: 15, widthPct: 22, keepNext: rowKeepNext, margins: COMPACT_MARGIN }),
          makeCell(cleanTechnicalText(left[1]), { color: COLORS.TEXT, bg: COLORS.BG_WHITE, size: 15, widthPct: 28, keepNext: rowKeepNext, margins: COMPACT_MARGIN }),
          makeCell(right ? right[0] : '', { bold: true, color: COLORS.PRIMARY, bg: COLORS.BG_ICE, size: 15, widthPct: 22, keepNext: rowKeepNext, margins: COMPACT_MARGIN }),
          makeCell(right ? cleanTechnicalText(right[1]) : '', { color: COLORS.TEXT, bg: COLORS.BG_WHITE, size: 15, widthPct: 28, keepNext: rowKeepNext, margins: COMPACT_MARGIN })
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

function filterNonEmptyPairs(essentialPairs = [], optionalPairs = []) {
  const result = [...essentialPairs];
  optionalPairs.forEach(([label, val]) => {
    if (hasRealValue(val)) result.push([label, val]);
  });
  return result;
}

function resolveMedidorFields(item, dt) {
  let marca = cleanTechnicalText(
    item?.marcaModeloMedidor || dt?.marcaModeloMedidor || item?.marcaMedidor || dt?.marcaMedidor,
    ''
  );
  let numero = cleanTechnicalText(
    item?.numeroSerieAno || dt?.numeroSerieAno || item?.serialMedicion || dt?.serialMedicion || item?.numeroMedidor || dt?.numeroMedidor || item?.serialMedidor || dt?.serialMedidor,
    ''
  );

  // Fallback limpio si están vacíos pero item.nombre contiene marca/número (ej. "MEDIDOR ELSTER 547625")
  if ((!marca || !numero) && item?.nombre) {
    const cleanName = String(item.nombre).replace(/^MEDIDOR\s+/i, '').trim();
    const m = cleanName.match(/^([A-ZÁÉÍÓÚÑa-z]+(?:\s+[A-ZÁÉÍÓÚÑa-z]+)?)\s+(\d[\d\-A-Za-z]*)$/);
    if (m) {
      if (!marca) marca = m[1].trim();
      if (!numero) numero = m[2].trim();
    } else if (!numero) {
      const numMatch = cleanName.match(/\b(\d{4,})\b/);
      if (numMatch) numero = numMatch[1];
    }
  }

  return {
    marca: marca || '—',
    numero: numero || '—'
  };
}

function formatCircuitLoadLabel(c) {
  if (!c) return 'RESERVA';
  const list = Array.isArray(c.elementosConectados) && c.elementosConectados.length > 0
    ? c.elementosConectados
    : (Array.isArray(c.destinos) ? c.destinos : []);
  let baseName = '';
  if (list.length > 0) {
    const names = list
      .map((d) => cleanTechnicalText(d?.nombre || d?.codigo || d?.equipo || d?.descripcion, ''))
      .filter(Boolean);
    if (names.length > 0) baseName = names.join(' + ');
  }
  if (!baseName) {
    baseName = cleanTechnicalText(c.equipo || c.descripcion, 'RESERVA');
  }
  const desc = cleanTechnicalText(c.ficha?.descripcion, '');
  const watts = parseFloat(c.ficha?.potenciaWatts || c.potenciaWatts || 0);
  const extraParts = [];
  if (desc && !baseName.toUpperCase().includes(desc.toUpperCase())) extraParts.push(desc);
  if (watts > 0) extraParts.push(`(${watts} W)`);
  return extraParts.length > 0 ? `${baseName} — ${extraParts.join(' ')}` : baseName;
}

function buildMedicionesRealTable(medicionesObj, keepNext = false) {
  if (!medicionesObj || typeof medicionesObj !== 'object') return null;
  const v = medicionesObj.voltajes || medicionesObj;
  const c = medicionesObj.corrientes || medicionesObj;

  const vPairs = [
    ['V L1-N (Va)', v.vL1N ?? v.vl1n ?? v.va],
    ['V L2-N (Vb)', v.vL2N ?? v.vl2n ?? v.vb],
    ['V L3-N (Vc)', v.vL3N ?? v.vl3n ?? v.vc],
    ['V L1-L2 (Vab)', v.vL1L2 ?? v.vl1l2 ?? v.vab],
    ['V L1-L3 (Vca)', v.vL1L3 ?? v.vl1l3 ?? v.vca],
    ['V L2-L3 (Vbc)', v.vL2L3 ?? v.vl2l3 ?? v.vbc],
    ['I L1 (IA)', c.iL1 ?? c.il1 ?? c.ia],
    ['I L2 (IB)', c.iL2 ?? c.il2 ?? c.ib],
    ['I L3 (IC)', c.iL3 ?? c.il3 ?? c.ic],
    ['I Neutro (IN)', c.iN ?? c.in],
    ['I Tierra (I PE)', c.iPe ?? c.ipe ?? c.it]
  ].filter(([, val]) => hasRealMeasurementVal(val));

  if (vPairs.length === 0) return null;
  return buildKeyValueBlockTable('MEDICIONES ELÉCTRICAS REGISTRADAS', vPairs, {
    keepAllNext: keepNext,
    keepLastNext: keepNext
  });
}

function buildSymmetricCircuitTable(item, dt) {
  const rawCircuits = Array.isArray(item?.circuits) ? item.circuits : (Array.isArray(dt?.circuits) ? dt.circuits : []);
  const maxPoles = Math.max(2, parseInt(dt.maxPoles || item.maxPoles || 24, 10) || 24);
  const rowsCount = Math.ceil(maxPoles / 2);

  const circuitByPole = new Map();
  rawCircuits.forEach((c) => {
    if (!c) return;
    const polesArr = Array.isArray(c.poles) && c.poles.length > 0
      ? c.poles.map((p) => parseInt(p, 10)).filter((n) => !isNaN(n) && n > 0).sort((a, b) => a - b)
      : (() => {
          const single = parseInt(String(c.posicionPolo || c.polo || '').match(/\d+/)?.[0] || '', 10);
          return !isNaN(single) && single > 0 ? [single] : [];
        })();

    if (polesArr.length === 0) return;
    const firstPole = polesArr[0];
    polesArr.forEach((p) => {
      circuitByPole.set(p, { circuit: c, span: polesArr.length, isStart: p === firstPole });
    });
  });

  const colWidths = [17, 7, 6, 5, 7, 5, 5, 7, 5, 6, 7, 17];
  const headers = ['EQUIPO ALIMENTADO', 'MARCA', 'TIPO', 'AMP.', 'COND.', 'POLO', 'POLO', 'COND.', 'AMP.', 'TIPO', 'MARCA', 'EQUIPO ALIMENTADO'];

  const headerRow = new TableRow({
    tableHeader: true,
    cantSplit: true,
    children: headers.map((h, i) =>
      makeCell(h, {
        bold: true,
        color: COLORS.BG_WHITE,
        bg: COLORS.PRIMARY,
        size: 13,
        align: i === 5 || i === 6 ? AlignmentType.CENTER : AlignmentType.LEFT,
        margins: { top: 35, bottom: 35, left: 40, right: 40 },
        widthPct: colWidths[i]
      })
    )
  });

  const bodyRows = [];
  for (let r = 0; r < rowsCount; r++) {
    const leftPole = r * 2 + 1;
    const rightPole = r * 2 + 2;
    const leftEntry = circuitByPole.get(leftPole);
    const rightEntry = rightPole <= maxPoles ? circuitByPole.get(rightPole) : null;
    const rowBg = r % 2 === 1 ? COLORS.BG_ICE : COLORS.BG_WHITE;

    const cells = [];

    if (leftEntry && !leftEntry.isStart) {
      cells.push(makeCell(String(leftPole), { bold: true, align: AlignmentType.CENTER, bg: COLORS.BG_ICE, size: 14, margins: { top: 30, bottom: 30, left: 35, right: 35 }, widthPct: colWidths[5] }));
    } else {
      const c = leftEntry?.circuit || null;
      const span = leftEntry?.span || 1;
      const load = c ? formatCircuitLoadLabel(c) : 'DISPONIBLE';
      const isFree = load === 'RESERVA' || load === 'DISPONIBLE';
      const fg = isFree ? COLORS.MUTED : COLORS.TEXT;
      cells.push(makeCell(load, { color: fg, italics: isFree, bg: rowBg, size: 14, rowSpan: span, margins: { top: 30, bottom: 30, left: 40, right: 40 }, widthPct: colWidths[0] }));
      cells.push(makeCell(cleanVal(c?.breaker?.marca), { color: fg, bg: rowBg, size: 13, rowSpan: span, margins: { top: 30, bottom: 30, left: 30, right: 30 }, widthPct: colWidths[1] }));
      cells.push(makeCell(cleanVal(c?.breaker?.tipo), { color: fg, bg: rowBg, size: 13, rowSpan: span, margins: { top: 30, bottom: 30, left: 30, right: 30 }, widthPct: colWidths[2] }));
      cells.push(makeCell(c?.breaker?.amp ? `${c.breaker.amp}A` : '—', { bold: Boolean(c?.breaker?.amp), color: fg, align: AlignmentType.CENTER, bg: rowBg, size: 14, rowSpan: span, margins: { top: 30, bottom: 30, left: 30, right: 30 }, widthPct: colWidths[3] }));
      cells.push(makeCell(cleanVal(c?.conductor || c?.calibre), { color: fg, bg: rowBg, size: 13, rowSpan: span, margins: { top: 30, bottom: 30, left: 30, right: 30 }, widthPct: colWidths[4] }));
      cells.push(makeCell(String(leftPole), { bold: true, color: COLORS.PRIMARY, align: AlignmentType.CENTER, bg: COLORS.BG_ICE, size: 14, margins: { top: 30, bottom: 30, left: 30, right: 30 }, widthPct: colWidths[5] }));
    }

    if (rightPole > maxPoles) {
      cells.push(makeCell('—', { align: AlignmentType.CENTER, bg: COLORS.BG_ICE, size: 14, margins: { top: 30, bottom: 30, left: 30, right: 30 }, widthPct: colWidths[6] }));
      cells.push(makeCell('', { bg: rowBg, size: 13, colSpan: 5, margins: { top: 30, bottom: 30, left: 30, right: 30 }, widthPct: 42 }));
    } else if (rightEntry && !rightEntry.isStart) {
      cells.push(makeCell(String(rightPole), { bold: true, align: AlignmentType.CENTER, bg: COLORS.BG_ICE, size: 14, margins: { top: 30, bottom: 30, left: 30, right: 30 }, widthPct: colWidths[6] }));
    } else {
      const c = rightEntry?.circuit || null;
      const span = rightEntry?.span || 1;
      const load = c ? formatCircuitLoadLabel(c) : 'DISPONIBLE';
      const isFree = load === 'RESERVA' || load === 'DISPONIBLE';
      const fg = isFree ? COLORS.MUTED : COLORS.TEXT;
      cells.push(makeCell(String(rightPole), { bold: true, color: COLORS.PRIMARY, align: AlignmentType.CENTER, bg: COLORS.BG_ICE, size: 14, margins: { top: 30, bottom: 30, left: 30, right: 30 }, widthPct: colWidths[6] }));
      cells.push(makeCell(cleanVal(c?.conductor || c?.calibre), { color: fg, bg: rowBg, size: 13, rowSpan: span, margins: { top: 30, bottom: 30, left: 30, right: 30 }, widthPct: colWidths[7] }));
      cells.push(makeCell(c?.breaker?.amp ? `${c.breaker.amp}A` : '—', { bold: Boolean(c?.breaker?.amp), color: fg, align: AlignmentType.CENTER, bg: rowBg, size: 14, rowSpan: span, margins: { top: 30, bottom: 30, left: 30, right: 30 }, widthPct: colWidths[8] }));
      cells.push(makeCell(cleanVal(c?.breaker?.tipo), { color: fg, bg: rowBg, size: 13, rowSpan: span, margins: { top: 30, bottom: 30, left: 30, right: 30 }, widthPct: colWidths[9] }));
      cells.push(makeCell(cleanVal(c?.breaker?.marca), { color: fg, bg: rowBg, size: 13, rowSpan: span, margins: { top: 30, bottom: 30, left: 30, right: 30 }, widthPct: colWidths[10] }));
      cells.push(makeCell(load, { color: fg, italics: isFree, bg: rowBg, size: 14, rowSpan: span, margins: { top: 30, bottom: 30, left: 40, right: 40 }, widthPct: colWidths[11] }));
    }

    bodyRows.push(new TableRow({ cantSplit: true, children: cells }));
  }

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    layout: TableLayoutType.FIXED,
    borders: THIN_BORDERS,
    rows: [headerRow, ...bodyRows]
  });
}

function appendPhotoBlock(children, photoObj, name, figCounterRef, maxH = 200) {
  if (!photoObj) return;
  const dims = fitDimensions(photoObj.width, photoObj.height, 300, maxH);
  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      keepNext: true,
      spacing: { before: 80, after: 30 },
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
      spacing: { after: 140 },
      children: [
        new TextRun({
          text: `Figura A.${figCounterRef.value} — ${name}`,
          font: FONT_FAMILY,
          size: 15,
          italics: true,
          color: COLORS.SLATE
        })
      ]
    })
  );
  figCounterRef.value += 1;
}

const MAJOR_PAGE_TYPES = new Set([
  'TABLERO',
  'TRANSFORMADOR',
  'GENERADOR',
  'TRANSFER',
  'CCM',
  'BANCO_CONDENSADOR',
  'VARIADOR_FRECUENCIA',
  'AMBIENTAL_FISICA',
  'TERMOGRAFICA',
  'SISTEMA_ATERRAMIENTO',
  'TANQUE_COMBUSTIBLE',
  'SUBESTACION'
]);

const INSPECCION_ESPECIAL_TYPES = new Set([
  'AMBIENTAL_FISICA',
  'TERMOGRAFICA',
  'SISTEMA_ATERRAMIENTO',
  'TANQUE_COMBUSTIBLE',
  'SUBESTACION'
]);

function buildPlanillaAnexoItem(children, item, idx, todosElementosJerarquia, photoObj, figCounterRef, secondaryPhotoObj = null) {
  const dt = flattenDatosTecnicos(item?.datosTecnicos);
  const rawTipo = String(item?.tipoElemento || 'OTRO').toUpperCase();
  const isInspeccionEspecial = INSPECCION_ESPECIAL_TYPES.has(rawTipo);
  const tipo = isInspeccionEspecial ? normalizeInspeccionTipo(rawTipo, item) : rawTipo;
  const code = getElementCode(item, tipo);
  const name = cleanElementName(item?.nombre, item?.id, item?.codigo);
  const tipoLabel = isInspeccionEspecial ? getInspeccionConfig(tipo, item).titulo : getFormalTypeLabel(tipo);
  const ubic = cleanTechnicalText(resolveElementUbicacionDisplay(item));
  const parent = cleanTechnicalText(resolveElementParentDisplay(item, todosElementosJerarquia));
  const alimenta = cleanTechnicalText(
    resolveElementAlimentaADisplay(item, todosElementosJerarquia)?.text || item?.alimentaA || dt?.alimentaA || dt?.cargasAlimentadas
  );
  const obsRaw = item?.edificioControl?.observacionesGenerales || item?.observacionesGenerales || item?.observaciones || dt?.observacionTransferencia || dt?.observacionesGenerales || dt?.observaciones;
  const obs = isEmptyObservation(obsRaw) ? '—' : cleanTechnicalText(obsRaw, '—');

  const isMajor = MAJOR_PAGE_TYPES.has(tipo) || MAJOR_PAGE_TYPES.has(rawTipo);
  const isCompactProtected = !isMajor;

  // Encabezado único sobrio + 1 sola fila fina de metadatos
  children.push(makeHeading2(`A.${idx + 1} ${name} — ${tipoLabel}`, { pageBreakBefore: isMajor && idx > 0 }));

  if (isInspeccionEspecial) {
    const res = calcularResumenInspeccion(item);
    // Metadatos limpios SIN tensión, SIN alimentado por, SIN voltajes/corrientes
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            cantSplit: true,
            children: [
              makeCell(`Ref. Interna: ${code}`, { bold: true, bg: COLORS.BG_ICE, color: COLORS.PRIMARY, size: 15, margins: COMPACT_MARGIN, keepNext: true, widthPct: 20 }),
              makeCell(`Ubicación: ${ubic}`, { bg: COLORS.BG_ICE, size: 15, margins: COMPACT_MARGIN, keepNext: true, widthPct: 32 }),
              makeCell(`Fecha: ${cleanVal(item?.fecha)}`, { bg: COLORS.BG_ICE, size: 15, margins: COMPACT_MARGIN, keepNext: true, widthPct: 22 }),
              makeCell(`Inspector: ${cleanVal(item?.inspector)}`, { bg: COLORS.BG_ICE, size: 15, margins: COMPACT_MARGIN, keepNext: true, widthPct: 26 })
            ]
          })
        ]
      })
    );
    children.push(new Paragraph({ spacing: { before: 40, after: 40 } }));

    // Parámetros técnicos específicos por tipo de inspección
    if (tipo === 'TERMOGRAFICA') {
      const eq = item.equiposPrincipales || {};
      const tPairs = filterNonEmptyPairs(
        [
          ['Equipo / Punto Evaluado', eq.equipoEvaluado || '—'],
          ['Cámara IR / Emisividad', [eq.camaraModelo, eq.emisividad ? `ε=${eq.emisividad}` : ''].filter(hasRealValue).join(' • ') || '—'],
          ['Temp. Referencia / Punto Caliente', `${cleanVal(eq.tempReferencia ?? eq.temperaturaReferencia)} °C / ${cleanVal(eq.tempPuntoCaliente ?? eq.temperaturaPuntoCaliente)} °C`],
          ['ΔT / Severidad NETA', res.deltaT !== null ? `${res.deltaT} °C (${res.severidadNeta})` : '—']
        ],
        [
          ['Condición de Carga', eq.condicionCarga],
          ['Temp. Ambiente (°C)', (eq.tempAmbiente ?? eq.temperaturaAmbiente) ? `${eq.tempAmbiente ?? eq.temperaturaAmbiente} °C` : '']
        ]
      );
      children.push(buildKeyValueBlockTable('PARÁMETROS DE CAPTURA TERMOGRÁFICA (NETA MTS)', tPairs));
    } else if (tipo === 'SISTEMA_ATERRAMIENTO') {
      const pt = item.puestaTierra || {};
      const sPairs = filterNonEmptyPairs(
        [
          ['Resistencia Medida (Ω)', res.resistenciaNum !== null ? `${res.resistenciaNum} Ω` : '—'],
          ['Evaluación IEEE Std 80', res.cumplimientoIeee80 || '—'],
          ['Método de Medición', pt.metodoMedicion || '—'],
          ['Tipo de Sistema / Unión', [pt.tipoSistemaPat, pt.tipoUnion].filter(hasRealValue).join(' • ') || '—']
        ],
        [
          ['Telurómetro Utilizado', pt.telurometro],
          ['Condición del Terreno', pt.condicionTerreno]
        ]
      );
      children.push(buildKeyValueBlockTable('PARÁMETROS DE MEDICIÓN SPAT (IEEE 80 / 81)', sPairs));
    } else if (tipo === 'TANQUE_COMBUSTIBLE') {
      const ent = item.estadoEntorno || {};
      const tkPairs = filterNonEmptyPairs(
        [
          ['Tipo de Combustible', ent.tipoCombustible || '—'],
          ['Capacidad Total / Nivel', `${cleanVal(ent.capacidadTotalLitros)} L (${cleanVal(ent.nivelActualPorcentaje)}%)`],
          ['Litros Actuales / Autonomía', `${res.litrosActuales !== null ? `${res.litrosActuales} L` : '—'} / ${res.autonomiaHorasCalculada !== null ? `${res.autonomiaHorasCalculada} h` : '—'}`],
          ['Dique Contención ≥ 110%', ent.diqueContencionEstado || '—']
        ],
        [
          ['Consumo Generador (L/h)', ent.consumoGeneradorLh ? `${ent.consumoGeneradorLh} L/h` : '']
        ]
      );
      children.push(buildKeyValueBlockTable('PARÁMETROS DE CAPACIDAD Y AUTONOMÍA (NFPA 30)', tkPairs));
    }

    // Tabla de Checklist de Evaluación
    const evaluatedRows = (res.entries || []).filter((e) => e.estado || e.observacion);
    const rowsToPrint = evaluatedRows.length > 0 ? evaluatedRows : (res.entries || []);
    if (rowsToPrint.length > 0) {
      children.push(makeHeading3(`Checklist de Evaluación — ${name}`));
      const chkTbl = buildDataTable(
        ['Ítem Evaluado', 'Estado', 'Observaciones'],
        rowsToPrint.map((e) => [e.label, e.estadoLabel, e.observacion || '—']),
        [52, 16, 32],
        { compact: true }
      );
      if (chkTbl) children.push(chkTbl);
    }

    if (obs !== '—') {
      children.push(buildKeyValueBlockTable('OBSERVACIONES GENERALES Y CONCLUSIÓN', [['Conclusión / Notas', obs]]));
    }

    if (tipo === 'TERMOGRAFICA') {
      appendPhotoBlock(children, photoObj, `Imagen Termográfica (IR) — ${name}`, figCounterRef, 190);
      if (secondaryPhotoObj) {
        appendPhotoBlock(children, secondaryPhotoObj, `Fotografía Visual — ${name}`, figCounterRef, 190);
      }
    } else {
      appendPhotoBlock(children, photoObj, name, figCounterRef, 190);
    }
    return;
  }
  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      layout: TableLayoutType.FIXED,
      borders: THIN_BORDERS,
      rows: [
        new TableRow({
          cantSplit: true,
          children: [
            makeCell(`Ref. Interna: ${code}`, { bold: true, color: COLORS.PRIMARY, bg: COLORS.BG_ICE, size: 15, widthPct: 22, keepNext: true, margins: COMPACT_MARGIN }),
            makeCell(`Ubicación: ${ubic}`, { color: COLORS.TEXT, bg: COLORS.BG_ICE, size: 15, widthPct: 39, keepNext: true, margins: COMPACT_MARGIN }),
            makeCell(`Alimentado Por: ${parent}`, { color: COLORS.TEXT, bg: COLORS.BG_ICE, size: 15, widthPct: 39, keepNext: true, margins: COMPACT_MARGIN })
          ]
        })
      ]
    })
  );

  if (tipo === 'TABLERO') {
    const est = calcularPotenciaEstimadaTablero(item);
    const potText = est?.kva !== null ? `${est.texto} (${est.metodoLabel})` : null;
    const bp = item.breakerPrincipal || dt.breakerPrincipal || {};
    const hasBp = hasRealValue(bp.amp) || hasRealValue(bp.marca) || hasRealValue(bp.tipo);

    const barras = item.barrasPrincipales || dt.barrasPrincipales || {};
    const volt = item.voltaje || dt.voltaje || {};
    const hasRealBarras = [barras.ia, barras.ib, barras.ic].some(hasRealMeasurementVal);
    const hasRealVolts = [volt.va, volt.vb, volt.vc, volt.vab, volt.vbc, volt.vca].some(hasRealMeasurementVal);

    const nl = item.neutroLlegada || dt.neutroLlegada || {};
    const spt = item.puestaTierra || dt.puestaTierra || {};
    const maxPoles = parseInt(dt.maxPoles || item.maxPoles || 24, 10) || 24;

    const tensionVal = dt.tensionNominal || dt.voltajeAcometida || dt.tensionActual || dt.tension || item.tension;
    const capVal = dt.capacidadPolos || item.capacidadPolos || (dt.fases ? `${dt.fases} Fases` : '');
    const usoVal = dt.usoElectrico || dt.funcionPrincipal || dt.uso || item.uso;
    const hermVal = dt.nivelHermeticidad || item.nivelHermeticidad || dt.nemaIp || dt.hermeticidad;
    const montajeVal = dt.montaje || dt.tipo;
    const acometidaVal = dt.acometida || dt.calibreAcometida || dt.conductorAcometida;

    const pairs = filterNonEmptyPairs(
      [
        ['Tensión Nominal', tensionVal],
        ['Capacidad / Sistema', capVal],
        ['Cantidad de Polos', maxPoles],
        ['Uso Eléctrico', usoVal],
        ['Montaje', montajeVal],
        ['Hermeticidad (NEMA/IP)', hermVal]
      ],
      [
        ['Acometida / Calibre', acometidaVal],
        ['Alimenta A', alimenta !== '—' ? alimenta : ''],
        ['Potencia Medida', potText],
        ...(!hasBp ? [['Interruptor Principal', 'No posee / Sin interruptor principal']] : [])
      ]
    );

    children.push(buildKeyValueBlockTable('FICHA TÉCNICA Y ALIMENTACIÓN', pairs));

    // Mostrar matriz de Barras / Breaker / Voltajes únicamente si hay Breaker o mediciones reales no-cero
    if (hasBp || hasRealBarras || hasRealVolts) {
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          layout: TableLayoutType.FIXED,
          borders: THIN_BORDERS,
          rows: [
            new TableRow({
              tableHeader: true,
              cantSplit: true,
              children: [
                makeCell('BARRAS PRINCIPALES (A)', { bold: true, color: COLORS.BG_WHITE, bg: COLORS.PRIMARY, size: 14, colSpan: 2, align: AlignmentType.CENTER, margins: COMPACT_MARGIN, widthPct: 30 }),
                makeCell('BREAKER PRINCIPAL', { bold: true, color: COLORS.BG_WHITE, bg: COLORS.PRIMARY, size: 14, colSpan: 3, align: AlignmentType.CENTER, margins: COMPACT_MARGIN, widthPct: 36 }),
                makeCell('VOLTAJES MEDIDOS (V)', { bold: true, color: COLORS.BG_WHITE, bg: COLORS.PRIMARY, size: 14, colSpan: 2, align: AlignmentType.CENTER, margins: COMPACT_MARGIN, widthPct: 34 })
              ]
            }),
            new TableRow({
              cantSplit: true,
              children: [
                makeCell('IA', { bold: true, bg: COLORS.BG_ICE, size: 14, align: AlignmentType.CENTER, margins: COMPACT_MARGIN, widthPct: 10 }),
                makeCell(hasRealBarras ? cleanVal(barras.ia) : 'Sin medición', { size: 14, align: AlignmentType.CENTER, margins: COMPACT_MARGIN, widthPct: 20 }),
                makeCell(hasBp ? `Marca: ${cleanVal(bp.marca)}` : 'Sin interruptor principal', { size: 14, rowSpan: 3, align: AlignmentType.CENTER, margins: COMPACT_MARGIN, widthPct: 12 }),
                makeCell(hasBp ? `Tipo: ${cleanVal(bp.tipo)}` : '—', { size: 14, rowSpan: 3, align: AlignmentType.CENTER, margins: COMPACT_MARGIN, widthPct: 12 }),
                makeCell(hasBp && bp.amp ? `Amp: ${bp.amp}` : '—', { bold: Boolean(hasBp && bp.amp), size: 14, rowSpan: 3, align: AlignmentType.CENTER, margins: COMPACT_MARGIN, widthPct: 12 }),
                makeCell('Va / Vab', { bold: true, bg: COLORS.BG_ICE, size: 14, margins: COMPACT_MARGIN, widthPct: 14 }),
                makeCell(hasRealVolts ? `${cleanVal(volt.va)} / ${cleanVal(volt.vab)}` : 'Sin medición', { size: 14, align: AlignmentType.CENTER, margins: COMPACT_MARGIN, widthPct: 20 })
              ]
            }),
            new TableRow({
              cantSplit: true,
              children: [
                makeCell('IB', { bold: true, bg: COLORS.BG_ICE, size: 14, align: AlignmentType.CENTER, margins: COMPACT_MARGIN, widthPct: 10 }),
                makeCell(hasRealBarras ? cleanVal(barras.ib) : '—', { size: 14, align: AlignmentType.CENTER, margins: COMPACT_MARGIN, widthPct: 20 }),
                makeCell('Vb / Vbc', { bold: true, bg: COLORS.BG_ICE, size: 14, margins: COMPACT_MARGIN, widthPct: 14 }),
                makeCell(hasRealVolts ? `${cleanVal(volt.vb)} / ${cleanVal(volt.vbc)}` : '—', { size: 14, align: AlignmentType.CENTER, margins: COMPACT_MARGIN, widthPct: 20 })
              ]
            }),
            new TableRow({
              cantSplit: true,
              children: [
                makeCell('IC', { bold: true, bg: COLORS.BG_ICE, size: 14, align: AlignmentType.CENTER, margins: COMPACT_MARGIN, widthPct: 10 }),
                makeCell(hasRealBarras ? cleanVal(barras.ic) : '—', { size: 14, align: AlignmentType.CENTER, margins: COMPACT_MARGIN, widthPct: 20 }),
                makeCell('Vc / Vca', { bold: true, bg: COLORS.BG_ICE, size: 14, margins: COMPACT_MARGIN, widthPct: 14 }),
                makeCell(hasRealVolts ? `${cleanVal(volt.vc)} / ${cleanVal(volt.vca)}` : '—', { size: 14, align: AlignmentType.CENTER, margins: COMPACT_MARGIN, widthPct: 20 })
              ]
            })
          ]
        })
      );
    }

    children.push(makeHeading3(`Cuadro de Circuitos — ${name}`));
    children.push(buildSymmetricCircuitTable(item, dt));

    const footerPairs = filterNonEmptyPairs(
      [
        ['Neutro de Llegada (Calibre)', nl.calibre],
        ['Puesta a Tierra (Calibre)', spt.calibre]
      ],
      [
        ['Obs. Neutro de Llegada', nl.observaciones],
        ['Obs. Puesta a Tierra', spt.observaciones],
        ['Observaciones Generales', obs !== '—' ? obs : '']
      ]
    );
    children.push(buildKeyValueBlockTable('NEUTRO DE LLEGADA, PUESTA A TIERRA (SPT) Y OBSERVACIONES', footerPairs));

    const maxPhotoH = maxPoles > 12 ? 165 : 200;
    appendPhotoBlock(children, photoObj, name, figCounterRef, maxPhotoH);
    return;
  }

  if (tipo === 'TRANSFORMADOR') {
    const spt = dt.spt || {};
    const acPrim = dt.acometidas?.primaria || {};
    const acSec = dt.acometidas?.secundaria || {};
    const acNeu = dt.acometidas?.neutro || {};
    const potRaw = dt.potenciaKva || dt.kva || dt.capacidadKva || dt.potencia;
    const potFmt = hasRealValue(potRaw)
      ? `${cleanVal(potRaw)}${/kva/i.test(String(potRaw)) ? '' : ' kVA'}`
      : '—';

    const pairs = filterNonEmptyPairs(
      [
        ['Tipo de Transformador', dt.tipoTransformador || dt.montaje || '—'],
        ['Uso del Transformador', dt.usoTransformador || dt.uso || (esTransformadorDePotencia(item) ? 'Potencia' : '—')],
        ['Potencia Nominal', potFmt],
        ['Conexión / Fases', [cleanVal(dt.tipoConexion || dt.conexion, ''), dt.fases ? `${dt.fases} Fases` : ''].filter(Boolean).join(' • ') || '—'],
        ['Marca / Fabricante', dt.marca || dt.fabricante],
        ['Tensión Primaria', (() => {
          const rawTp = cleanVal(dt.tensionPrimaria || dt.voltajePrimario, '');
          if (!rawTp) return '—';
          if (/[vV]/.test(rawTp)) return rawTp;
          const n = parseFloat(rawTp.replace(/,/g, '.'));
          if (!isNaN(n) && n > 0 && n <= 50) return `${rawTp} kV`;
          if (!isNaN(n) && n > 50) return `${rawTp} V`;
          return rawTp;
        })()],
        ['Tensión Secundaria', dt.tensionSecundaria || dt.voltajeSecundario]
      ],
      [
        ['Amperios Primaria', dt.amperiosPrimaria ? `${dt.amperiosPrimaria} A` : ''],
        ['Amperios Secundaria', dt.amperiosSecundaria ? `${dt.amperiosSecundaria} A` : ''],
        ['Potencia Reactiva (kVAR)', dt.kvar ? `${dt.kvar} kVAR` : ''],
        ['Factor de Potencia', dt.factorPotencia],
        ['Impedancia (%Z)', dt.impedanciaPct || dt.impedancia],
        ['Alimenta A', alimenta !== '—' ? alimenta : ''],
        ['Observaciones', obs !== '—' ? obs : '']
      ]
    );
    children.push(buildKeyValueBlockTable('DATOS DE PLACA Y PARÁMETROS DEL TRANSFORMADOR', pairs));

    const formatTendido = (ac) => [ac.aerea ? 'Aérea' : '', ac.subterranea ? 'Subterránea' : ''].filter(Boolean).join(' / ') || '—';
    const formatTipoCal = (ac) => [cleanVal(ac.tipo, ''), cleanVal(ac.calibre, '')].filter(Boolean).join(' • ') || '—';
    const acRows = [
      ['Primaria', formatTendido(acPrim), formatTipoCal(acPrim), cleanVal(acPrim.terminal), cleanVal(acPrim.fusible), cleanVal(acPrim.pararrayo), cleanVal(acPrim.observaciones)],
      ['Secundaria', formatTendido(acSec), formatTipoCal(acSec), cleanVal(acSec.terminal), cleanVal(acSec.fusible), cleanVal(acSec.pararrayo), cleanVal(acSec.observaciones)]
    ];
    if ([acNeu.aerea, acNeu.subterranea, acNeu.tipo, acNeu.calibre, acNeu.terminal, acNeu.observaciones].some(Boolean)) {
      acRows.push(['Neutro', formatTendido(acNeu), formatTipoCal(acNeu), cleanVal(acNeu.terminal), cleanVal(acNeu.fusible), cleanVal(acNeu.pararrayo), cleanVal(acNeu.observaciones)]);
    }

    children.push(
      buildDataTable(
        ['Acometida', 'Tendido', 'Tipo / Calibre', 'Copa Terminal', 'Fusible', 'Pararrayo', 'Observaciones'],
        acRows,
        [12, 13, 17, 14, 11, 11, 22],
        { compact: true }
      )
    );

    const varQty = cleanVal(spt.barillaCantidad || spt.electrodoCantidad, '');
    const varCal = cleanVal(spt.barillaCalibre || spt.electrodoCalibre || spt.electrodoMedida, '');
    const varStr = [varQty ? `${varQty} varillas` : '', varCal].filter(Boolean).join(' • ') || '—';
    const sptPairs = filterNonEmptyPairs(
      [
        ['Calibre Conductor SPT', spt.conductorCalibre],
        ['Varillas / Electrodos', varStr]
      ],
      [
        ['Tipo Soldadura', spt.conductorTipoSold || spt.conexionSoldadura],
        ['Resistencia (Ω)', hasRealValue(spt.resistencia || spt.resistenciaOhms) ? `${cleanVal(spt.resistencia || spt.resistenciaOhms)} Ω` : ''],
        ['Corriente SPT (A)', hasRealValue(spt.amp || spt.corrienteA) ? `${cleanVal(spt.amp || spt.corrienteA)} A` : '']
      ]
    );
    children.push(buildKeyValueBlockTable('SISTEMA DE PUESTA A TIERRA (SPT)', sptPairs));

    const medTbl = buildMedicionesRealTable(dt.mediciones);
    if (medTbl) children.push(medTbl);
    appendPhotoBlock(children, photoObj, name, figCounterRef, 200);
    return;
  }

  if (tipo === 'GENERADOR') {
    const intObj = dt.interruptor || {};
    const pairs = filterNonEmptyPairs(
      [
        ['Marca / Modelo', [dt.marca, dt.modelo].filter(hasRealValue).join(' • ') || '—'],
        ['Potencia (kVA / kW)', [dt.kva || dt.potenciaKva, dt.kw || dt.potenciaKw].filter(hasRealValue).join(' / ') || '—'],
        ['Tensión', dt.voltajeGeneracion || dt.voltaje || dt.tension],
        ['Fases / Frecuencia', [dt.fases, cleanVal(dt.hz || dt.frecuencia, '60 Hz')].filter(hasRealValue).join(' • ')],
        ['Combustible', dt.combustible || dt.tipoCombustible],
        ['Alimenta A', alimenta]
      ],
      [
        ['Velocidad (RPM)', dt.velocidadRpm || dt.rpm],
        ['Factor de Potencia', dt.fp || dt.factorPotencia],
        ['Interruptor Principal', [dt.interruptorMarca || intObj.marca, dt.interruptorTipo || intObj.tipo, dt.interruptorAmp || dt.interruptorPrincipalAmp || intObj.amp].filter(hasRealValue).join(' ')],
        ['Conductor Fase / Neutro', [dt.condFase, dt.condNeutro].filter(hasRealValue).join(' / ')],
        ['Capacidad Tanque', hasRealValue(dt.tanqueCapacidad || dt.capacidadTanque) ? `${cleanVal(dt.tanqueCapacidad || dt.capacidadTanque)} ${dt.tanqueUnidad || 'L'}` : ''],
        ['Nivel / Consumo Tanque', [hasRealValue(dt.tanqueNivelPct) ? `${dt.tanqueNivelPct}%` : '', hasRealValue(dt.consumoLh) ? `${dt.consumoLh} L/h` : ''].filter(hasRealValue).join(' • ')],
        ['Observaciones', obs !== '—' ? obs : '']
      ]
    );
    children.push(buildKeyValueBlockTable('DATOS DE PLACA Y SISTEMA DE GENERACIÓN', pairs));

    const medTbl = buildMedicionesRealTable(dt.mediciones);
    if (medTbl) children.push(medTbl);
    appendPhotoBlock(children, photoObj, name, figCounterRef, 200);
    return;
  }

  if (tipo === 'TRANSFER') {
    const pairs = filterNonEmptyPairs(
      [
        ['Tipo / Modo Operativo', [dt.tipoTransferencia || dt.tipoTransferenciaOperativa, dt.modoOperativo].filter(hasRealValue).join(' • ') || '—'],
        ['Modelo / Controlador', dt.modelo || dt.controladorAts],
        ['Capacidad (A) / Polos', [dt.capacidadAmperios || dt.amperajeNominal || dt.amperaje, dt.polos].filter(hasRealValue).join(' • ') || '—'],
        ['Tensión / Frecuencia', [dt.tensionNominal, cleanVal(dt.frecuencia, '60 Hz')].filter(hasRealValue).join(' • ')]
      ],
      [
        ['Tipo de Transición', dt.tipoTransicion || dt.transicion],
        ['Estado de Servicio', dt.estado || item.estado],
        ['Neutro / Conductor', [dt.neutro, dt.neutroConductor].filter(hasRealValue).join(' • ')],
        ['Tierra (SPT) / Conductor', [dt.tierra, dt.tierraConductor].filter(hasRealValue).join(' • ')],
        ['Observaciones', obs !== '—' ? obs : '']
      ]
    );
    children.push(buildKeyValueBlockTable('ESPECIFICACIONES DE TRANSFERENCIA (ATS / MTS)', pairs));

    const fmtAmp = (v) => (hasRealValue(v) ? `${cleanVal(v)}${/a$/i.test(String(v)) ? '' : ' A'}` : '—');
    children.push(
      buildDataTable(
        ['Conexión', 'Origen / Destino', 'Tensión', 'Amperaje', 'Conductor / Calibre'],
        [
          ['Fuente Normal', cleanTechnicalText(dt.fuenteNormalNombre || dt.fuenteNormal || parent), cleanVal(dt.fuenteNormalTension || dt.tensionNominal), fmtAmp(dt.fuenteNormalAmperaje), cleanVal(dt.fuenteNormalConductor)],
          ['Fuente Emergencia', cleanTechnicalText(dt.fuenteEmergenciaNombre || dt.fuenteEmergencia || dt.alimentacionGenerador2), cleanVal(dt.fuenteEmergenciaTension || dt.tensionNominal), fmtAmp(dt.fuenteEmergenciaAmperaje), cleanVal(dt.fuenteEmergenciaConductor)],
          ['Salida / Alimenta A', cleanTechnicalText(dt.salidaCargaNombre || dt.alimentaA || alimenta), cleanVal(dt.tensionNominal), fmtAmp(dt.capacidadAmperios || dt.amperajeNominal), cleanVal(dt.acometidaCargaConductor || dt.acometidaCarga)]
        ],
        [18, 32, 15, 15, 20],
        { compact: true }
      )
    );

    const medTbl = buildMedicionesRealTable(dt.mediciones);
    if (medTbl) children.push(medTbl);
    appendPhotoBlock(children, photoObj, name, figCounterRef, 200);
    return;
  }

  if (tipo === 'PUNTO_SUMINISTRO' || tipo === 'PUNTO_MEDICION') {
    const { marca, numero } = resolveMedidorFields(item, dt);
    const hasPhoto = Boolean(photoObj);
    const medTbl = buildMedicionesRealTable(dt.mediciones, hasPhoto);

    const tensionSuministro = dt.nivelTension || item.nivelTension || dt.tensionNominal || item.tensionNominal || dt.tension || dt.nivelTensionContrato || item.nivelTensionContrato;
    const cargaSuministro = dt.potenciaContratada || item.potenciaContratada || dt.capacidadContratadaKva || item.capacidadContratadaKva || dt.cargaContratadaKva || item.cargaContratadaKva;
    const trafoPropStr = [dt.propiedadTransformador, dt.usoTransformador, dt.ubicacionTransformador].filter(hasRealValue).join(' • ');

    const pairs = filterNonEmptyPairs(
      [
        ['Empresa Distribuidora', dt.empresaDistribuidora || item.empresaDistribuidora],
        ['Tensión de Servicio', tensionSuministro],
        ['Marca / Modelo Medidor', marca],
        ['N° de Medidor / Serial', numero],
        ['Tipo de Medición', dt.tipoMedicion || item.tipoMedicion],
        ['Ubicación del Medidor', dt.ubicacionMedidor || ubic]
      ],
      [
        ['N° Contrato / NIC', dt.numeroContrato || item.numeroContrato || dt.nic || item.nic],
        ['Relación TC', dt.relacionTransformacion || dt.relacionTc || item.relacionTc],
        ['Fases / Hilos', dt.fases || item.fases || dt.sistemaFases],
        ['Carga Contratada', cargaSuministro],
        ['Tipo de Acometida', dt.tipoAcometida || item.tipoAcometida || dt.tipo],
        ['Conductor de Acometida', dt.conductorAcometida],
        ['Longitud Acometida', dt.longitudAcometida],
        ['Elemento de Maniobra', dt.elementoManiobra],
        ['Capacidad Interrupción', dt.capacidadInterrupcion],
        ['Punto Conexión (PCC)', dt.puntoConexionPCC],
        ['Transformador Servicio', trafoPropStr || dt.posteTransformador || item.posteTransformador],
        ['Alimenta A', alimenta !== '—' ? alimenta : ''],
        ['Observaciones', obs !== '—' ? obs : '']
      ]
    );

    children.push(
      buildKeyValueBlockTable(
        'FICHA TÉCNICA UNIFICADA DE SUMINISTRO Y MEDICIÓN',
        pairs,
        { keepAllNext: true, keepLastNext: hasPhoto || Boolean(medTbl) }
      )
    );

    if (medTbl) children.push(medTbl);
    appendPhotoBlock(children, photoObj, name, figCounterRef, 185);
    return;
  }

  if (tipo === 'VARIADOR_FRECUENCIA') {
    const vfd = dt.vfd || {};
    const filtro = dt.filtro || {};
    const linea = dt.lineaSalida || {};
    const motor = dt.motor || {};
    const spt = dt.spt || {};
    const med = dt.mediciones || {};

    const vfdPairs = filterNonEmptyPairs(
      [
        ['Marca / Modelo', [vfd.marca, vfd.modelo].filter(hasRealValue).join(' • ') || '—'],
        ['Potencia Nominal', [vfd.potenciaHp ? `${vfd.potenciaHp} HP` : '', vfd.potenciaKw ? `${vfd.potenciaKw} kW` : ''].filter(Boolean).join(' / ') || '—'],
        ['Voltaje / Frec. Entrada', [vfd.voltajeEntrada, vfd.frecuenciaEntrada, vfd.fasesEntrada].filter(hasRealValue).join(' • ') || '—'],
        ['Pulsos Rectificador', vfd.pulsos || '—'],
        ['Posee Filtro / Reactor', filtro.posee || 'No'],
        ['Tipo Filtro / % Reactor', filtro.posee === 'Sí' ? [filtro.tipo, filtro.porcentajeReactor && filtro.porcentajeReactor !== 'N/A' ? filtro.porcentajeReactor : ''].filter(Boolean).join(' • ') : 'Ninguno']
      ],
      [
        ['Serial', vfd.serial],
        ['Corriente Nominal (A)', vfd.corrienteNominal ? `${vfd.corrienteNominal} A` : ''],
        ['Protección / DPS Entrada', [vfd.proteccionEntrada, vfd.dpsEntrada].filter(hasRealValue).join(' • ')],
        ['Voltaje / Frec. Salida', [vfd.voltajeSalida, vfd.frecuenciaSalida].filter(hasRealValue).join(' • ')],
        ['Configuración / Prot. Salida', [vfd.configuracionSalida, vfd.proteccionSalida].filter(hasRealValue).join(' • ')],
        ['Gabinete / Ventilación', [vfd.gabinete, vfd.ventilacion].filter(hasRealValue).join(' • ')],
        ['Ubicación / Obs. Filtro', filtro.posee === 'Sí' ? [filtro.ubicacion, filtro.observacion].filter(hasRealValue).join(' • ') : ''],
        ['Puesta a Tierra VFD (SPT)', [spt.calibre, spt.observaciones].filter(hasRealValue).join(' • ')]
      ]
    );
    children.push(buildKeyValueBlockTable('BLOQUE 1 — DATOS TÉCNICOS DEL VARIADOR DE FRECUENCIA Y FILTRO dV/dt / REACTOR', vfdPairs));

    const medEntries = [
      ['V L1-L2', med.v_l1_l2 || med.vab],
      ['V L2-L3', med.v_l2_l3 || med.vbc],
      ['V L1-L3', med.v_l1_l3 || med.vca],
      ['I L1', med.i_l1 || med.ia],
      ['I L2', med.i_l2 || med.ib],
      ['I L3', med.i_l3 || med.ic]
    ].filter(([, v]) => hasRealValue(v) && String(v).trim() !== '0');
    if (medEntries.length > 0) {
      children.push(buildKeyValueBlockTable('MEDICIONES ELÉCTRICAS REGISTRADAS (VFD)', medEntries));
    }

    const distStr = linea.distanciaMetros
      ? `${linea.distanciaMetros} m${Number.isFinite(parseFloat(String(linea.distanciaMetros))) ? ` (≈ ${(parseFloat(String(linea.distanciaMetros)) * 3.28084).toFixed(1)} ft)` : ''}`
      : '—';
    const lineaPairs = filterNonEmptyPairs(
      [
        ['Tipo de Cable', linea.tipoConductor || '—'],
        ['Calibre / Conductores x Fase', [linea.conductoresPorFase, linea.calibreFase].filter(hasRealValue).join(' ') || '—'],
        ['Distancia Variador – Motor', distStr],
        ['Canalización / Tendido', linea.canalizacion || '—']
      ],
      [
        ['Material Conductor', linea.material],
        ['Tierra / Pantalla (PE)', linea.calibreTierra],
        ['Nivel de Aislamiento Cable', linea.nivelAislamiento],
        ['Estado Físico del Cableado', linea.estadoFisico]
      ]
    );
    children.push(buildKeyValueBlockTable('BLOQUE 2 — LÍNEA DE SALIDA, CONDUCTORES Y DISTANCIA AL MOTOR', lineaPairs));

    const motorPairs = filterNonEmptyPairs(
      [
        ['Nombre / Tag del Motor', motor.nombre || '—'],
        ['Aplicación / Carga', motor.aplicacion || '—'],
        ['Marca / Modelo', [motor.marca, motor.modelo].filter(hasRealValue).join(' • ') || '—'],
        ['Voltaje / Potencia', [motor.voltaje, motor.potenciaHp ? `${motor.potenciaHp} HP` : '', motor.potenciaKw ? `${motor.potenciaKw} kW` : ''].filter(hasRealValue).join(' • ') || '—'],
        ['Clase de Aislamiento', motor.claseAislamiento || '—'],
        ['Puesta a Tierra Motor (SPT)', motor.poseeSpt === 'No' ? 'No posee' : [motor.poseeSpt, motor.calibreSpt].filter(hasRealValue).join(' • ') || '—']
      ],
      [
        ['Serial Motor', motor.serial],
        ['Corriente FLA (A)', motor.corrienteFla ? `${motor.corrienteFla} A` : ''],
        ['Frecuencia / Velocidad', [motor.frecuencia, motor.velocidadRpm].filter(hasRealValue).join(' • ')],
        ['Factor Servicio / Frame NEMA', [motor.factorServicio ? `FS ${motor.factorServicio}` : '', motor.frameNema].filter(hasRealValue).join(' • ')],
        ['Observaciones Generales', obs !== '—' ? obs : '']
      ]
    );
    children.push(buildKeyValueBlockTable('BLOQUE 3 — MOTOR ELÉCTRICO ALIMENTADO POR EL VARIADOR', motorPairs));

    appendPhotoBlock(children, photoObj, `Variador de Frecuencia ${name}`, figCounterRef, 190);
    if (secondaryPhotoObj) {
      appendPhotoBlock(children, secondaryPhotoObj, `Motor Alimentado — ${motor.nombre || name}`, figCounterRef, 190);
    }
    return;
  }

  if (tipo === 'BANCO_CONDENSADOR') {
    const pairs = filterNonEmptyPairs(
      [
        ['Potencia Reactiva (kVAR)', dt.potenciaReactivaTotal || dt.kvarTotal],
        ['Tensión / Frecuencia', [dt.tensionNominal || dt.tensionCondensador, cleanVal(dt.frecuencia, '60 Hz')].filter(hasRealValue).join(' • ')],
        ['Fases / Conexión', [dt.fases, dt.tipoConexion || dt.conexion].filter(hasRealValue).join(' • ') || '—'],
        ['Compensación / Pasos', `${cleanVal(dt.tipoCompensacion, 'Automática')}${dt.numPasos ? ` (${dt.numPasos} pasos)` : ''}`]
      ],
      [
        ['Factor Desintonización', dt.factorDesintonizacion],
        ['Núcleo / Comunicación', [dt.nucleo, dt.comunicacion].filter(hasRealValue).join(' • ')],
        ['Protección Pasos', dt.proteccionPasos],
        ['Grado Protección / Enfriamiento', [dt.gradoProteccion || dt.gradoNema, dt.sistemaEnfriamiento].filter(hasRealValue).join(' • ')],
        ['Alimenta A', alimenta !== '—' ? alimenta : ''],
        ['Observaciones', obs !== '—' ? obs : '']
      ]
    );
    children.push(buildKeyValueBlockTable('FICHA TÉCNICA DEL BANCO DE CONDENSADORES', pairs));

    if (Array.isArray(dt.pasosAuditoria) && dt.pasosAuditoria.length > 0) {
      children.push(makeHeading3(`Detalle de Pasos Auditados — ${name}`));
      const pasosTbl = buildDataTable(
        ['Paso', 'Potencia (kVAR)', 'I Nominal', 'I L1', 'I L2', 'I L3', 'Estado'],
        dt.pasosAuditoria.map((p, pi) => [
          `Paso ${pi + 1}`,
          cleanVal(p.kvar || p.potencia),
          cleanVal(p.iNominal || p.corrienteNominal),
          cleanVal(p.il1 || p.l1),
          cleanVal(p.il2 || p.l2),
          cleanVal(p.il3 || p.l3),
          cleanVal(p.estado, 'OPERATIVO')
        ]),
        [12, 16, 14, 13, 13, 13, 19],
        { compact: true }
      );
      if (pasosTbl) children.push(pasosTbl);
    }

    appendPhotoBlock(children, photoObj, name, figCounterRef, 200);
    return;
  }

  // CCM, Subestaciones, Inspecciones Especializadas y Otros
  const params = item.parametrosElectricos || {};
  const optionalPairs = [];
  if (tipo === 'CCM') {
    optionalPairs.push(['Fabricante / NEMA', [item.fabricanteMarca, item.gradoNemaIp].filter(hasRealValue).join(' • ')]);
    optionalPairs.push(['Capacidad Bus Principal', params.busPrincipal?.medido || params.busPrincipal?.nominal || item.capacidadBarraAmperios]);
    optionalPairs.push(['N° Gavetas', item.gavetasBucketLog?.length || item.numeroGavetas]);
  } else {
    if (item.puestaTierra?.resistenciaOhms) optionalPairs.push(['Resistencia SPT (Ω)', `${item.puestaTierra.resistenciaOhms} Ω`]);
    if (item.puestaTierra?.cumplimientoIeee80) optionalPairs.push(['Cumplimiento IEEE 80', item.puestaTierra.cumplimientoIeee80]);
    if (item.equiposPrincipales?.deltaT !== undefined && item.equiposPrincipales?.deltaT !== '') {
      optionalPairs.push(['Delta T Termografía', `${item.equiposPrincipales.deltaT} °C (${item.equiposPrincipales.severidadNeta || 'NORMAL'})`]);
    }
    if (item.estadoEntorno?.capacidadLitros) {
      optionalPairs.push(['Capacidad / Nivel Tanque', `${item.estadoEntorno.capacidadLitros} L (${item.estadoEntorno.nivelPorcentaje || '—'}%)`]);
    }
  }
  if (obs !== '—') optionalPairs.push(['Observaciones', obs]);

  const pairs = filterNonEmptyPairs(
    [
      ['Categoría / Tipo', tipoLabel],
      ['Nivel de Tensión', item.nivelTension || dt.nivelTension || params.tensionPrincipal?.medido || params.tensionNominal || dt.tensionNominal || item.tensionOperativa]
    ],
    optionalPairs
  );

  const hasPhoto = Boolean(photoObj);
  const hasGavetas = tipo === 'CCM' && Array.isArray(item?.gavetasBucketLog) && item.gavetasBucketLog.length > 0;
  children.push(
    buildKeyValueBlockTable(
      `FICHA TÉCNICA — ${tipoLabel.toUpperCase()}`,
      pairs,
      { keepAllNext: isCompactProtected, keepLastNext: isCompactProtected && (hasPhoto || hasGavetas) }
    )
  );

  if (hasGavetas) {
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
      [12, 32, 16, 24, 16],
      { compact: true }
    );
    if (gavTable) children.push(gavTable);
  }

  appendPhotoBlock(children, photoObj, name, figCounterRef, 190);
}

/**
 * Genera y descarga un informe técnico nativo en formato Word (.docx)
 * con portada aireada, 1 sola imagen Ultra-HD en Sección 3 y mapeo completo real.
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
  vVariadoresFrecuencia = [],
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

  const sPuntos = [...vPuntosMedicion].sort(compareElementCodeNatural);
  const sTrafos = [...vTransformadores].sort(compareElementCodeNatural);
  const sGen = [...vGeneradores].sort(compareElementCodeNatural);
  const sTransfer = [...vTransferencias].sort(compareElementCodeNatural);
  const sTableros = [...vTableros].sort(compareElementCodeNatural);
  const sBancos = [...vBancosCondensadores].sort(compareElementCodeNatural);
  const sVariadores = [...vVariadoresFrecuencia].sort(compareElementCodeNatural);
  const sCcm = [...vCcmList].sort(compareElementCodeNatural);
  const sSubest = [...vSubestaciones].sort(compareElementCodeNatural);
  const sOtros = [...vOtros].sort(compareElementCodeNatural);
  const sDiagram = [...diagramElementos].sort(compareElementCodeNatural);

  // 1. Capturar UNA SOLA imagen Ultra-HD del Diagrama Unifilar Completo (Plano IE-01)
  const liveSvg = document.querySelector('svg[data-unifilar-svg="true"]');
  const diagramImg = await svgToHighResPngData(liveSvg, null);

  // 2. Descargar fotos de equipos visibles tolerando fallos individuales
  const orderedEquipments = [
    ...sPuntos,
    ...sTrafos,
    ...sGen,
    ...sTransfer,
    ...sTableros,
    ...sBancos,
    ...sVariadores,
    ...sCcm,
    ...sSubest,
    ...sOtros
  ];

  const photoMap = new Map();
  await Promise.all(
    orderedEquipments.map(async (item) => {
      try {
        const dt = flattenDatosTecnicos(item?.datosTecnicos);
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
        if (item?.tipoElemento === 'VARIADOR_FRECUENCIA' && dt?.motor?.foto) {
          const motorImg = await fetchImageWithDimensions(dt.motor.foto);
          if (motorImg) photoMap.set(`${item.id}__sec`, motorImg);
        }
        const rawFotoSec = item?.fotoSecundaria || item?.estadoEntorno?.__fotoSecundaria || null;
        if (rawFotoSec) {
          const secImg = await fetchImageWithDimensions(rawFotoSec);
          if (secImg) photoMap.set(`${item.id}__sec`, secImg);
        }
      } catch {
        // Silencioso
      }
    })
  );

  const sharedHeader = buildCorporateHeader(companyName, projectName, reportCode);
  const sharedFooter = buildCorporateFooter(projectName);

  // ==================== SECCIÓN 1: PORTADA AIREADA (CENTRADA + 2 COLUMNAS ABAJO) ====================
  const rawRif = String(company?.rif || company?.identificacion || '').trim();
  const hasRif = Boolean(rawRif && rawRif.toUpperCase() !== 'J-123456789');
  const isSameProjCompany = projectName.trim().toLowerCase() === companyName.trim().toLowerCase();

  const coverChildren = [
    // Tercio superior: Membrete sobrio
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
              width: { size: 62, type: WidthType.PERCENTAGE },
              margins: { top: 0, bottom: 80, left: 0, right: 40 },
              children: [
                new Paragraph({
                  spacing: { after: 0 },
                  children: [
                    new TextRun({
                      text: 'SELECTRIC • INGENIERÍA Y AUDITORÍA ELÉCTRICA',
                      font: FONT_FAMILY,
                      size: 18,
                      bold: true,
                      color: COLORS.PRIMARY
                    })
                  ]
                })
              ]
            }),
            new TableCell({
              width: { size: 38, type: WidthType.PERCENTAGE },
              margins: { top: 0, bottom: 80, left: 40, right: 0 },
              children: [
                new Paragraph({
                  alignment: AlignmentType.RIGHT,
                  spacing: { after: 0 },
                  children: [
                    new TextRun({
                      text: `Ref.: ${reportCode} | Rev. 0 | ${cleanVal(fechaEmision)}`,
                      font: FONT_FAMILY,
                      size: 16,
                      color: COLORS.SLATE
                    })
                  ]
                })
              ]
            })
          ]
        })
      ]
    }),

    // Centro de la hoja: Bloque de Título centrado limpio
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 2100, after: 140 },
      children: [
        new TextRun({
          text: String(coverTitle || 'INFORME TÉCNICO DE AUDITORÍA ELÉCTRICA Y DIAGRAMA UNIFILAR').toUpperCase(),
          font: FONT_FAMILY,
          size: 44,
          bold: true,
          color: COLORS.PRIMARY
        })
      ]
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 40, after: 160 },
      border: { bottom: { style: BorderStyle.SINGLE, size: 10, color: COLORS.ACCENT, space: 8 } },
      children: [
        new TextRun({
          text: coverSubtitle || 'Levantamiento de Campo, Evaluación de Cargas y Conformidad Normativa',
          font: FONT_FAMILY,
          size: 23,
          color: COLORS.SLATE
        })
      ]
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 240, after: 2500 },
      children: [
        new TextRun({
          text: isSameProjCompany ? companyName : `${companyName} — ${projectName}`,
          font: FONT_FAMILY,
          size: 28,
          bold: true,
          color: COLORS.PRIMARY
        })
      ]
    }),

    // Tercio inferior: Información repartida en 2 columnas limpias (sin cuadro gigante)
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      layout: TableLayoutType.FIXED,
      borders: {
        top: { style: BorderStyle.SINGLE, size: 6, color: COLORS.BORDER },
        bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
        left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
        right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
        insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
        insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
      },
      rows: [
        new TableRow({
          cantSplit: true,
          children: [
            new TableCell({
              width: { size: 52, type: WidthType.PERCENTAGE },
              margins: { top: 140, bottom: 80, left: 0, right: 140 },
              children: [
                new Paragraph({
                  spacing: { after: 60 },
                  children: [new TextRun({ text: 'DATOS DE LA INSTALACIÓN', font: FONT_FAMILY, size: 16, bold: true, color: COLORS.ACCENT })]
                }),
                new Paragraph({
                  spacing: { after: 40 },
                  children: [
                    new TextRun({ text: 'Cliente: ', font: FONT_FAMILY, size: 17, bold: true, color: COLORS.PRIMARY }),
                    new TextRun({ text: companyName, font: FONT_FAMILY, size: 17, color: COLORS.TEXT })
                  ]
                }),
                ...(hasRif
                  ? [
                      new Paragraph({
                        spacing: { after: 40 },
                        children: [
                          new TextRun({ text: 'RIF: ', font: FONT_FAMILY, size: 17, bold: true, color: COLORS.PRIMARY }),
                          new TextRun({ text: rawRif, font: FONT_FAMILY, size: 17, color: COLORS.TEXT })
                        ]
                      })
                    ]
                  : []),
                new Paragraph({
                  spacing: { after: 40 },
                  children: [
                    new TextRun({ text: 'Dirección: ', font: FONT_FAMILY, size: 17, bold: true, color: COLORS.PRIMARY }),
                    new TextRun({ text: cleanVal(direccionUbicacion), font: FONT_FAMILY, size: 17, color: COLORS.TEXT })
                  ]
                }),
                new Paragraph({
                  spacing: { after: 0 },
                  children: [
                    new TextRun({ text: 'Normativa: ', font: FONT_FAMILY, size: 17, bold: true, color: COLORS.PRIMARY }),
                    new TextRun({ text: 'COVENIN 200 / COVENIN 159:1997 / IEEE 80 / NFPA 70', font: FONT_FAMILY, size: 17, color: COLORS.TEXT })
                  ]
                })
              ]
            }),
            new TableCell({
              width: { size: 48, type: WidthType.PERCENTAGE },
              margins: { top: 140, bottom: 80, left: 140, right: 0 },
              children: [
                new Paragraph({
                  spacing: { after: 60 },
                  children: [new TextRun({ text: 'RESPONSABLE TÉCNICO Y EMISIÓN', font: FONT_FAMILY, size: 16, bold: true, color: COLORS.ACCENT })]
                }),
                new Paragraph({
                  spacing: { after: 40 },
                  children: [
                    new TextRun({ text: 'Ingeniero: ', font: FONT_FAMILY, size: 17, bold: true, color: COLORS.PRIMARY }),
                    new TextRun({ text: cleanVal(responsableNombre), font: FONT_FAMILY, size: 17, color: COLORS.TEXT })
                  ]
                }),
                new Paragraph({
                  spacing: { after: 40 },
                  children: [
                    new TextRun({ text: 'Teléfono: ', font: FONT_FAMILY, size: 17, bold: true, color: COLORS.PRIMARY }),
                    new TextRun({ text: cleanVal(responsableTelefono), font: FONT_FAMILY, size: 17, color: COLORS.TEXT })
                  ]
                }),
                new Paragraph({
                  spacing: { after: 40 },
                  children: [
                    new TextRun({ text: 'Correo: ', font: FONT_FAMILY, size: 17, bold: true, color: COLORS.PRIMARY }),
                    new TextRun({ text: cleanVal(responsableEmail), font: FONT_FAMILY, size: 17, color: COLORS.TEXT })
                  ]
                }),
                new Paragraph({
                  spacing: { after: 0 },
                  children: [
                    new TextRun({ text: 'Emisión: ', font: FONT_FAMILY, size: 17, bold: true, color: COLORS.PRIMARY }),
                    new TextRun({ text: `${cleanVal(fechaEmision)} (Rev. 0)`, font: FONT_FAMILY, size: 17, color: COLORS.TEXT })
                  ]
                })
              ]
            })
          ]
        })
      ]
    }),

    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 260, after: 0 },
      children: [
        new TextRun({
          text: `Documento Técnico Confidencial • Formato Carta • Edición ${currentYear || new Date().getFullYear()}`,
          font: FONT_FAMILY,
          size: 15,
          color: COLORS.MUTED
        })
      ]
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
      spacing: { before: 80, after: 200 },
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

  const trafosAuxiliares = [];
  const trafoKvaNum = sTrafos.reduce((acc, t) => {
    const dt = flattenDatosTecnicos(t.datosTecnicos);
    const raw = dt.kva || dt.capacidadKva || dt.potenciaKva || dt.potencia || '0';
    if (!esTransformadorDePotencia(t)) {
      const usoLabel = cleanVal(dt.usoTransformador || dt.uso, 'Auxiliar');
      const kvaVal = parseTrafoKvaVal(raw);
      trafosAuxiliares.push(`${usoLabel}${kvaVal > 0 ? ` ${formatKvaNumber(kvaVal)} kVA` : ''}`);
      return acc;
    }
    return acc + parseTrafoKvaVal(raw);
  }, 0);
  const trafoKvaTxt = `${formatKvaNumber(trafoKvaNum)} kVA`;

  const genKvaNum = sGen.reduce((acc, g) => {
    const dt = flattenDatosTecnicos(g.datosTecnicos);
    const val = parseFloat(String(dt.kva || dt.potenciaKva || '0').replace(/,/g, '.').replace(/[^\d.]/g, ''));
    return acc + (isNaN(val) ? 0 : val);
  }, 0);
  const genKvaTxt = `${formatKvaNumber(genKvaNum)} kVA`;

  const techFindingsOnly = auditFindings.filter((f) => f.severidad === 'ALTA' || f.severidad === 'CRITICA' || f.severidad === 'MEDIA');
  const altosCount = techFindingsOnly.filter((f) => f.severidad === 'ALTA' || f.severidad === 'CRITICA').length;
  const mediosCount = techFindingsOnly.filter((f) => f.severidad === 'MEDIA').length;

  const kpiTable = buildDataTable(
    ['Total Activos', 'Capacidad Trafo (kVA)', 'Generación Respaldo', 'Hallazgos Altos', 'Hallazgos Medios'],
    [[
      { __cell: true, text: String(totalActivos), bold: true, align: AlignmentType.CENTER, size: 22, color: COLORS.PRIMARY },
      { __cell: true, text: trafoKvaTxt, bold: true, align: AlignmentType.CENTER, size: 22, color: COLORS.PRIMARY },
      { __cell: true, text: genKvaTxt, bold: true, align: AlignmentType.CENTER, size: 22, color: COLORS.PRIMARY },
      {
        __cell: true,
        text: String(altosCount),
        bold: true,
        align: AlignmentType.CENTER,
        size: 22,
        color: altosCount > 0 ? COLORS.SEV_HIGH_FG : COLORS.SEV_INFO_FG,
        bg: altosCount > 0 ? COLORS.SEV_HIGH_BG : COLORS.SEV_INFO_BG
      },
      {
        __cell: true,
        text: String(mediosCount),
        bold: true,
        align: AlignmentType.CENTER,
        size: 22,
        color: mediosCount > 0 ? COLORS.SEV_MED_FG : COLORS.SEV_INFO_FG,
        bg: mediosCount > 0 ? COLORS.SEV_MED_BG : COLORS.SEV_INFO_BG
      }
    ]],
    [20, 22, 22, 18, 18]
  );
  if (kpiTable) bodyChildren.push(kpiTable);

  if (trafosAuxiliares.length > 0) {
    bodyChildren.push(
      new Paragraph({
        spacing: { before: 70, after: 110 },
        children: [
          new TextRun({
            text: `Nota: Capacidad de transformación calculada exclusivamente con transformadores de uso Potencia (excluye ${trafosAuxiliares.length} ${trafosAuxiliares.length === 1 ? 'transformador auxiliar' : 'transformadores auxiliares'}: ${trafosAuxiliares.join(', ')}).`,
            font: FONT_FAMILY,
            size: 16,
            italics: true,
            color: COLORS.MUTED
          })
        ]
      })
    );
  }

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
    ['ID', 'Nombre', 'Distribuidora / TC', 'Marca / N° Medidor', 'Tensión / Carga'],
    sPuntos.map((p) => {
      const dt = flattenDatosTecnicos(p.datosTecnicos);
      const { marca, numero } = resolveMedidorFields(p, dt);
      const medidorTxt = [marca !== '—' ? marca : '', numero !== '—' ? `N° ${numero}` : ''].filter(Boolean).join(' • ') || '—';
      const tcRel = cleanVal(dt.relacionTransformacion || dt.relacionTc || p.relacionTc, '');
      const distStr = [p.empresaDistribuidora || dt.empresaDistribuidora, tcRel ? `TC ${tcRel}` : ''].filter(hasRealValue).join(' • ') || '—';
      const tensionTxt = cleanTechnicalText(dt.nivelTension || p.nivelTension || dt.tensionNominal || p.tensionNominal || dt.tension || dt.nivelTensionContrato);
      const cargaTxt = cleanTechnicalText(dt.potenciaContratada || p.potenciaContratada || dt.capacidadContratadaKva || p.capacidadContratadaKva || dt.cargaContratadaKva);
      const tcStr = [tensionTxt !== '—' ? tensionTxt : '', cargaTxt !== '—' ? cargaTxt : ''].filter(Boolean).join(' / ') || '—';
      return [
        getElementCode(p, p.tipoElemento || 'PUNTO_SUMINISTRO'),
        cleanElementName(p.nombre, p.id, p.codigo),
        distStr,
        medidorTxt,
        tcStr
      ];
    }),
    [11, 24, 22, 22, 21]
  );

  pushInventoryBlock(
    'Transformadores',
    ['ID', 'Nombre', 'Potencia / Conexión', 'Tensión Prim. / Sec.', 'Marca / Tipo / Uso', 'Alimentado Por'],
    sTrafos.map((tr) => {
      const dt = flattenDatosTecnicos(tr.datosTecnicos);
      const potTxt = cleanTechnicalText(dt.potenciaKva || dt.kva || dt.capacidadKva || dt.potencia);
      const connTxt = cleanTechnicalText(dt.tipoConexion || dt.conexion);
      const rawTp = cleanVal(dt.tensionPrimaria || dt.voltajePrimario, '');
      const vp = rawTp ? (/[vV]/.test(rawTp) ? rawTp : (!isNaN(parseFloat(rawTp)) && parseFloat(rawTp) <= 50 ? `${rawTp} kV` : `${rawTp} V`)) : '';
      const vs = cleanTechnicalText(dt.tensionSecundaria || dt.voltajeSecundario, '');
      const tipoT = cleanTechnicalText(dt.tipoTransformador || dt.montaje || dt.tipo, '');
      const usoT = cleanTechnicalText(dt.usoTransformador || dt.uso || (esTransformadorDePotencia(tr) ? 'Potencia' : 'Auxiliar'), '');
      return [
        getElementCode(tr, 'TRANSFORMADOR'),
        cleanElementName(tr.nombre, tr.id, tr.codigo),
        connTxt !== '—' ? `${potTxt} (${connTxt})` : potTxt,
        [vp, vs].filter(Boolean).join(' / ') || '—',
        [cleanVal(dt.marca || dt.fabricante, ''), tipoT, usoT].filter(Boolean).join(' • ') || '—',
        cleanTechnicalText(resolveElementParentDisplay(tr, todosElementosJerarquia))
      ];
    }),
    [10, 19, 17, 17, 19, 18]
  );
  if (sTrafos.length > 0) {
    bodyChildren.push(
      new Paragraph({
        spacing: { before: 50, after: 100 },
        children: [
          new TextRun({
            text: `Total Transformadores de Potencia: ${trafoKvaTxt}`,
            font: FONT_FAMILY,
            size: 16,
            bold: true,
            color: COLORS.PRIMARY
          })
        ]
      })
    );
  }

  pushInventoryBlock(
    'Grupos Electrógenos / Generadores',
    ['ID', 'Nombre', 'Potencia / Voltaje', 'Interruptor / Combustible', 'Alimenta A'],
    sGen.map((g) => {
      const dt = flattenDatosTecnicos(g.datosTecnicos);
      const volt = cleanTechnicalText(dt.voltajeGeneracion || dt.voltaje || dt.tension);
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
      const dt = flattenDatosTecnicos(tr.datosTecnicos);
      const alimenta = cleanTechnicalText(
        resolveElementAlimentaADisplay(tr, todosElementosJerarquia)?.text || tr.alimentaA || dt.alimentaA || dt.cargasAlimentadas || dt.salidaCargaNombre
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
      const dt = flattenDatosTecnicos(tab.datosTecnicos);
      const bp = tab.breakerPrincipal || dt.breakerPrincipal || {};
      const est = calcularPotenciaEstimadaTablero(tab);
      const tensTab = cleanTechnicalText(dt.tensionNominal || dt.voltajeAcometida || dt.tensionActual || dt.tension || tab.tension, '208Y/120V');
      return [
        getElementCode(tab, 'TABLERO'),
        cleanElementName(tab.nombre, tab.id, tab.codigo),
        `${dt.maxPoles || tab.maxPoles || '—'}P • ${tensTab}`,
        cleanTechnicalText([bp.marca, bp.tipo, bp.amp].filter(Boolean).join(' ')) !== '—'
          ? cleanTechnicalText([bp.marca, bp.tipo, bp.amp].filter(Boolean).join(' '))
          : cleanTechnicalText(dt.amperajeNominal || dt.interruptorPrincipal, 'No posee'),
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
      const dt = flattenDatosTecnicos(b.datosTecnicos);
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
    'Variadores de Frecuencia (VFD) y Motores Asociados',
    ['ID', 'Variador (Marca / Modelo)', 'Potencia / Tensión / Pulsos', 'Filtro / Reactor (%)', 'Conductor y Distancia', 'Motor Alimentado (HP / Aisl.)', 'Alimentado Por'],
    sVariadores.map((v) => {
      const dt = flattenDatosTecnicos(v.datosTecnicos);
      const vfd = dt.vfd || {};
      const filtro = dt.filtro || {};
      const linea = dt.lineaSalida || {};
      const motor = dt.motor || {};
      const varLabel = [
        cleanElementName(v.nombre, v.id, v.codigo),
        [vfd.marca, vfd.modelo].filter(hasRealValue).join(' ')
      ].filter(Boolean).join(' — ');
      const potV = [
        vfd.potenciaHp ? `${vfd.potenciaHp} HP` : (vfd.potenciaKw ? `${vfd.potenciaKw} kW` : ''),
        vfd.voltajeEntrada || '',
        vfd.pulsos && vfd.pulsos !== 'N/A' ? vfd.pulsos : ''
      ].filter(Boolean).join(' • ') || '—';
      const filtroStr = filtro.posee === 'Sí'
        ? [filtro.tipo, filtro.porcentajeReactor && filtro.porcentajeReactor !== 'N/A' ? filtro.porcentajeReactor : ''].filter(Boolean).join(' ')
        : 'No posee';
      const cableStr = [
        linea.calibreFase ? `${linea.conductoresPorFase || '1x'}${linea.calibreFase}` : '',
        linea.distanciaMetros ? `${linea.distanciaMetros} m` : ''
      ].filter(Boolean).join(' • ') || '—';
      const motorStr = [
        motor.nombre || motor.aplicacion || '',
        motor.potenciaHp ? `${motor.potenciaHp} HP` : '',
        motor.claseAislamiento || ''
      ].filter(Boolean).join(' • ') || '—';
      return [
        getElementCode(v, 'VARIADOR_FRECUENCIA'),
        varLabel,
        potV,
        filtroStr,
        cableStr,
        motorStr,
        cleanTechnicalText(resolveElementParentDisplay(v, todosElementosJerarquia))
      ];
    }),
    [9, 17, 16, 14, 14, 17, 13]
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
    'Inspecciones Técnicas Especializadas',
    ['ID', 'Nombre', 'Tipo de Inspección', 'Ubicación', 'Resultado / Resumen Técnico'],
    sSubest.map((sub) => {
      const res = calcularResumenInspeccion(sub);
      return [
        getElementCode(sub, res.tipo),
        cleanElementName(sub.nombre, sub.id, sub.codigo),
        res.badge,
        cleanTechnicalText(resolveElementUbicacionDisplay(sub)),
        res.resumen
      ];
    }),
    [11, 22, 18, 19, 30]
  );

  pushInventoryBlock(
    'Equipos Auxiliares',
    ['ID', 'Nombre', 'Tipo Formal', 'Ubicación'],
    sOtros.map((el) => [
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
      const totalW = Number(calc?.totalWatts) || 0;
      const totalKwh = Number(calc?.totalKwhMes) || 0;
      const itemsCount = Array.isArray(censo.items) ? censo.items.length : 0;
      return (totalW > 0 || totalKwh > 0) && itemsCount > 0;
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

  // ==================== SECCIÓN 3: PLANO UNIFILAR ÚNICO (LANDSCAPE) ====================
  const landscapeChildren = [makeHeading1('3. Diagrama Unifilar General (Plano IE-01)')];

  if (diagramImg) {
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
  const sortedFindings = [...techFindingsOnly].sort((a, b) => {
    const sDiff = (sevOrder[a.severidad] ?? 9) - (sevOrder[b.severidad] ?? 9);
    if (sDiff !== 0) return sDiff;
    return compareElementCodeNatural(a.codigo || '', b.codigo || '');
  });

  closingChildren.push(makeHeading2('4.1 Registro de Hallazgos Técnicos'));
  if (sortedFindings.length > 0) {
    const findingsTable = buildDataTable(
      ['Severidad', 'Equipo / ID', 'Categoría', 'Hallazgo Técnico Objetivo'],
      sortedFindings.map((f) => {
        const isHigh = f.severidad === 'ALTA' || f.severidad === 'CRITICA';
        return [
          {
            __cell: true,
            text: f.severidad || 'MEDIA',
            bold: true,
            align: AlignmentType.CENTER,
            color: isHigh ? COLORS.SEV_HIGH_FG : COLORS.SEV_MED_FG,
            bg: isHigh ? COLORS.SEV_HIGH_BG : COLORS.SEV_MED_BG
          },
          `${f.equipo} [${f.codigo}]`,
          f.categoria || 'General',
          cleanTechnicalText(f.detalle || f.descripcion)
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
            text: 'No se detectaron hallazgos críticos o no conformidades técnicas relevantes en la vista filtrada.',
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
    compareElementCodeNatural(a.codigo || '', b.codigo || '')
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

  // 5. Observaciones de Campo y Plan de Acción Consolidado
  closingChildren.push(makeHeading1('5. Observaciones de Campo y Plan de Recomendaciones'));
  closingChildren.push(makeHeading2('5.1 Observaciones Registradas en Campo'));
  const realObservations = conclusionSummaryItems
    .filter((it) => !isEmptyObservation(it.observacion))
    .sort((a, b) => compareElementCodeNatural(a.codigo || '', b.codigo || ''));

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

  closingChildren.push(makeHeading2('5.2 Plan de Acción y Recomendaciones'));
  if (activeRecommendations.length > 0) {
    const groupedMap = new Map();
    activeRecommendations.forEach((r) => {
      const prio = String(r.prioridad || 'MEDIA').toUpperCase();
      const recTxt = cleanTechnicalText(r.recomendacion, '');
      if (!recTxt) return;
      const key = `${prio}::${recTxt.toLowerCase()}`;
      if (!groupedMap.has(key)) {
        groupedMap.set(key, {
          prioridad: prio,
          recomendacion: recTxt,
          equipos: [],
          codigos: []
        });
      }
      const entry = groupedMap.get(key);
      const areaLabel = cleanTechnicalText(r.equipo || r.area, 'General');
      if (!entry.equipos.includes(areaLabel)) entry.equipos.push(areaLabel);
      if (r.codigo && !entry.codigos.includes(r.codigo)) entry.codigos.push(r.codigo);
    });

    const consolidatedRecs = Array.from(groupedMap.values()).sort((a, b) => {
      const pDiff = (sevOrder[a.prioridad] ?? 9) - (sevOrder[b.prioridad] ?? 9);
      if (pDiff !== 0) return pDiff;
      return compareElementCodeNatural(a.codigos[0] || '', b.codigos[0] || '');
    });

    const recTable = buildDataTable(
      ['#', 'Prioridad', 'Acción / Recomendación Técnica', 'Equipos Aplicables'],
      consolidatedRecs.map((g, idx) => {
        const isHigh = g.prioridad === 'ALTA' || g.prioridad === 'CRITICA';
        return [
          { __cell: true, text: String(idx + 1), bold: true, align: AlignmentType.CENTER },
          {
            __cell: true,
            text: g.prioridad,
            bold: true,
            align: AlignmentType.CENTER,
            color: isHigh ? COLORS.SEV_HIGH_FG : COLORS.SEV_MED_FG,
            bg: isHigh ? COLORS.SEV_HIGH_BG : COLORS.SEV_MED_BG
          },
          g.recomendacion,
          g.equipos.join(', ')
        ];
      }),
      [6, 12, 46, 36]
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
            makeCell('POR LA FIRMA DE INGENIERÍA (SELECTRIC)', { bold: true, color: COLORS.BG_WHITE, bg: COLORS.PRIMARY, size: 17, widthPct: 50, align: AlignmentType.CENTER }),
            makeCell(`POR EL CLIENTE (${companyName.toUpperCase()})`, { bold: true, color: COLORS.BG_WHITE, bg: COLORS.PRIMARY, size: 17, widthPct: 50, align: AlignmentType.CENTER })
          ]
        }),
        new TableRow({
          cantSplit: true,
          children: [
            makeCell('', {
              widthPct: 50,
              children: [
                new Paragraph({ spacing: { before: 650, after: 40 }, alignment: AlignmentType.CENTER, children: [new TextRun({ text: '________________________________________', font: FONT_FAMILY, size: 18, color: COLORS.SLATE })] }),
                new Paragraph({ spacing: { after: 20 }, alignment: AlignmentType.CENTER, children: [new TextRun({ text: cleanVal(responsableNombre), font: FONT_FAMILY, size: 19, bold: true, color: COLORS.PRIMARY })] }),
                new Paragraph({ spacing: { after: 40 }, alignment: AlignmentType.CENTER, children: [new TextRun({ text: 'Ingeniero Responsable / Inspector', font: FONT_FAMILY, size: 17, color: COLORS.MUTED })] })
              ]
            }),
            makeCell('', {
              widthPct: 50,
              children: [
                new Paragraph({ spacing: { before: 650, after: 40 }, alignment: AlignmentType.CENTER, children: [new TextRun({ text: '________________________________________', font: FONT_FAMILY, size: 18, color: COLORS.SLATE })] }),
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
      const secondaryPhotoObj = photoMap.get(`${item.id}__sec`) || null;
      buildPlanillaAnexoItem(closingChildren, item, idx, todosElementosJerarquia, photoObj, figCounterRef, secondaryPhotoObj);
    });
  }

  // ==================== ARMAR DOCUMENTO OPENXML (.docx) ====================
  const LETTER_W = convertInchesToTwip(8.5);
  const LETTER_H = convertInchesToTwip(11);
  const PORTRAIT_MARGINS = {
    top: convertInchesToTwip(0.65),
    bottom: convertInchesToTwip(0.65),
    left: convertInchesToTwip(0.6),
    right: convertInchesToTwip(0.6)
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
            spacing: { after: 90, line: 256 }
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
            spacing: { before: 220, after: 110 }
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
            spacing: { before: 160, after: 80 }
          }
        },
        heading3: {
          run: {
            font: FONT_FAMILY,
            size: 19,
            bold: true,
            color: COLORS.ACCENT
          },
          paragraph: {
            keepNext: true,
            spacing: { before: 120, after: 60 }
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
              top: convertInchesToTwip(0.85),
              bottom: convertInchesToTwip(0.85),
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
