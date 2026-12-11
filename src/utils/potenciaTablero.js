/**
 * Utilidad de cálculo de Potencia Eléctrica Estimada (kVA y kW) para Tableros y Paneles Eléctricos.
 * Cumple con normas COVENIN / IEC / IEEE para estimación de potencia aparente (kVA) y activa (kW).
 */

import { parseMagnitude } from './calculoTransformador';

export const calcularPotenciaEstimadaTablero = (tablero) => {
  if (!tablero) {
    return {
      kva: null,
      kw: null,
      texto: 'Sin medición',
      metodo: 'SIN_DATOS',
      metodoLabel: 'Sin datos',
      etiquetaCorta: 'Sin medición'
    };
  }

  // Parsear datos técnicos si vienen como string JSON
  let dt = tablero.datosTecnicos || tablero.parametrosTecnicos || tablero.ficha || {};
  if (typeof dt === 'string') {
    try {
      dt = JSON.parse(dt);
    } catch {
      dt = {};
    }
  }

  // 1. Potencia nominal explícita definida en kva / kw
  const parsedKva = parseMagnitude(dt.kva, 'kVA');
  if (parsedKva != null && parsedKva > 0) {
    const kvaVal = parsedKva;
    const parsedKw = parseMagnitude(dt.kw, 'kW');
    const kwVal = parsedKw != null ? parsedKw : parseFloat((kvaVal * 0.9).toFixed(1));
    return {
      kva: kvaVal,
      kw: kwVal,
      texto: `${kvaVal.toFixed(1)} kVA (${kwVal.toFixed(1)} kW)`,
      etiquetaCorta: `${kvaVal.toFixed(1)} kVA`,
      metodo: 'NOMINAL_DIRECTO',
      metodoLabel: 'Nominal'
    };
  }

  // Obtener voltaje línea-línea (V_LL) y línea-neutro (V_LN)
  let vLL = 208;
  let vLN = 120;
  let numFases = 3;

  const voltRaw = tablero.voltaje || dt.voltaje || dt.voltajeAcometida || dt.tension || '208/120 V';
  if (typeof voltRaw === 'string') {
    const match = voltRaw.match(/(\d+(?:\.\d+)?)\s*[Y∆]?\s*\/\s*(\d+(?:\.\d+)?)/i);
    if (match) {
      const v1 = parseFloat(match[1]);
      const v2 = parseFloat(match[2]);
      const isKv = /k[vV]\b/i.test(voltRaw);
      vLL = Math.max(v1, v2) * (isKv ? 1000 : 1);
      vLN = Math.min(v1, v2) * (isKv ? 1000 : 1);
    } else {
      const val = parseMagnitude(voltRaw, 'V');
      if (val != null && val > 0) {
        if (val > 300) {
          vLL = val;
          vLN = val / Math.sqrt(3);
        } else if (val <= 150) {
          vLN = val;
          vLL = val * Math.sqrt(3);
          numFases = 1;
        } else {
          vLL = val;
          vLN = val / Math.sqrt(3);
        }
      }
    }
  } else if (typeof voltRaw === 'object' && voltRaw !== null) {
    const vab = parseMagnitude(voltRaw.vab, 'V') || 0;
    const vbc = parseMagnitude(voltRaw.vbc, 'V') || 0;
    const vca = parseMagnitude(voltRaw.vca, 'V') || 0;
    const lineVals = [vab, vbc, vca].filter(v => v > 0);

    const va = parseMagnitude(voltRaw.va, 'V') || 0;
    const vb = parseMagnitude(voltRaw.vb, 'V') || 0;
    const vc = parseMagnitude(voltRaw.vc, 'V') || 0;
    const phaseVals = [va, vb, vc].filter(v => v > 0);

    if (lineVals.length > 0) {
      vLL = lineVals.reduce((acc, v) => acc + v, 0) / lineVals.length;
      vLN = phaseVals.length > 0 ? (phaseVals.reduce((acc, v) => acc + v, 0) / phaseVals.length) : (vLL / Math.sqrt(3));
    } else if (phaseVals.length > 0) {
      const vAvg = phaseVals.reduce((acc, v) => acc + v, 0) / phaseVals.length;
      if (vAvg > 150) {
        vLL = vAvg;
        vLN = vAvg / Math.sqrt(3);
      } else {
        vLN = vAvg;
        vLL = vAvg * Math.sqrt(3);
      }
    }
  }

  // 1. Método Medición Operativa: Corrientes medidas en barras principales (IA, IB, IC)
  const barras = tablero.barrasPrincipales || dt.barrasPrincipales || {};
  const ia = parseMagnitude(barras.ia, 'A') || 0;
  const ib = parseMagnitude(barras.ib, 'A') || 0;
  const ic = parseMagnitude(barras.ic, 'A') || 0;

  if (ia > 0 || ib > 0 || ic > 0) {
    // Potencia aparente real por suma de fases activas: S = (I_A + I_B + I_C) * V_LN / 1000
    const effectiveVln = vLN > 0 ? vLN : (vLL / Math.sqrt(3));
    const kvaCalculado = ((ia + ib + ic) * effectiveVln) / 1000;
    const kwCalculado = kvaCalculado * 0.9;

    return {
      kva: parseFloat(kvaCalculado.toFixed(1)),
      kw: parseFloat(kwCalculado.toFixed(1)),
      texto: `${kvaCalculado.toFixed(1)} kVA (${kwCalculado.toFixed(1)} kW)`,
      etiquetaCorta: `${kvaCalculado.toFixed(1)} kVA`,
      metodo: 'MEDICION_OPERATIVA',
      metodoLabel: 'Medición en barras'
    };
  }

  // 2. Método Sumatoria real de Cargas Conectadas en Watts (Circuitos)
  const circuits = tablero.circuits || dt.circuits || [];
  let sumaWatts = 0;

  if (Array.isArray(circuits) && circuits.length > 0) {
    circuits.forEach((c) => {
      if (Array.isArray(c.censoItems) && c.censoItems.length > 0) {
        const censoWatts = c.censoItems.reduce(
          (acc, it) => acc + ((parseFloat(it?.cantidad) || 0) * (parseFloat(it?.watts) || 0)),
          0
        );
        if (censoWatts > 0) {
          sumaWatts += censoWatts;
          return;
        }
      }
      const w = parseFloat(c.potenciaWatts || c.ficha?.potenciaWatts || 0);
      if (w > 0) sumaWatts += w;
    });
  }

  if (sumaWatts > 0) {
    const kwCalculado = sumaWatts / 1000;
    const kvaCalculado = kwCalculado / 0.9;
    return {
      kva: parseFloat(kvaCalculado.toFixed(1)),
      kw: parseFloat(kwCalculado.toFixed(1)),
      texto: `${kvaCalculado.toFixed(1)} kVA (${kwCalculado.toFixed(1)} kW)`,
      etiquetaCorta: `${kvaCalculado.toFixed(1)} kVA`,
      metodo: 'SUMATORIA_CARGAS',
      metodoLabel: 'Cargas registradas'
    };
  }

  // Sin medición operativa ni cargas reales registradas: no inventar potencia
  return {
    kva: null,
    kw: null,
    texto: 'Sin medición',
    etiquetaCorta: 'Sin medición',
    metodo: 'SIN_MEDICION',
    metodoLabel: 'Sin medición'
  };
};

export default calcularPotenciaEstimadaTablero;
