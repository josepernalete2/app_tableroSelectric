/**
 * ============================================================================
 * FUENTE ÚNICA DE VERDAD — LISTAS MAESTRAS Y MOTOR DE ORDENAMIENTO UNIVERSAL
 * ============================================================================
 * Estandariza todas las listas desplegables del sistema Selectric bajo:
 * - Ordenamiento progresivo estricto (numérico, calibre físico, alfabético)
 * - Encabezados de grupo consistentes (ej. Baja Tensión vs Media Tensión)
 * - Alias de búsqueda tolerantes (comas/puntos decimales, tildes, miles)
 */

import catalogoCensoFallback from '../../prisma/data/catalogo_censo_carga.json';

const SPECIAL_END_VALUES = new Set([
  'N/A',
  'NA',
  'NO POSEE',
  'NINGUNO',
  'NINGUNA',
  'OTRO',
  'OTRA',
  'SIN ESPECIFICAR',
  '—',
  '-'
]);

export function normalizeSearchText(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/,/g, '.')
    .trim();
}

export function isSpecialEndOption(opt) {
  const raw = opt && typeof opt === 'object' ? (opt.value ?? opt.label ?? '') : (opt ?? '');
  const norm = String(raw).trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return SPECIAL_END_VALUES.has(norm);
}

/**
 * Extrae clave numérica [principal, secundaria] normalizada a unidad base
 * para ordenar tensiones, corrientes, potencias, frecuencias y polos.
 */
function extractNumericKey(raw) {
  const text = String(raw || '').replace(/,/g, '.').trim();
  if (!text) return [Number.POSITIVE_INFINITY, 0];

  // Detectar factor multiplicador por unidad
  let multiplier = 1;
  if (/\b(kv|kva|kw|mva|mw)\b/i.test(text)) {
    if (/\b(kv|mva|mw)\b/i.test(text)) {
      multiplier = 1000;
    }
  }

  // Capturar formato con barra (ej. "120/240 V", "208Y/120 V", "240 Δ/120 V", "480Y/277 V")
  const slashMatch = text.match(/([0-9]+(?:\.[0-9]+)?)[^\d/]*\/[^\d/]*([0-9]+(?:\.[0-9]+)?)/);
  if (slashMatch) {
    const a = parseFloat(slashMatch[1]);
    const b = parseFloat(slashMatch[2]);
    if (Number.isFinite(a) && Number.isFinite(b)) {
      return [a * multiplier, b * multiplier];
    }
  }

  const numMatch = text.match(/(-?[0-9]+(?:\.[0-9]+)?)/);
  if (!numMatch) return [Number.POSITIVE_INFINITY, 0];
  const n = parseFloat(numMatch[1]);
  if (!Number.isFinite(n)) return [Number.POSITIVE_INFINITY, 0];
  return [n * multiplier, 0];
}

const GAUGE_ORDER = [
  '14', '12', '10', '8', '6', '4', '3', '2', '1',
  '1/0', '2/0', '3/0', '4/0',
  '250', '300', '350', '400', '500', '600', '750', '1000'
];

function extractGaugeKey(raw) {
  const text = String(raw || '').toUpperCase().trim();
  const isCompound = /^\s*[2-9]\s*[Xx]/.test(text) || text.includes('+') || text.includes('SOLIDO');

  // Buscar primero calibres X/0
  const slashZero = text.match(/\b([1-4]\/0)\b/);
  if (slashZero) {
    const idx = GAUGE_ORDER.indexOf(slashZero[1]);
    return [isCompound ? 1 : 0, idx >= 0 ? idx : 999, text];
  }

  // Buscar MCM o AWG numérico
  const mcmMatch = text.match(/\b(250|300|350|400|500|600|750|1000)\b/);
  if (mcmMatch) {
    const idx = GAUGE_ORDER.indexOf(mcmMatch[1]);
    return [isCompound ? 1 : 0, idx >= 0 ? idx : 999, text];
  }

  // Buscar calibre AWG simple (#14..#1 o 14..1)
  const awgMatch = text.match(/(?:^|[\s#Xx])(14|12|10|8|6|4|3|2|1)(?:\b|$)/);
  if (awgMatch) {
    const idx = GAUGE_ORDER.indexOf(awgMatch[1]);
    return [isCompound ? 1 : 0, idx >= 0 ? idx : 999, text];
  }

  return [isCompound ? 1 : 0, 9999, text];
}

/**
 * Comparador puro reutilizable para ordenar listas por modo:
 * 'numeric' | 'gauge' | 'alpha' | 'none'
 * Conserva la agrupación original si los ítems tienen `group`.
 */
export function sortOptionsByMode(options = [], sortMode = 'none') {
  if (!Array.isArray(options) || options.length === 0) return [];
  if (sortMode === 'none') {
    const normal = [];
    const special = [];
    options.forEach((o) => (isSpecialEndOption(o) ? special : normal).push(o));
    return [...normal, ...special];
  }

  const getLabel = (o) => (o && typeof o === 'object' ? String(o.label ?? o.value ?? '') : String(o ?? ''));

  const compareWithinGroup = (a, b) => {
    const specA = isSpecialEndOption(a);
    const specB = isSpecialEndOption(b);
    if (specA !== specB) return specA ? 1 : -1;

    const strA = getLabel(a);
    const strB = getLabel(b);

    if (sortMode === 'numeric') {
      const [pA, sA] = extractNumericKey(strA);
      const [pB, sB] = extractNumericKey(strB);
      if (pA !== pB) return pA - pB;
      if (sA !== sB) return sA - sB;
      return strA.localeCompare(strB, 'es', { numeric: true, sensitivity: 'base' });
    }

    if (sortMode === 'gauge') {
      const [cA, rA, tA] = extractGaugeKey(strA);
      const [cB, rB, tB] = extractGaugeKey(strB);
      if (cA !== cB) return cA - cB;
      if (rA !== rB) return rA - rB;
      return tA.localeCompare(tB, 'es', { numeric: true, sensitivity: 'base' });
    }

    // 'alpha'
    return strA.localeCompare(strB, 'es', { numeric: true, sensitivity: 'base' });
  };

  // Respetar orden de grupos si existen grupos definidos
  const hasGroups = options.some((o) => o && typeof o === 'object' && o.group);
  if (!hasGroups) {
    return [...options].sort(compareWithinGroup);
  }

  const groupOrder = [];
  const buckets = new Map();
  options.forEach((o) => {
    const grp = (o && typeof o === 'object' && o.group) ? String(o.group) : '__DEFAULT__';
    if (!buckets.has(grp)) {
      buckets.set(grp, []);
      groupOrder.push(grp);
    }
    buckets.get(grp).push(o);
  });

  const result = [];
  groupOrder.forEach((grp) => {
    const sorted = [...buckets.get(grp)].sort(compareWithinGroup);
    result.push(...sorted);
  });
  return result;
}

/**
 * Detecta automáticamente si un arreglo plano de strings es puramente numérico/unidades
 * (V, kV, A, kVA, kW, Hz, polos) para ordenarlo con 'numeric' cuando sortMode === 'auto'.
 */
export function inferAutoSortMode(options = []) {
  const nonSpecial = options.filter((o) => !isSpecialEndOption(o));
  if (nonSpecial.length === 0) return 'none';
  const allNumericWithUnits = nonSpecial.every((o) => {
    const s = String(o && typeof o === 'object' ? (o.value ?? o.label ?? '') : (o ?? '')).trim();
    return /^[0-9]+([.,][0-9]+)?(\s*[YyΔ▲]?\/[0-9]+)?\s*(v|kv|a|ka|kva|mva|kw|mw|hz|p)?$/i.test(s);
  });
  return allNumericWithUnits ? 'numeric' : 'none';
}

// ============================================================================
// 1. TENSIONES NORMALIZADAS COVENIN 159 / CEN 200
// ============================================================================
export const GRUPO_BT_LABEL = 'Baja Tensión (Hasta 1.000 V)';
export const GRUPO_MT_LABEL = 'Media Tensión (> 1.000 V – 34,5 kV)';

export const UNIVERSAL_TENSIONES_BT = [
  {
    value: '120 V',
    label: '120 V',
    group: GRUPO_BT_LABEL,
    subtitle: 'Monofásico, 2 hilos',
    searchAliases: ['120', '120v', 'monofasico 2 hilos', '1f 2h']
  },
  {
    value: '120/240 V',
    label: '120/240 V',
    group: GRUPO_BT_LABEL,
    subtitle: 'Monofásico, 3 hilos',
    searchAliases: ['120/240', '240/120', '120/240v', 'monofasico 3 hilos', 'bifasico']
  },
  {
    value: '208Y/120 V',
    label: '208Y/120 V',
    group: GRUPO_BT_LABEL,
    subtitle: 'Trifásico estrella, 4 hilos',
    searchAliases: ['208', '208v', '208y', '208/120', '120/208', 'estrella', 'wye']
  },
  {
    value: '240 V',
    label: '240 V',
    group: GRUPO_BT_LABEL,
    subtitle: 'Trifásico delta, 3 hilos',
    searchAliases: ['240', '240v', '240 delta', 'delta 3 hilos']
  },
  {
    value: '240 Δ/120 V',
    label: '240 Δ/120 V',
    group: GRUPO_BT_LABEL,
    subtitle: 'Trifásico delta punto medio, 4 hilos',
    searchAliases: ['240/120', '240 delta 120', '240 delta', 'delta abierta', 'punto medio', 'high leg']
  },
  {
    value: '240/480 V',
    label: '240/480 V',
    group: GRUPO_BT_LABEL,
    subtitle: 'Monofásico, 3 hilos',
    searchAliases: ['240/480', '480/240', '240/480v']
  },
  {
    value: '480 V',
    label: '480 V',
    group: GRUPO_BT_LABEL,
    subtitle: 'Trifásico delta, 3 hilos',
    searchAliases: ['480', '480v', '480 delta', 'delta 480']
  },
  {
    value: '480Y/277 V',
    label: '480Y/277 V',
    group: GRUPO_BT_LABEL,
    subtitle: 'Trifásico estrella, 4 hilos',
    searchAliases: ['480/277', '277/480', '480y', 'estrella', 'wye']
  },
  {
    value: '600 V',
    label: '600 V',
    group: GRUPO_BT_LABEL,
    subtitle: 'Trifásico industrial',
    searchAliases: ['600', '600v', '600 delta', 'trifasico industrial']
  }
];

export const UNIVERSAL_TENSIONES_MT = [
  {
    value: '2,4 kV (2.400 V)',
    label: '2,4 kV (2.400 V)',
    group: GRUPO_MT_LABEL,
    subtitle: 'Media Tensión 2.4 kV',
    searchAliases: ['2.4', '2,4', '2400', '2.400', '2.4 kv', '2,4 kv', '2400 v']
  },
  {
    value: '4,16 kV (4.160 V)',
    label: '4,16 kV (4.160 V)',
    group: GRUPO_MT_LABEL,
    subtitle: 'Media Tensión 4.16 kV',
    searchAliases: ['4.16', '4,16', '4160', '4.160', '4.16 kv', '4,16 kv', '4160 v']
  },
  {
    value: '4,8 kV (4.800 V)',
    label: '4,8 kV (4.800 V)',
    group: GRUPO_MT_LABEL,
    subtitle: 'Media Tensión 4.8 kV',
    searchAliases: ['4.8', '4,8', '4800', '4.800', '4.8 kv', '4,8 kv', '4800 v']
  },
  {
    value: '8,32 kV (8.320 V)',
    label: '8,32 kV (8.320 V)',
    group: GRUPO_MT_LABEL,
    subtitle: 'Media Tensión 8.32 kV',
    searchAliases: ['8.32', '8,32', '8320', '8.320', '8.32 kv', '8,32 kv', '8320y/4800']
  },
  {
    value: '12,47 kV (12.470 V)',
    label: '12,47 kV (12.470 V)',
    group: GRUPO_MT_LABEL,
    subtitle: 'Media Tensión 12.47 kV',
    searchAliases: ['12.47', '12,47', '12470', '12.470', '12.47 kv', '12,47 kv', '12470y/7200']
  },
  {
    value: '13,2 kV (13.200 V)',
    label: '13,2 kV (13.200 V)',
    group: GRUPO_MT_LABEL,
    subtitle: 'Media Tensión 13.2 kV',
    searchAliases: ['13.2', '13,2', '13200', '13.200', '13.2 kv', '13,2 kv', '13200 v']
  },
  {
    value: '13,8 kV (13.800 V)',
    label: '13,8 kV (13.800 V)',
    group: GRUPO_MT_LABEL,
    subtitle: 'Media Tensión 13.8 kV',
    searchAliases: ['13.8', '13,8', '13800', '13.800', '13.8 kv', '13,8 kv', '13800 v']
  },
  {
    value: '24,9 kV (24.900 V)',
    label: '24,9 kV (24.900 V)',
    group: GRUPO_MT_LABEL,
    subtitle: 'Media Tensión 24.9 kV',
    searchAliases: ['24.9', '2,49', '24900', '24.900', '24.9 kv', '24,9 kv', '24940']
  },
  {
    value: '34,5 kV (34.500 V)',
    label: '34,5 kV (34.500 V)',
    group: GRUPO_MT_LABEL,
    subtitle: 'Media Tensión 34.5 kV',
    searchAliases: ['34.5', '34,5', '34500', '34.500', '34.5 kv', '34,5 kv', '34500 v']
  }
];

export const UNIVERSAL_TENSIONES_TODAS = [
  ...UNIVERSAL_TENSIONES_BT,
  ...UNIVERSAL_TENSIONES_MT
];

export const UNIVERSAL_TENSIONES_TRAFO_PRIMARIA = [
  ...UNIVERSAL_TENSIONES_MT,
  ...UNIVERSAL_TENSIONES_BT
];

export const UNIVERSAL_TENSIONES_TRAFO_SECUNDARIA = [
  ...UNIVERSAL_TENSIONES_BT,
  ...UNIVERSAL_TENSIONES_MT
];

// ============================================================================
// 2. LISTAS NUMÉRICAS ORDENADAS PROGRESIVAMENTE
// ============================================================================
export const UNIVERSAL_VOLTAJES_FN = ['110 V', '115 V', '120 V', '127 V', '220 V', '277 V'];
export const UNIVERSAL_VOLTAJES_LL = ['208 V', '220 V', '240 V', '380 V', '440 V', '460 V', '480 V', '600 V'];
export const UNIVERSAL_FRECUENCIAS = ['50 Hz', '60 Hz', '400 Hz'];

export const UNIVERSAL_AMP_OPTIONS = [
  '10', '15', '20', '30', '40', '50', '60', '70', '80', '90',
  '100', '125', '150', '175', '200', '225', '250', '300', '350', '400', '500', 'N/A'
];

export const UNIVERSAL_BARRAS_AMP = [
  '100A', '125A', '150A', '200A', '225A', '250A', '300A', '400A',
  '500A', '600A', '800A', '1000A', '1200A', '1600A', '2000A', '2500A'
];

export const UNIVERSAL_PRESET_AMPERAJES = [
  '15 A', '20 A', '30 A', '40 A', '50 A', '60 A', '70 A', '80 A', '100 A',
  '125 A', '150 A', '175 A', '200 A', '225 A', '250 A', '300 A', '400 A',
  '500 A', '600 A', '800 A', '1000 A', '1200 A', '1600 A', '2000 A',
  '2500 A', '3200 A', '4000 A'
];

export const UNIVERSAL_PRESET_KVA = [
  '15 kVA', '25 kVA', '30 kVA', '37.5 kVA', '45 kVA', '50 kVA', '75 kVA',
  '100 kVA', '112.5 kVA', '150 kVA', '167 kVA', '200 kVA', '225 kVA',
  '250 kVA', '300 kVA', '500 kVA', '630 kVA', '750 kVA', '1000 kVA',
  '1250 kVA', '1500 kVA', '2000 kVA', '2500 kVA'
];

export const UNIVERSAL_PRESET_KW = [
  '10 kW', '15 kW', '20 kW', '30 kW', '40 kW', '50 kW', '60 kW', '80 kW',
  '100 kW', '120 kW', '150 kW', '200 kW', '250 kW', '300 kW', '400 kW',
  '500 kW', '600 kW', '800 kW', '1000 kW'
];

export const UNIVERSAL_CANTIDAD_POLOS_ESTANDAR = [
  4, 6, 8, 12, 16, 18, 24, 30, 32, 36, 42, 48, 54, 72, 84
];

// ============================================================================
// 3. CONDUCTORES Y ACOMETIDAS AGRUPADOS POR CALIBRE FÍSICO
// ============================================================================
const GRUPO_CALIBRES = 'Calibres Individuales (AWG / MCM)';
const GRUPO_ACOMETIDAS = 'Acometidas Armadas';

export const UNIVERSAL_CONDUCTORES = [
  { value: '14', label: '14 AWG', group: GRUPO_CALIBRES },
  { value: '12', label: '12 AWG', group: GRUPO_CALIBRES },
  { value: '10', label: '10 AWG', group: GRUPO_CALIBRES },
  { value: '8', label: '8 AWG', group: GRUPO_CALIBRES },
  { value: '6', label: '6 AWG', group: GRUPO_CALIBRES },
  { value: '4', label: '4 AWG', group: GRUPO_CALIBRES },
  { value: '2', label: '2 AWG', group: GRUPO_CALIBRES },
  { value: '1/0', label: '1/0 AWG', group: GRUPO_CALIBRES },
  { value: '2/0', label: '2/0 AWG', group: GRUPO_CALIBRES },
  { value: '3/0', label: '3/0 AWG', group: GRUPO_CALIBRES },
  { value: '4/0', label: '4/0 AWG', group: GRUPO_CALIBRES },
  { value: '250', label: '250 MCM', group: GRUPO_CALIBRES },
  { value: '350', label: '350 MCM', group: GRUPO_CALIBRES },
  { value: '500 MCM', label: '500 MCM', group: GRUPO_CALIBRES },
  { value: '2X12', label: '2X12', group: GRUPO_ACOMETIDAS },
  { value: '4X12', label: '4X12', group: GRUPO_ACOMETIDAS },
  { value: '3X8 TW', label: '3X8 TW', group: GRUPO_ACOMETIDAS },
  { value: '1X500', label: '1X500', group: GRUPO_ACOMETIDAS },
  { value: 'SOLIDO # 4', label: 'SOLIDO # 4', group: GRUPO_ACOMETIDAS },
  { value: 'N/A', label: 'N/A', group: GRUPO_ACOMETIDAS }
];

export const UNIVERSAL_PRESET_CONDUCTORES = [
  { value: '14 AWG (Cu)', label: '14 AWG (Cu)', group: GRUPO_CALIBRES },
  { value: '12 AWG (Cu)', label: '12 AWG (Cu)', group: GRUPO_CALIBRES },
  { value: '10 AWG (Cu)', label: '10 AWG (Cu)', group: GRUPO_CALIBRES },
  { value: '8 AWG (Cu)', label: '8 AWG (Cu)', group: GRUPO_CALIBRES },
  { value: '6 AWG (Cu)', label: '6 AWG (Cu)', group: GRUPO_CALIBRES },
  { value: '4 AWG (Cu)', label: '4 AWG (Cu)', group: GRUPO_CALIBRES },
  { value: '2 AWG (Cu)', label: '2 AWG (Cu)', group: GRUPO_CALIBRES },
  { value: '1/0 AWG (Cu)', label: '1/0 AWG (Cu)', group: GRUPO_CALIBRES },
  { value: '2/0 AWG (Cu)', label: '2/0 AWG (Cu)', group: GRUPO_CALIBRES },
  { value: '3/0 AWG (Cu)', label: '3/0 AWG (Cu)', group: GRUPO_CALIBRES },
  { value: '4/0 AWG (Cu)', label: '4/0 AWG (Cu)', group: GRUPO_CALIBRES },
  { value: '250 MCM (Cu)', label: '250 MCM (Cu)', group: GRUPO_CALIBRES },
  { value: '300 MCM (Cu)', label: '300 MCM (Cu)', group: GRUPO_CALIBRES },
  { value: '350 MCM (Cu)', label: '350 MCM (Cu)', group: GRUPO_CALIBRES },
  { value: '400 MCM (Cu)', label: '400 MCM (Cu)', group: GRUPO_CALIBRES },
  { value: '500 MCM (Cu)', label: '500 MCM (Cu)', group: GRUPO_CALIBRES },
  { value: '3x 1/0 AWG + 1x #2 AWG (N) + 1x #6 AWG (Tierra)', label: '3x 1/0 AWG + 1x #2 AWG (N) + 1x #6 AWG (Tierra)', group: GRUPO_ACOMETIDAS },
  { value: '3x 3/0 AWG + 1x 1/0 AWG (N) + 1x #4 AWG (Tierra)', label: '3x 3/0 AWG + 1x 1/0 AWG (N) + 1x #4 AWG (Tierra)', group: GRUPO_ACOMETIDAS },
  { value: '3x 250 MCM + 1x 2/0 AWG (N) + 1x #2 AWG (Tierra)', label: '3x 250 MCM + 1x 2/0 AWG (N) + 1x #2 AWG (Tierra)', group: GRUPO_ACOMETIDAS },
  { value: '3x 350 MCM + 1x 4/0 AWG (N) + 1x 1/0 AWG (Tierra)', label: '3x 350 MCM + 1x 4/0 AWG (N) + 1x 1/0 AWG (Tierra)', group: GRUPO_ACOMETIDAS },
  { value: '3x 500 MCM + 1x 250 MCM (N) + 1x 2/0 AWG (Tierra)', label: '3x 500 MCM + 1x 250 MCM (N) + 1x 2/0 AWG (Tierra)', group: GRUPO_ACOMETIDAS },
  { value: '2x (3x 500 MCM) + 2x (1x 250 MCM N) + 1x 4/0 AWG (Tierra)', label: '2x (3x 500 MCM) + 2x (1x 250 MCM N) + 1x 4/0 AWG (Tierra)', group: GRUPO_ACOMETIDAS }
];

export const UNIVERSAL_ACOMETIDAS = [
  '3X #2 + 1X #4',
  '3X 1/0 + 1X #2',
  '3X 2/0 + 1X 1/0',
  '3X 3/0 + 1X 2/0',
  '3X 4/0 + 1X 3/0',
  '3X 250 MCM + 1X 1/0',
  '3X 350 MCM + 1X 2/0',
  '3X 500 MCM + 1X 4/0',
  '2X (3X 500 MCM)'
];

// ============================================================================
// 4. LISTAS ALFABÉTICAS A → Z (MARCAS, TIPOS, UBICACIONES, CANALIZACIONES)
// ============================================================================
export const UNIVERSAL_MARCAS_BREAKER = sortOptionsByMode(
  ['GE', 'EATON', 'ABB', 'INESLA', 'MG', 'SQUARE D', 'SIEMENS', 'CUTLER-HAMMER', 'N/A'],
  'alpha'
);

export const UNIVERSAL_PRESET_MARCAS = sortOptionsByMode([
  'SCHNEIDER ELECTRIC',
  'SQUARE D',
  'SIEMENS',
  'ABB',
  'EATON / CUTLER-HAMMER',
  'GENERAL ELECTRIC (GE)',
  'LEGRAND',
  'MITSUBISHI ELECTRIC',
  'CHINT ELECTRIC',
  'WEG',
  'RITTAL',
  'CUMMINS',
  'CATERPILLAR (CAT)',
  'KOHLER',
  'GENERAC',
  'SDMO',
  'YUYE / YES1',
  'SOCOMEC',
  'ASCO',
  'BTICINO'
], 'alpha');

export const UNIVERSAL_MARCAS_TRAFO = sortOptionsByMode([
  'ABB',
  'CAIVET',
  'CHINT',
  'COOPER POWER',
  'EATON',
  'GE',
  'HOWARD INDUSTRIES',
  'INATRA',
  'MAGNETRON',
  'PROLEC GE',
  'SCHNEIDER ELECTRIC',
  'SIEMENS',
  'WEG'
], 'alpha');

export const UNIVERSAL_TIPO_BREAKER_OPTIONS = sortOptionsByMode([
  'THQC', 'THQL', 'TQ', 'TQD', 'M35', 'A2C', 'NS', 'TED32', 'M51', 'TM250', 'QO',
  'TERMOMAGNETICO', 'CAJA_MOLDADA', 'N/A'
], 'alpha');

export const UNIVERSAL_BREAKER_TIPOS = sortOptionsByMode([
  'TERMOMAGNÉTICO (MCB - CAJA MOLDEADA)',
  'ELECTRÓNICO CON MICROLÓGICA (MCCB)',
  'POTENCIA EN AIRE (ACB - BASTIDOR ABIERTO)',
  'DIFERENCIAL (ID / RCCB / GFCI)',
  'SECCIONADOR BAJO CARGA',
  'GUARDAMOTOR MAGNÉTICO/TÉRMICO'
], 'alpha');

export const UNIVERSAL_UBICACIONES = sortOptionsByMode([
  'ÁREA EXTERIOR',
  'AZOTEA / SALA DE MÁQUINAS',
  'CASETA DE GENERACIÓN',
  'MEZZANINA',
  'PATIO DE TRANSFORMADORES',
  'PISO 1',
  'PISO 2',
  'PISO 3',
  'PLANTA BAJA (PB)',
  'SALA DE BOMBAS / HIDRONEUMÁTICO',
  'SALA ELÉCTRICA N° 1',
  'SALA ELÉCTRICA N° 2',
  'SÓTANO - SALA TÉCNICA PRINCIPAL'
], 'alpha');

export const UNIVERSAL_CANALIZACIONES = sortOptionsByMode([
  'Bandeja Portacables',
  'Conduit EMT (Tubería Metálica Liviana)',
  'Conduit IMC / RGS (Tubería Metálica Pesada)',
  'Conduit PVC Pesado (Subterráneo/Embutido)',
  'Ducto Barra (Busway)',
  'Tubería Flexible Liquid-Tight'
], 'alpha');

export const UNIVERSAL_CONEXIONES_TRAFO = sortOptionsByMode([
  'DYn11 (DELTA - ESTRELLA CON NEUTRO)',
  'YNyn0 (ESTRELLA - ESTRELLA CON NEUTRO)',
  'DD0 (DELTA - DELTA)',
  'YNd11 (ESTRELLA CON NEUTRO - DELTA)',
  'DELTA ABIERTA'
], 'alpha');

// ============================================================================
// 5. CATÁLOGO UNIVERSAL DE ARTEFACTOS DEL CENSO DE CARGA (BD + FALLBACK LOCAL)
// ============================================================================
export const UNIVERSAL_CATALOGO_ARTEFACTOS_BASE = Array.isArray(catalogoCensoFallback?.artefactos)
  ? catalogoCensoFallback.artefactos
  : [];

/**
 * Devuelve la lista efectiva de artefactos (priorizando los de PostgreSQL del store
 * y usando el catálogo base local de 251 artefactos si aún no se hidrata o está offline).
 */
export function resolveCatalogoArtefactos(catalogoStore = []) {
  if (Array.isArray(catalogoStore) && catalogoStore.length > 0) {
    return catalogoStore;
  }
  return UNIVERSAL_CATALOGO_ARTEFACTOS_BASE;
}

/**
 * Construye las opciones agrupadas por categoría y ordenadas A → Z para CustomCombobox
 * usando el formato universal { value, label, group, subtitle, searchAliases }.
 */
export function buildCatalogoArtefactosOptions(catalogoStore = [], catFiltro = 'TODAS') {
  const source = resolveCatalogoArtefactos(catalogoStore);
  const filtered = source.filter(
    (a) => a && a.nombre && (catFiltro === 'TODAS' || a.categoria === catFiltro)
  );

  // Ordenar primero por categoría A → Z para que los encabezados sticky aparezcan en orden alfabético
  const sortedByCat = [...filtered].sort((a, b) => {
    const catCmp = String(a.categoria || 'General').localeCompare(
      String(b.categoria || 'General'),
      'es',
      { numeric: true, sensitivity: 'base' }
    );
    if (catCmp !== 0) return catCmp;
    return String(a.nombre || '').localeCompare(String(b.nombre || ''), 'es', {
      numeric: true,
      sensitivity: 'base'
    });
  });

  const mapped = sortedByCat.map((a) => ({
    value: a.nombre,
    label: a.nombre,
    group: a.categoria || 'General',
    subtitle: `${a.watts ?? 0} W · ${a.horasDia ?? 0} h/día`,
    searchAliases: [
      a.categoria || '',
      `${a.watts ?? 0}W`,
      `${a.watts ?? 0} W`,
      a.slug || ''
    ].filter(Boolean)
  }));

  return sortOptionsByMode(mapped, 'alpha');
}

// ============================================================================
// 6. LISTAS MAESTRAS PARA VARIADORES DE FRECUENCIA (VFD / VSD) Y MOTORES
// ============================================================================
export const UNIVERSAL_VFD_MARCAS = sortOptionsByMode([
  'ABB',
  'ALLEN-BRADLEY',
  'DANFOSS',
  'DELTA',
  'EATON',
  'HEBEI JERRY',
  'SCHNEIDER ELECTRIC',
  'SIEMENS',
  'TOP',
  'WEG',
  'YASKAWA'
], 'alpha');

export const UNIVERSAL_VFD_PULSOS = [
  '6 Pulsos',
  '12 Pulsos',
  '18 Pulsos',
  'AFE (Active Front End)',
  'N/A'
];

export const UNIVERSAL_VFD_FILTRO_TIPOS = [
  'Filtro dV/dt',
  'Filtro Senoidal (Sine Wave)',
  'Reactor de Salida (Carga)',
  'Reactor de Línea (Entrada)',
  'Filtro Pasivo de Armónicos',
  'Filtro Activo',
  'Ninguno'
];

export const UNIVERSAL_VFD_REACTOR_PCT = [
  '2%',
  '3%',
  '4%',
  '5%',
  'N/A'
];

export const UNIVERSAL_VFD_CABLE_TIPOS = [
  'Cable VFD Apantallado (Shielded)',
  'Cable Flexible / Portátil (SOOW / W / G-GC)',
  'THHN / THWN-2',
  'XHHW-2',
  'Armado (MC / Teck)'
];

export const UNIVERSAL_VFD_CANALIZACIONES = [
  'Bandeja Portacables',
  'Tubería Conduit',
  'Trinchera / Subterráneo',
  'Superficial / Tendido en Terreno',
  'Aéreo'
];

export const UNIVERSAL_VFD_ESTADO_CABLEADO = [
  'Conforme',
  'Tendido sin canalización / expuesto',
  'Enrollado con longitud excedente',
  'Con empalmes',
  'Aislamiento deteriorado'
];

export const UNIVERSAL_VFD_GABINETES = [
  'NEMA 1',
  'NEMA 3R',
  'NEMA 4',
  'NEMA 4X',
  'IP20',
  'IP54',
  'IP65'
];

export const UNIVERSAL_VFD_VENTILACION = [
  'Forzada',
  'Natural',
  'Aire Acondicionado'
];

export const UNIVERSAL_MOTOR_AISLAMIENTO = [
  'Clase B (130 °C)',
  'Clase F (155 °C)',
  'Clase H (180 °C)',
  'Inverter Duty (NEMA MG1 Parte 31)'
];

export const UNIVERSAL_MOTOR_APLICACIONES = [
  'Agitador',
  'Bomba BCP',
  'Bomba Centrífuga',
  'Compresor',
  'Ventilador',
  'Otro'
];

export const UNIVERSAL_MOTOR_MARCAS = sortOptionsByMode([
  'ABB',
  'BALDOR',
  'MARATHON',
  'SIEMENS',
  'TECO-WESTINGHOUSE',
  'US MOTORS',
  'WEG'
], 'alpha');
