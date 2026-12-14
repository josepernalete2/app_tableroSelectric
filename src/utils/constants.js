import {
  UNIVERSAL_AMP_OPTIONS,
  UNIVERSAL_CONDUCTORES,
  UNIVERSAL_MARCAS_BREAKER,
  UNIVERSAL_TIPO_BREAKER_OPTIONS,
  UNIVERSAL_CANTIDAD_POLOS_ESTANDAR,
  UNIVERSAL_FRECUENCIAS,
  UNIVERSAL_BARRAS_AMP,
  UNIVERSAL_VOLTAJES_FN,
  UNIVERSAL_VOLTAJES_LL,
  UNIVERSAL_ACOMETIDAS
} from './universalLists';

export const AMP_OPTIONS = UNIVERSAL_AMP_OPTIONS;
export const COND_OPTIONS = UNIVERSAL_CONDUCTORES;
export const MARCA_OPTIONS = UNIVERSAL_MARCAS_BREAKER;
export const TIPO_OPTIONS = UNIVERSAL_TIPO_BREAKER_OPTIONS;

/**
 * ============================================================================
 * CLASIFICACIÓN TÉCNICA NORMALIZADA DE TABLEROS ELÉCTRICOS (AUDITORÍA)
 * ============================================================================
 */

// 1. Capacidades (Número de Polos / Fases de alimentación)
export const TABLERO_CAPACIDADES_POLOS = [
  'Monopolar (1F)',
  'Bipolar (2F)',
  'Tripolar (3F)',
  'Tetrapolar (3F-N)',
  'Pentapolar (3F-N-T)'
];

// 2. Cantidad de Polos (Opciones normalizadas estrictas)
export const TABLERO_CANTIDAD_POLOS_ESTANDAR = UNIVERSAL_CANTIDAD_POLOS_ESTANDAR;

// 3. Uso Eléctrico (Función Principal con Siglas)
export const TABLERO_USO_ELECTRICO = [
  'TG (Tablero General)',
  'TDF (Tablero de Distribución y Fuerza)',
  'TAA (Tablero de Alumbrado y Artefactos)',
  'TCE (Tablero de Circuitos Esenciales / Emergencia)',
  'TC (Tablero de Control / Automatización)'
];

// 4. Montaje y Accesibilidad (Protección Mecánica)
export const TABLERO_MONTAJE_OPCIONES = [
  'Empotrar / Embutir',
  'Superficial',
  'Autosoportado (Gabinete de Piso / Switchgear)'
];

// 5. Nivel de Hermeticidad (Protección Ambiental NEMA / IP)
export const TABLERO_HERMETICIDAD_NEMA_IP = [
  'Uso Interior Seco (NEMA 1 / IP20)',
  'A prueba de Goteo / Lluvia Ligera (NEMA 2 / IP22)',
  'Resistente a la Intemperie (NEMA 3R / IP54 - IP55)',
  'Hermético al Agua y Polvo (NEMA 4 / 4X / IP65 - IP66)',
  'A prueba de Explosión (NEMA 7 / 9 / IP67)'
];

/**
 * ============================================================================
 * NORMATIVA TÉCNICA ELÉCTRICA VENEZOLANA - NORMA COVENIN 159:1997
 * "Tensiones normales en sistemas de distribución y utilización de energía eléctrica"
 * Comisión Venezolana de Normas Industriales (FONDONORMA / CODELECTRA)
 * ============================================================================
 * 
 * 1. BAJA TENSIÓN (Desde 120 V hasta 600 V):
 *    - Monofásico 2 hilos: 120 V
 *    - Bifásico 2 hilos: 240 V
 *    - Bifásico 3 hilos: 120/240 V y 240/480 V
 *    - Trifásico 4 hilos (Conexión Estrella): 208Y/120 V y 480Y/277 V
 *    - Trifásico 3 hilos (Conexión Delta): 240▲, 480▲ y 600▲
 * 
 * 2. MEDIA TENSIÓN (Mayor que 600 V hasta 34,5 kV):
 *    - Sistemas trifásicos de 3 hilos: 2400 V, 4800 V, 13800 V, 34500 V
 *    - Sistemas trifásicos de 4 hilos: 8320Y/4800 V, 12470Y/7200 V, 24000Y/13800 V, 24940Y/14400 V, 34500Y/19920 V
 */

// 1. BAJA TENSIÓN (Hasta 1.000 V) - COVENIN 159:1997 / CEN 200 (Formato Estándar Descriptivo)
export const TENSIONES_COVENIN_159_BT = [
  '120 V (Monofásico, 2 hilos)',
  '120/240 V (Monofásico, 3 hilos)',
  '208Y/120 V (Trifásico en estrella, 4 hilos)',
  '240 V (Trifásico en delta, 3 hilos)',
  '240 Δ/120 V (Trifásico en delta punto medio aterrizado, 4 hilos)',
  '240/480 V (Monofásico, 3 hilos)',
  '480 V (Trifásico en delta, 3 hilos)',
  '480Y/277 V (Trifásico en estrella, 4 hilos)',
  '600 V (Trifásico)'
];

// Valores directos / compactos de Baja Tensión (COVENIN 159:1997 / CEN 200)
export const TENSIONES_COVENIN_159_BT_VALORES = [
  '120 V',
  '120/240 V',
  '208Y/120 V',
  '240 V',
  '240 Δ/120 V',
  '240/480 V',
  '480 V',
  '480Y/277 V',
  '600 V'
];

// 2. MEDIA TENSIÓN (Mayor a 1.000 V hasta 34,5 kV) - COVENIN 159:1997 / CEN 200 (Formato Estándar)
export const TENSIONES_COVENIN_159_MT = [
  '2,4 kV (2.400 V)',
  '4,16 kV (4.160 V)',
  '4,8 kV (4.800 V)',
  '8,32 kV (8.320 V)',
  '12,47 kV (12.470 V)',
  '13,2 kV (13.200 V)',
  '13,8 kV (13.800 V)',
  '24,9 kV (24.900 V)',
  '34,5 kV (34.500 V)'
];

// Valores directos / compactos de Media Tensión (COVENIN 159:1997 / CEN 200)
export const TENSIONES_COVENIN_159_MT_VALORES = [
  '2.4 kV',
  '4.16 kV',
  '4.8 kV',
  '8.32 kV',
  '12.47 kV',
  '13.2 kV',
  '13.8 kV',
  '24.9 kV',
  '34.5 kV'
];

// Catálogo Consolidado de Todas las Tensiones Normalizadas
export const TENSIONES_COVENIN_TODAS = [
  ...TENSIONES_COVENIN_159_BT,
  ...TENSIONES_COVENIN_159_MT
];

export const TENSIONES_COVENIN_TODAS_VALORES = [
  ...TENSIONES_COVENIN_159_BT_VALORES,
  ...TENSIONES_COVENIN_159_MT_VALORES
];

/**
 * Catálogo Maestro Estructurado bajo Norma COVENIN 159:1997 / CEN 200
 * Con metadatos completos para categorización, validación y búsqueda tolerante.
 */
export const CATALOGO_COVENIN_159 = [
  // --- BAJA TENSIÓN (Hasta 1.000 V) ---
  {
    id: 'bt-120-1f-2h',
    valor: '120 V',
    label: '120 V (Monofásico, 2 hilos)',
    rango: 'BT',
    rangoTexto: 'Baja Tensión',
    subgrupo: 'Monofásico 2 hilos',
    sistema: 'Monofásico, 2 hilos',
    fases: '1Φ',
    hilos: 2,
    conexion: 'L-N',
    norma: 'COVENIN 159:1997 / CEN 200',
    alias: ['120V', '120', '1F-2H', 'Monofásico 120', 'Monofasico 120']
  },
  {
    id: 'bt-120-240-1f-3h',
    valor: '120/240 V',
    label: '120/240 V (Monofásico, 3 hilos)',
    rango: 'BT',
    rangoTexto: 'Baja Tensión',
    subgrupo: 'Monofásico 3 hilos',
    sistema: 'Monofásico, 3 hilos',
    fases: '1Φ',
    hilos: 3,
    conexion: 'L-L-N',
    norma: 'COVENIN 159:1997 / CEN 200',
    alias: ['120/240', '240/120 V', '120/240V', 'Monofásico 120/240', 'Bifásico 120/240']
  },
  {
    id: 'bt-208y-120-3f-4h',
    valor: '208Y/120 V',
    label: '208Y/120 V (Trifásico en estrella, 4 hilos)',
    rango: 'BT',
    rangoTexto: 'Baja Tensión',
    subgrupo: 'Trifásico en estrella (4 hilos)',
    sistema: 'Trifásico en estrella, 4 hilos',
    fases: '3Φ',
    hilos: 4,
    conexion: 'Estrella',
    norma: 'COVENIN 159:1997 / CEN 200',
    alias: ['120/208 V', '208/120 V', '120/208', '208/120', '208Y', '208V', '208', 'Estrella', 'Y', 'Wye']
  },
  {
    id: 'bt-240-3f-3h',
    valor: '240 V',
    label: '240 V (Trifásico en delta, 3 hilos)',
    rango: 'BT',
    rangoTexto: 'Baja Tensión',
    subgrupo: 'Trifásico en delta (3 hilos)',
    sistema: 'Trifásico en delta, 3 hilos',
    fases: '3Φ',
    hilos: 3,
    conexion: 'Delta',
    norma: 'COVENIN 159:1997 / CEN 200',
    alias: ['240V', '240', '240▲', '240 delta', '240V Delta', '240 V Delta', 'Delta 240', 'Triángulo']
  },
  {
    id: 'bt-240-delta-120-3f-4h',
    valor: '240 Δ/120 V',
    label: '240 Δ/120 V (Trifásico en delta punto medio aterrizado, 4 hilos)',
    rango: 'BT',
    rangoTexto: 'Baja Tensión',
    subgrupo: 'Trifásico en delta (4 hilos)',
    sistema: 'Trifásico en delta punto medio aterrizado, 4 hilos',
    fases: '3Φ',
    hilos: 4,
    conexion: 'Delta',
    norma: 'COVENIN 159:1997 / CEN 200',
    alias: ['240/120', '240/120 V', '240 delta 120', '240 delta', 'Delta abierta', 'Punto medio aterrizado', 'High-leg']
  },
  {
    id: 'bt-240-480-1f-3h',
    valor: '240/480 V',
    label: '240/480 V (Monofásico, 3 hilos)',
    rango: 'BT',
    rangoTexto: 'Baja Tensión',
    subgrupo: 'Monofásico 3 hilos',
    sistema: 'Monofásico, 3 hilos',
    fases: '1Φ',
    hilos: 3,
    conexion: 'L-L-N',
    norma: 'COVENIN 159:1997 / CEN 200',
    alias: ['240/480', '480/240 V', '240/480V', 'Monofásico 240/480', 'Bifásico 240/480']
  },
  {
    id: 'bt-480-3f-3h',
    valor: '480 V',
    label: '480 V (Trifásico en delta, 3 hilos)',
    rango: 'BT',
    rangoTexto: 'Baja Tensión',
    subgrupo: 'Trifásico en delta (3 hilos)',
    sistema: 'Trifásico en delta, 3 hilos',
    fases: '3Φ',
    hilos: 3,
    conexion: 'Delta',
    norma: 'COVENIN 159:1997 / CEN 200',
    alias: ['480V', '480', '480▲', '480 delta', '480V Delta', '480 V Delta', 'Delta 480', 'Triángulo']
  },
  {
    id: 'bt-480y-277-3f-4h',
    valor: '480Y/277 V',
    label: '480Y/277 V (Trifásico en estrella, 4 hilos)',
    rango: 'BT',
    rangoTexto: 'Baja Tensión',
    subgrupo: 'Trifásico en estrella (4 hilos)',
    sistema: 'Trifásico en estrella, 4 hilos',
    fases: '3Φ',
    hilos: 4,
    conexion: 'Estrella',
    norma: 'COVENIN 159:1997 / CEN 200',
    alias: ['277/480 V', '480/277 V', '277/480', '480/277', '480Y', '480V', 'Estrella', 'Y', 'Wye']
  },
  {
    id: 'bt-600-3f-3h',
    valor: '600 V',
    label: '600 V (Trifásico)',
    rango: 'BT',
    rangoTexto: 'Baja Tensión',
    subgrupo: 'Trifásico (3 hilos)',
    sistema: 'Trifásico',
    fases: '3Φ',
    hilos: 3,
    conexion: 'Delta',
    norma: 'COVENIN 159:1997 / CEN 200',
    alias: ['600V', '600', '600▲', '600 delta', '600V Delta', '600 V Delta', 'Delta 600', 'Triángulo']
  },

  // --- MEDIA TENSIÓN (Mayor a 1.000 V hasta 34,5 kV) ---
  {
    id: 'mt-2400-3f',
    valor: '2.4 kV',
    label: '2,4 kV (2.400 V)',
    rango: 'MT',
    rangoTexto: 'Media Tensión',
    subgrupo: 'Media Tensión (>1.000 V - 34,5 kV)',
    sistema: 'Media Tensión — 2,4 kV (2.400 V)',
    fases: '3Φ',
    hilos: 3,
    conexion: 'Trifásico 3 hilos',
    norma: 'COVENIN 159:1997 / CEN 200',
    alias: ['2.4', '2,4', '2400', '2.400', '2.4 kV', '2,4 kV', '2400 V', '2400V', '2.4kV']
  },
  {
    id: 'mt-4160-3f',
    valor: '4.16 kV',
    label: '4,16 kV (4.160 V)',
    rango: 'MT',
    rangoTexto: 'Media Tensión',
    subgrupo: 'Media Tensión (>1.000 V - 34,5 kV)',
    sistema: 'Media Tensión — 4,16 kV (4.160 V)',
    fases: '3Φ',
    hilos: 3,
    conexion: 'Trifásico 3 hilos',
    norma: 'COVENIN 159:1997 / CEN 200',
    alias: ['4.16', '4,16', '4160', '4.160', '4.16 kV', '4,16 kV', '4160 V', '4160V', '4.16kV']
  },
  {
    id: 'mt-4800-3f',
    valor: '4.8 kV',
    label: '4,8 kV (4.800 V)',
    rango: 'MT',
    rangoTexto: 'Media Tensión',
    subgrupo: 'Media Tensión (>1.000 V - 34,5 kV)',
    sistema: 'Media Tensión — 4,8 kV (4.800 V)',
    fases: '3Φ',
    hilos: 3,
    conexion: 'Trifásico 3 hilos',
    norma: 'COVENIN 159:1997 / CEN 200',
    alias: ['4.8', '4,8', '4800', '4.800', '4.8 kV', '4,8 kV', '4800 V', '4800V', '4.8kV']
  },
  {
    id: 'mt-8320-3f',
    valor: '8.32 kV',
    label: '8,32 kV (8.320 V)',
    rango: 'MT',
    rangoTexto: 'Media Tensión',
    subgrupo: 'Media Tensión (>1.000 V - 34,5 kV)',
    sistema: 'Media Tensión — 8,32 kV (8.320 V)',
    fases: '3Φ',
    hilos: 4,
    conexion: 'Estrella',
    norma: 'COVENIN 159:1997 / CEN 200',
    alias: ['8.32', '8,32', '8320', '8.320', '8.32 kV', '8,32 kV', '8320 V', '8320Y/4800 V', '8320Y']
  },
  {
    id: 'mt-12470-3f',
    valor: '12.47 kV',
    label: '12,47 kV (12.470 V)',
    rango: 'MT',
    rangoTexto: 'Media Tensión',
    subgrupo: 'Media Tensión (>1.000 V - 34,5 kV)',
    sistema: 'Media Tensión — 12,47 kV (12.470 V)',
    fases: '3Φ',
    hilos: 4,
    conexion: 'Estrella',
    norma: 'COVENIN 159:1997 / CEN 200',
    alias: ['12.47', '12,47', '12470', '12.470', '12.47 kV', '12,47 kV', '12470 V', '12470Y/7200 V', '12470Y']
  },
  {
    id: 'mt-13200-3f',
    valor: '13.2 kV',
    label: '13,2 kV (13.200 V)',
    rango: 'MT',
    rangoTexto: 'Media Tensión',
    subgrupo: 'Media Tensión (>1.000 V - 34,5 kV)',
    sistema: 'Media Tensión — 13,2 kV (13.200 V)',
    fases: '3Φ',
    hilos: 3,
    conexion: 'Trifásico 3 hilos',
    norma: 'COVENIN 159:1997 / CEN 200',
    alias: ['13.2', '13,2', '13200', '13.200', '13.2 kV', '13,2 kV', '13200 V', '13200V', '13.2kV']
  },
  {
    id: 'mt-13800-3f',
    valor: '13.8 kV',
    label: '13,8 kV (13.800 V)',
    rango: 'MT',
    rangoTexto: 'Media Tensión',
    subgrupo: 'Media Tensión (>1.000 V - 34,5 kV)',
    sistema: 'Media Tensión — 13,8 kV (13.800 V)',
    fases: '3Φ',
    hilos: 3,
    conexion: 'Trifásico 3 hilos',
    norma: 'COVENIN 159:1997 / CEN 200',
    alias: ['13.8', '13,8', '13800', '13.800', '13.8 kV', '13,8 kV', '13800 V', '13800V', '13.8kV']
  },
  {
    id: 'mt-24900-3f',
    valor: '24.9 kV',
    label: '24,9 kV (24.900 V)',
    rango: 'MT',
    rangoTexto: 'Media Tensión',
    subgrupo: 'Media Tensión (>1.000 V - 34,5 kV)',
    sistema: 'Media Tensión — 24,9 kV (24.900 V)',
    fases: '3Φ',
    hilos: 4,
    conexion: 'Estrella',
    norma: 'COVENIN 159:1997 / CEN 200',
    alias: ['24.9', '24,9', '24900', '24.900', '24.9 kV', '24,9 kV', '24900 V', '24940Y/14400 V', '24940']
  },
  {
    id: 'mt-34500-3f',
    valor: '34.5 kV',
    label: '34,5 kV (34.500 V)',
    rango: 'MT',
    rangoTexto: 'Media Tensión',
    subgrupo: 'Media Tensión (>1.000 V - 34,5 kV)',
    sistema: 'Media Tensión — 34,5 kV (34.500 V)',
    fases: '3Φ',
    hilos: 3,
    conexion: 'Trifásico 3 hilos',
    norma: 'COVENIN 159:1997 / CEN 200',
    alias: ['34.5', '34,5', '34500', '34.500', '34.5 kV', '34,5 kV', '34500 V', '34500V', '34.5kV', '34500Y/19920 V']
  }
];

export const FRECUENCIAS_NORMALIZADAS = UNIVERSAL_FRECUENCIAS;
export const POLOS_TRANSFERENCIA = ['2P', '3P', '4P'];

export const VALID_TIPOS_ELEMENTO = [
  'TABLERO', 'PUNTO_SUMINISTRO', 'SUBESTACION', 'TRANSFORMADOR',
  'GENERADOR', 'TRANSFER', 'PUNTO_MEDICION',
  'CCM', 'BANCO_CONDENSADOR', 'VARIADOR_FRECUENCIA', 'AMBIENTAL_FISICA', 'TERMOGRAFICA',
  'SISTEMA_ATERRAMIENTO', 'TANQUE_COMBUSTIBLE', 'OTRO'
];

export const BARRAS_AMP_OPTIONS = UNIVERSAL_BARRAS_AMP;
export const VOLTAJE_FN_OPTIONS = UNIVERSAL_VOLTAJES_FN;
export const VOLTAJE_LL_OPTIONS = UNIVERSAL_VOLTAJES_LL;
export const ACOMETIDA_OPTIONS = UNIVERSAL_ACOMETIDAS;

export function cleanTipoElemento(tipo) {
  if (!tipo || typeof tipo !== 'string') return 'TABLERO';
  const clean = tipo.trim().toUpperCase();
  return VALID_TIPOS_ELEMENTO.includes(clean) ? clean : 'TABLERO';
}

