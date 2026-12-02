const SQRT3 = Math.sqrt(3);

function safeNum(val, fallback = 0) {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function round2(val) {
  const n = safeNum(val, 0);
  return Math.round(n * 100) / 100;
}

/**
 * Motor puro de cálculo de Censo de Carga Eléctrica (diario, mensual, por área,
 * kVA por consumo/censo/demanda, corriente estimada y banco de baterías opcional).
 */
export function calcularCensoCarga(censo = {}) {
  const factorPotenciaRaw = safeNum(censo.factorPotencia, 0.9);
  const factorPotencia = factorPotenciaRaw > 0 && factorPotenciaRaw <= 1 ? factorPotenciaRaw : 0.9;

  const factorDemandaRaw = safeNum(censo.factorDemanda, 0.7);
  const factorDemanda = factorDemandaRaw > 0 && factorDemandaRaw <= 1.5 ? factorDemandaRaw : 0.7;

  const diasMesDefaultRaw = safeNum(censo.diasMes, 30);
  const diasMesDefault = diasMesDefaultRaw > 0 ? diasMesDefaultRaw : 30;

  const divisorRaw = safeNum(censo.divisorKwhKva, 300);
  const divisorKwhKva = divisorRaw > 0 ? divisorRaw : 300;

  const tensionNominal = safeNum(censo.tensionNominal, 0);
  const fases = safeNum(censo.fases, 2) === 3 ? 3 : (safeNum(censo.fases, 2) === 1 ? 1 : 2);

  let rawItems = censo.items;
  if (typeof rawItems === 'string') {
    try {
      rawItems = JSON.parse(rawItems);
    } catch {
      rawItems = [];
    }
  }
  const items = Array.isArray(rawItems) ? rawItems : [];

  let totalUnidades = 0;
  let totalWatts = 0;
  let totalKwhDia = 0;
  let totalKwhMes = 0;
  let potenciaRespaldarW = 0;

  const areaMap = new Map();

  const itemsCalculados = items.map((item, idx) => {
    const cantidad = Math.max(0, safeNum(item?.cantidad, 0));
    const watts = Math.max(0, safeNum(item?.watts, 0));
    const horasDia = Math.max(0, safeNum(item?.horasDia, 0));
    const diasMesItem = safeNum(item?.diasMes, 0);
    const diasMesEfectivos = diasMesItem > 0 ? diasMesItem : diasMesDefault;

    const cargaTotalW = cantidad * watts;
    const cargaTotalKw = cargaTotalW / 1000;
    const horasMes = horasDia * diasMesEfectivos;
    const kwhDia = cantidad * (watts / 1000) * horasDia;
    const kwhMes = kwhDia * diasMesEfectivos;

    totalUnidades += cantidad;
    totalWatts += cargaTotalW;
    totalKwhDia += kwhDia;
    totalKwhMes += kwhMes;

    if (item?.incluirEnRespaldo !== false) {
      potenciaRespaldarW += cargaTotalW;
    }

    const areaKey = String(item?.area || 'General').trim() || 'General';
    if (!areaMap.has(areaKey)) {
      areaMap.set(areaKey, {
        area: areaKey,
        totalEquipos: 0,
        totalUnidades: 0,
        totalWatts: 0,
        totalHorasMes: 0,
        totalKwhDia: 0,
        totalKwhMes: 0
      });
    }
    const bucket = areaMap.get(areaKey);
    bucket.totalEquipos += 1;
    bucket.totalUnidades += cantidad;
    bucket.totalWatts += cargaTotalW;
    bucket.totalHorasMes += horasMes;
    bucket.totalKwhDia += kwhDia;
    bucket.totalKwhMes += kwhMes;

    return {
      ...item,
      id: item?.id || `item_${idx}`,
      area: areaKey,
      cantidad: round2(cantidad),
      watts: round2(watts),
      horasDia: round2(horasDia),
      diasMesEfectivos: round2(diasMesEfectivos),
      cargaTotalW: round2(cargaTotalW),
      cargaTotalKw: round2(cargaTotalKw),
      horasMes: round2(horasMes),
      kwhDia: round2(kwhDia),
      kwhMes: round2(kwhMes)
    };
  });

  const porArea = Array.from(areaMap.values()).map((a) => ({
    area: a.area,
    totalEquipos: a.totalEquipos,
    totalUnidades: round2(a.totalUnidades),
    totalWatts: round2(a.totalWatts),
    totalKw: round2(a.totalWatts / 1000),
    totalHorasMes: round2(a.totalHorasMes),
    totalKwhDia: round2(a.totalKwhDia),
    totalKwhMes: round2(a.totalKwhMes),
    porcentajeConsumo: totalKwhMes > 0 ? round2((a.totalKwhMes / totalKwhMes) * 100) : 0
  }));

  const totalKw = totalWatts / 1000;
  const kvaPorConsumo = totalKwhMes / divisorKwhKva;
  const kvaPorCenso = (totalWatts / factorPotencia) / 1000;
  const kvaAContratar = kvaPorCenso * factorDemanda;

  let corrienteEstimadaA = 0;
  if (tensionNominal > 0) {
    const denom = fases === 3 ? SQRT3 * tensionNominal : tensionNominal;
    corrienteEstimadaA = denom > 0 ? (kvaAContratar * 1000) / denom : 0;
  }

  let rawBat = censo.configBaterias;
  if (typeof rawBat === 'string') {
    try {
      rawBat = JSON.parse(rawBat);
    } catch {
      rawBat = null;
    }
  }

  let resumenBaterias = null;
  if (rawBat && typeof rawBat === 'object' && rawBat.activo) {
    const horasRespaldo = Math.max(0, safeNum(rawBat.horasRespaldo, 4));
    const dodRaw = safeNum(rawBat.profundidadDescarga, 0.5);
    const profundidadDescarga = dodRaw > 0 && dodRaw <= 1 ? dodRaw : 0.5;
    const factorTemperatura = safeNum(rawBat.factorTemperatura, 1) > 0 ? safeNum(rawBat.factorTemperatura, 1) : 1;
    const voltajeBanco = safeNum(rawBat.voltajeBanco, 48) > 0 ? safeNum(rawBat.voltajeBanco, 48) : 48;
    const modoCalculo = rawBat.modoCalculo === 'margen_extra' ? 'margen_extra' : 'dod_real';

    const energiaWh = potenciaRespaldarW * horasRespaldo;
    const energiaConDod = modoCalculo === 'margen_extra'
      ? energiaWh * (1 + profundidadDescarga)
      : energiaWh / profundidadDescarga;
    const energiaAjustadaWh = energiaConDod * factorTemperatura;
    const ampHoraRequeridos = energiaAjustadaWh / voltajeBanco;

    resumenBaterias = {
      activo: true,
      modoCalculo,
      horasRespaldo: round2(horasRespaldo),
      profundidadDescarga: round2(profundidadDescarga),
      factorTemperatura: round2(factorTemperatura),
      voltajeBanco: round2(voltajeBanco),
      potenciaRespaldarW: round2(potenciaRespaldarW),
      energiaWh: round2(energiaWh),
      energiaAjustadaWh: round2(energiaAjustadaWh),
      ampHoraRequeridos: round2(ampHoraRequeridos)
    };
  }

  return {
    totalEquipos: itemsCalculados.length,
    totalUnidades: round2(totalUnidades),
    totalWatts: round2(totalWatts),
    totalKw: round2(totalKw),
    totalKwhDia: round2(totalKwhDia),
    totalKwhMes: round2(totalKwhMes),
    kvaPorConsumo: round2(kvaPorConsumo),
    kvaPorCenso: round2(kvaPorCenso),
    kvaAContratar: round2(kvaAContratar),
    corrienteEstimadaA: round2(corrienteEstimadaA),
    factorPotencia: round2(factorPotencia),
    factorDemanda: round2(factorDemanda),
    diasMes: round2(diasMesDefault),
    divisorKwhKva: round2(divisorKwhKva),
    tensionNominal: tensionNominal > 0 ? round2(tensionNominal) : null,
    fases,
    porArea,
    itemsCalculados,
    resumenBaterias
  };
}
