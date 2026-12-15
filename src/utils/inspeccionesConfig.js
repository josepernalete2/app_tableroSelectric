/**
 * ============================================================================
 * CATÁLOGO Y MOTOR DE LAS 4 INSPECCIONES TÉCNICAS ESPECIALIZADAS
 * ============================================================================
 * - AMBIENTAL_FISICA      (Prefijo: AMB -> AMB-1, AMB-2...)
 * - TERMOGRAFICA          (Prefijo: TER -> TER-1, TER-2...)
 * - SISTEMA_ATERRAMIENTO  (Prefijo: PAT -> PAT-1, PAT-2...)
 * - TANQUE_COMBUSTIBLE    (Prefijo: TK  -> TK-1, TK-2...)
 *
 * Registros legados con tipoElemento === 'SUBESTACION' se normalizan a 'AMBIENTAL_FISICA'.
 */

export const ESTADO_CHECKLIST_OPTIONS = [
  { id: 'B', short: 'B', label: 'Bueno' },
  { id: 'R', short: 'R', label: 'Regular' },
  { id: 'M', short: 'M', label: 'Malo' },
  { id: 'NA', short: 'N/A', label: 'N/A' }
];

export const ESTADO_CHECKLIST_LABELS = {
  B: 'Bueno',
  R: 'Regular',
  M: 'Malo',
  NA: 'N/A'
};

export const INSPECCIONES_CONFIG = {
  AMBIENTAL_FISICA: {
    tipoElemento: 'AMBIENTAL_FISICA',
    prefix: 'AMB',
    titulo: 'Inspección Ambiental y Física',
    tituloCorto: 'Ambiental / Física',
    normativa: 'COVENIN 200 / NFPA 70E',
    accent: 'emerald',
    secciones: [
      {
        id: 'entorno_seguridad',
        titulo: 'Sección 1 — Entorno, Acceso y Seguridad',
        preguntas: [
          { key: 'accesosPuertas', label: 'Estado de accesos, puertas, cerraduras y vías de evacuación' },
          { key: 'senalizacionSeguridad', label: 'Señalización de riesgo eléctrico y prohibición de paso' },
          { key: 'cercaCerramiento', label: 'Condición de cerca perimetral / cerramiento / muros' },
          { key: 'ordenLimpieza', label: 'Orden, limpieza y ausencia de objetos almacenados indebidamente' },
          { key: 'malezaDrenaje', label: 'Control de maleza, plagas y drenaje de aguas' }
        ]
      },
      {
        id: 'condiciones_infraestructura',
        titulo: 'Sección 2 — Condiciones Ambientales e Infraestructura Física',
        preguntas: [
          { key: 'ventilacionTemp', label: 'Ventilación natural/forzada y control de temperatura ambiente' },
          { key: 'humedadFiltraciones', label: 'Ausencia de humedad, filtraciones o condensación' },
          { key: 'pisosBases', label: 'Estado de pisos, bases de concreto y canaletas' },
          { key: 'estructurasCorrosion', label: 'Estructuras metálicas, soportes y tornillería (sin corrosión/óxido)' },
          { key: 'iluminacion', label: 'Sistema de iluminación normal y de emergencia' },
          { key: 'extintores', label: 'Extintores vigentes y adecuados (CO₂ / PQS) con acceso libre' }
        ]
      }
    ]
  },

  TERMOGRAFICA: {
    tipoElemento: 'TERMOGRAFICA',
    prefix: 'TER',
    titulo: 'Inspección Termográfica (IR)',
    tituloCorto: 'Termográfica',
    normativa: 'NETA MTS / NFPA 70B',
    accent: 'orange',
    secciones: [
      {
        id: 'evaluacion_termica',
        titulo: 'Checklist de Evaluación Termográfica',
        preguntas: [
          { key: 'conexionesAcometida', label: 'Conexiones y borneras de acometida sin sobrecalentamiento' },
          { key: 'interruptoresFusibles', label: 'Interruptores principales, derivados y fusibles en rango térmico normal' },
          { key: 'barrajes', label: 'Baruajes de fase y neutro con distribución térmica balanceada' },
          { key: 'conductoresEmpalmes', label: 'Conductores, terminales y empalmes sin puntos calientes anómalos' },
          { key: 'equiposCarcasa', label: 'Transformadores / equipos auxiliares sin calentamiento anormal en carcasa o bushings' },
          { key: 'balanceFases', label: 'Ausencia de desbalance térmico entre fases (L1 / L2 / L3)' }
        ]
      }
    ]
  },

  SISTEMA_ATERRAMIENTO: {
    tipoElemento: 'SISTEMA_ATERRAMIENTO',
    prefix: 'PAT',
    titulo: 'Inspección de Sistema de Aterramiento (SPAT)',
    tituloCorto: 'Sistema de Aterramiento',
    normativa: 'IEEE Std 80 / IEEE Std 81 / COVENIN 200',
    accent: 'cyan',
    secciones: [
      {
        id: 'evaluacion_spat',
        titulo: 'Checklist del Sistema de Puesta a Tierra (SPAT)',
        preguntas: [
          { key: 'cajasInspeccion', label: 'Estado físico y accesibilidad de cajas / pozos de inspección' },
          { key: 'electrodosUniones', label: 'Integridad de varillas/electrodos y uniones (sin corrosión ni sulfatación)' },
          { key: 'conductorBajante', label: 'Estado, continuidad y calibre del conductor bajante y malla visible' },
          { key: 'proteccionMecanica', label: 'Protección mecánica del conductor de bajada (tubo/canaleta)' },
          { key: 'equipotencialidad', label: 'Continuidad equipotencial en carcasas, tableros y estructuras metálicas' },
          { key: 'barraPrincipalTierra', label: 'Barra principal de tierra identificada y sin empalmes improvisados' },
          { key: 'senalizacionSpat', label: 'Señalización visible de los puntos de puesta a tierra' }
        ]
      }
    ]
  },

  TANQUE_COMBUSTIBLE: {
    tipoElemento: 'TANQUE_COMBUSTIBLE',
    prefix: 'TK',
    titulo: 'Inspección de Tanque de Combustible',
    tituloCorto: 'Tanque Combustible',
    normativa: 'NFPA 30 / NFPA 110 / COVENIN',
    accent: 'amber',
    secciones: [
      {
        id: 'evaluacion_tanque',
        titulo: 'Checklist de Seguridad e Integridad del Tanque',
        preguntas: [
          { key: 'hermeticidadFugas', label: 'Hermeticidad del tanque, soldaduras y líneas (ausencia de fugas o goteos)' },
          { key: 'integridadEstructural', label: 'Integridad estructural, pintura anticorrosiva y bases/soportes' },
          { key: 'diqueContencion', label: 'Dique / cubeto de contención limpio y con válvula de drenaje cerrada' },
          { key: 'venteoArrestallamas', label: 'Sistema de venteo, cuello de ganso y arrestallamas operativo' },
          { key: 'indicadorNivelTapa', label: 'Indicador de nivel, manómetros y tapa de llenado hermética' },
          { key: 'valvulasFiltrosBomba', label: 'Válvulas de corte rápido, mangueras, filtros (Racor) y bomba de trasiego' },
          { key: 'tierraAntiestatica', label: 'Puesta a tierra antiestática y conexión equipotencial del tanque' },
          { key: 'extintorSenalizacion', label: 'Extintor clase B vigente, kit antiderrame y señalización de inflamable' }
        ]
      }
    ]
  }
};

export const VALID_INSPECCION_TIPOS = Object.keys(INSPECCIONES_CONFIG);

export function normalizeInspeccionTipo(rawTipo, item = null) {
  const fromEntorno = item?.estadoEntorno?.__tipoElemento;
  const candidate = String(rawTipo || fromEntorno || item?.tipoElemento || item?.tipo || '').trim().toUpperCase();
  if (INSPECCIONES_CONFIG[candidate]) return candidate;

  // Inferencia de compatibilidad para registros legados sin __tipoElemento
  const nameUp = String(item?.nombre || '').toUpperCase();
  if (candidate === 'PUESTA_TIERRA' || nameUp.includes('ATERRAMIENTO') || nameUp.includes('SPAT') || nameUp.includes('PUESTA A TIERRA')) {
    return 'SISTEMA_ATERRAMIENTO';
  }
  if (nameUp.includes('TERMOGRAF') || item?.equiposPrincipales?.tempPuntoCaliente !== undefined) {
    return 'TERMOGRAFICA';
  }
  if (nameUp.includes('TANQUE') || nameUp.includes('COMBUSTIBLE') || item?.estadoEntorno?.capacidadTotalLitros !== undefined) {
    return 'TANQUE_COMBUSTIBLE';
  }
  return 'AMBIENTAL_FISICA';
}

export function getInspeccionConfig(rawTipo, item = null) {
  const tipo = normalizeInspeccionTipo(rawTipo, item);
  return INSPECCIONES_CONFIG[tipo] || INSPECCIONES_CONFIG.AMBIENTAL_FISICA;
}

export function calcularTermografia(eq = {}) {
  const tRef = parseFloat(String(eq?.tempReferencia ?? '').replace(/,/g, '.'));
  const tHot = parseFloat(String(eq?.tempPuntoCaliente ?? '').replace(/,/g, '.'));
  if (!Number.isFinite(tRef) || !Number.isFinite(tHot)) {
    return { deltaT: null, severidadNeta: '' };
  }
  const deltaT = Math.round((tHot - tRef) * 10) / 10;
  let severidadNeta = 'NORMAL';
  if (deltaT > 40) severidadNeta = 'CRITICA';
  else if (deltaT > 20) severidadNeta = 'ALTA';
  else if (deltaT > 10) severidadNeta = 'MODERADA';
  return { deltaT, severidadNeta };
}

export function calcularSpat(pt = {}) {
  const res = parseFloat(String(pt?.resistenciaOhms ?? '').replace(/,/g, '.'));
  if (!Number.isFinite(res) || res < 0) {
    return { resistenciaNum: null, cumplimientoIeee80: '' };
  }
  let cumplimientoIeee80 = 'CUMPLE (≤ 5 Ω)';
  if (res > 10) cumplimientoIeee80 = 'NO CUMPLE (> 10 Ω)';
  else if (res > 5) cumplimientoIeee80 = 'ACEPTABLE (5–10 Ω)';
  return { resistenciaNum: Math.round(res * 100) / 100, cumplimientoIeee80 };
}

export function calcularTanque(ent = {}) {
  const cap = parseFloat(String(ent?.capacidadTotalLitros ?? '').replace(/,/g, '.'));
  const niv = parseFloat(String(ent?.nivelActualPorcentaje ?? '').replace(/,/g, '.'));
  const cons = parseFloat(String(ent?.consumoGeneradorLh ?? '').replace(/,/g, '.'));

  const litrosActuales = Number.isFinite(cap) && cap > 0 && Number.isFinite(niv) && niv >= 0
    ? Math.round(((cap * Math.min(100, niv)) / 100) * 10) / 10
    : null;

  const autonomiaHorasCalculada = litrosActuales !== null && Number.isFinite(cons) && cons > 0
    ? Math.round((litrosActuales / cons) * 10) / 10
    : null;

  return { litrosActuales, autonomiaHorasCalculada };
}

export function getChecklistEntries(item) {
  const cfg = getInspeccionConfig(item?.tipoElemento, item);
  const rawCheck =
    (item?.obrasCiviles && typeof item.obrasCiviles === 'object' && item.obrasCiviles.__checklist) ||
    {};

  const entries = [];
  cfg.secciones.forEach((sec) => {
    sec.preguntas.forEach((p) => {
      const saved = rawCheck[p.key] || {};
      const estado = saved.estado || '';
      entries.push({
        key: p.key,
        label: p.label,
        section: sec.titulo,
        estado,
        estadoLabel: ESTADO_CHECKLIST_LABELS[estado] || 'Sin evaluar',
        observacion: String(saved.observacion || '').trim()
      });
    });
  });
  return entries;
}

export function calcularResumenInspeccion(item) {
  const tipo = normalizeInspeccionTipo(item?.tipoElemento, item);
  const cfg = INSPECCIONES_CONFIG[tipo];
  const entries = getChecklistEntries(item);

  const buenos = entries.filter((e) => e.estado === 'B').length;
  const regulares = entries.filter((e) => e.estado === 'R').length;
  const malos = entries.filter((e) => e.estado === 'M').length;
  const na = entries.filter((e) => e.estado === 'NA').length;
  const totalRespondidas = buenos + regulares + malos + na;
  const totalPreguntas = entries.length;

  const term = calcularTermografia(item?.equiposPrincipales || {});
  const spat = calcularSpat(item?.puestaTierra || {});
  const tk = calcularTanque(item?.estadoEntorno || {});

  let resumen = '';
  if (tipo === 'TERMOGRAFICA') {
    if (term.deltaT !== null) {
      resumen = `ΔT = ${term.deltaT} °C (${term.severidadNeta})`;
    } else if (totalRespondidas > 0) {
      resumen = `${buenos}/${totalRespondidas} Conforme${malos > 0 ? ` (${malos} Malo)` : ''}`;
    } else {
      resumen = 'Pendiente captura IR';
    }
  } else if (tipo === 'SISTEMA_ATERRAMIENTO') {
    if (spat.resistenciaNum !== null) {
      resumen = `${spat.resistenciaNum} Ω — ${spat.cumplimientoIeee80}`;
    } else if (totalRespondidas > 0) {
      resumen = `${buenos}/${totalRespondidas} Conforme${malos > 0 ? ` (${malos} Malo)` : ''}`;
    } else {
      resumen = 'Pendiente medición SPAT';
    }
  } else if (tipo === 'TANQUE_COMBUSTIBLE') {
    const parts = [];
    if (item?.estadoEntorno?.nivelActualPorcentaje !== undefined && item?.estadoEntorno?.nivelActualPorcentaje !== '') {
      parts.push(`${item.estadoEntorno.nivelActualPorcentaje}%`);
    }
    if (tk.litrosActuales !== null) {
      parts.push(`${tk.litrosActuales.toLocaleString('es-VE')} L`);
    }
    if (tk.autonomiaHorasCalculada !== null) {
      parts.push(`${tk.autonomiaHorasCalculada} h`);
    }
    if (parts.length > 0) {
      resumen = `${parts[0]}${parts.length > 1 ? ` (${parts.slice(1).join(' · ')})` : ''}`;
    } else if (totalRespondidas > 0) {
      resumen = `${buenos}/${totalRespondidas} Conforme${malos > 0 ? ` (${malos} Malo)` : ''}`;
    } else {
      resumen = 'Pendiente registro tanque';
    }
  } else {
    // AMBIENTAL_FISICA
    if (totalRespondidas > 0) {
      const alerts = [];
      if (malos > 0) alerts.push(`${malos} Malo`);
      if (regulares > 0) alerts.push(`${regulares} Regular`);
      resumen = `${buenos}/${totalPreguntas} Conforme${alerts.length > 0 ? ` (${alerts.join(', ')})` : ''}`;
    } else {
      resumen = 'Sin evaluar';
    }
  }

  return {
    tipo,
    prefix: cfg.prefix,
    badge: cfg.tituloCorto,
    tituloFormal: cfg.titulo,
    normativa: cfg.normativa,
    resumen,
    buenos,
    regulares,
    malos,
    na,
    totalRespondidas,
    totalPreguntas,
    entries,
    ...term,
    ...spat,
    ...tk
  };
}
