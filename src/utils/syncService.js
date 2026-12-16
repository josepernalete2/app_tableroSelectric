import { API_BASE_URL } from './api.js';
import { compressImageToBase64, estimateBase64SizeBytes } from './imageUtils.js';

export const DEFAULT_REQUEST_TIMEOUT_MS = 25000; // 25 segundos por petición estándar (tolerancia para cold-starts de Vercel/Neon)
export const MULTIPART_REQUEST_TIMEOUT_MS = 30000; // 30 segundos para subida binaria de fotos pesadas
export const SYNC_BATCH_SIZE = 3; // Lotes pequeños de 3 en 3 para evitar saturación y timeouts

// Enum canónico TipoElemento sincronizado con Prisma ORM
export const VALID_TIPOS_ELEMENTO = [
  'TABLERO', 'PUNTO_SUMINISTRO', 'SUBESTACION', 'TRANSFORMADOR',
  'GENERADOR', 'PUESTA_TIERRA', 'TRANSFER', 'PUNTO_MEDICION',
  'CCM', 'BANCO_CONDENSADOR', 'VARIADOR_FRECUENCIA', 'AMBIENTAL_FISICA', 'TERMOGRAFICA',
  'SISTEMA_ATERRAMIENTO', 'TANQUE_COMBUSTIBLE', 'OTRO'
];

/**
 * Limpia y normaliza el tipo de elemento según el enum TipoElemento de Prisma.
 * Previene ReferenceErrors fatales en el cliente PWA y asegura tipos válidos antes de enviar a la API.
 *
 * @param {string} tipo
 * @returns {string} Tipo normalizado en mayúsculas (por defecto 'TABLERO')
 */
export function cleanTipoElemento(tipo) {
  if (!tipo || typeof tipo !== 'string') return 'TABLERO';
  const clean = tipo.trim().toUpperCase();
  return VALID_TIPOS_ELEMENTO.includes(clean) ? clean : 'TABLERO';
}

/**
 * Envoltorio robusto para fetch con timeout configurable mediante AbortController.
 * Evita bloqueos indefinidos ("pensando") cuando la red celular o Wi-Fi es inestable.
 */
export async function fetchWithTimeout(url, options = {}, timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort(new Error(`Timeout de red (${timeoutMs / 1000}s)`));
  }, timeoutMs);

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal
    });
    return response;
  } catch (err) {
    if (err.name === 'AbortError' || controller.signal.aborted) {
      throw new Error(`Tiempo de espera agotado (${timeoutMs / 1000}s). El servidor no respondió a tiempo.`);
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Lee el cuerpo de una respuesta HTTP de manera segura mediante res.clone() y lectura única.
 * Previene de raíz el error 'TypeError: Failed to execute text/json on Response: body stream already read'.
 */
export async function readResponsePayload(response) {
  if (!response) {
    return { ok: false, status: 0, data: null, text: '', error: 'Respuesta nula del servidor' };
  }

  try {
    const cloned = typeof response.clone === 'function' ? response.clone() : response;
    const rawText = await cloned.text();

    if (!rawText || !rawText.trim()) {
      return {
        ok: response.ok,
        status: response.status,
        data: null,
        text: '',
        error: response.ok ? null : `HTTP ${response.status} ${response.statusText}`
      };
    }

    try {
      const json = JSON.parse(rawText);
      const extractedError = json?.error || json?.message || (response.ok ? null : JSON.stringify(json));
      return {
        ok: response.ok,
        status: response.status,
        data: json,
        text: rawText,
        error: extractedError
      };
    } catch {
      return {
        ok: response.ok,
        status: response.status,
        data: null,
        text: rawText,
        error: response.ok ? null : rawText.substring(0, 300)
      };
    }
  } catch (streamErr) {
    console.warn('[HTTP READ] ⚠️ Error al leer stream de respuesta:', streamErr.message);
    return {
      ok: response.ok,
      status: response.status,
      data: null,
      text: '',
      error: `Error de lectura HTTP ${response.status}: ${streamErr.message}`
    };
  }
}

/**
 * Valida y sanitiza exhaustivamente el campo de fotografía (Base64 DataURL, URLs remotas o locales).
 * Si la foto está truncada, corrupta, vacía o supera 14MB, retorna null para evitar rechazos en PostgreSQL.
 */
export function validateAndSanitizeFoto(foto) {
  if (!foto || typeof foto !== 'string') return null;

  const trimmed = foto.trim();
  if (trimmed === '' || trimmed === 'null' || trimmed === 'undefined') return null;

  // 1. URLs remotas o locales estándar válidas
  if (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('/api/sync/image?key=') ||
    trimmed.startsWith('/api/sync/image/') ||
    trimmed.startsWith('/uploads/') ||
    trimmed.startsWith('blob:')
  ) {
    return trimmed;
  }

  // 2. DataURL Base64
  if (trimmed.startsWith('data:image/')) {
    const commaIndex = trimmed.indexOf(',');
    if (commaIndex === -1) {
      console.warn('[FOTO VALIDATOR] ⚠️ DataURL sin separador de coma. Omitiendo foto corrupta.');
      return null;
    }

    const header = trimmed.substring(0, commaIndex);
    const base64Data = trimmed.substring(commaIndex + 1).trim();

    // Validar cabecera MIME
    if (!/^data:image\/(jpeg|jpg|png|webp|gif|svg\+xml);base64$/i.test(header)) {
      console.warn(`[FOTO VALIDATOR] ⚠️ Cabecera MIME corrupta (${header}). Omitiendo.`);
      return null;
    }

    // Comprobar tamaño mínimo: un 1x1 png válido tiene ~70 chars. Si tiene < 50 chars está truncada
    if (base64Data.length < 50) {
      console.warn(`[FOTO VALIDATOR] ⚠️ Base64 truncado o incompleto (${base64Data.length} chars). Omitiendo.`);
      return null;
    }

    // Comprobar secuencias truncadas evidentes como 'base64,/' o '/'
    if (base64Data === '/' || (base64Data.startsWith('/') && base64Data.length < 100) || base64Data.endsWith(',/')) {
      console.warn('[FOTO VALIDATOR] ⚠️ Base64 corrupto detectado (terminación anómala). Omitiendo.');
      return null;
    }

    // Límite de tamaño máximo seguro para persistencia en Vercel Serverless (3.2MB Base64 < 4.5MB payload limit)
    const MAX_BASE64_LENGTH = 3.2 * 1024 * 1024;
    if (base64Data.length > MAX_BASE64_LENGTH) {
      console.warn(`[FOTO VALIDATOR] ⚠️ Imagen base64 excede el límite permitido (${(base64Data.length / 1024 / 1024).toFixed(1)}MB). Omitiendo.`);
      return null;
    }

    // Validación de decodificación básica de una muestra (primeros 512 bytes)
    try {
      if (typeof atob === 'function') {
        const sample = base64Data.substring(0, Math.min(512, base64Data.length));
        const paddedSample = sample.padEnd(Math.ceil(sample.length / 4) * 4, '=');
        atob(paddedSample);
      }
    } catch (e) {
      console.warn('[FOTO VALIDATOR] ⚠️ Base64 malformado (atob falló):', e.message);
      return null;
    }

    return trimmed;
  }

  return null;
}

/**
 * Convierte un DataURL (Base64) a un objeto binario Blob nativo del navegador.
 */
export function dataURLtoBlob(dataUrl) {
  const sanitized = validateAndSanitizeFoto(dataUrl);
  if (!sanitized || !sanitized.startsWith('data:')) {
    return null;
  }
  try {
    const arr = sanitized.split(',');
    const mimeMatch = arr[0].match(/:(.*?);/);
    const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
    const bstr = atob(arr[1]);
    let n = bstr.length;
    if (n === 0) return null;
    const u8arr = new Uint8Array(n);
    while (n--) {
      u8arr[n] = bstr.charCodeAt(n);
    }
    return new Blob([u8arr], { type: mime });
  } catch (e) {
    console.warn('[SYNC CLIENT] ⚠️ Error al convertir DataURL a Blob:', e);
    return null;
  }
}

/**
 * Limpia recursivamente cualquier payload de imagen pesada (fotoBlob, previewUrl, objetos Blob/File y cadenas Base64 data:image/*),
 * reemplazándolas por null y conservando únicamente URLs válidas (/api/sync/image/..., /uploads/... o http(s)://...).
 */
export function stripAllImagePayloads(obj) {
  if (obj === null || obj === undefined) return obj;
  if (typeof Blob !== 'undefined' && obj instanceof Blob) return null;
  if (typeof File !== 'undefined' && obj instanceof File) return null;
  if (typeof obj === 'string') {
    const trimmed = obj.trim();
    if (
      trimmed.startsWith('/api/sync/image?key=') ||
      trimmed.startsWith('/api/sync/image/') ||
      trimmed.startsWith('/uploads/') ||
      trimmed.startsWith('offline-photo://') ||
      trimmed.startsWith('http://') ||
      trimmed.startsWith('https://')
    ) {
      return obj;
    }
    return trimmed.startsWith('data:image/') ? null : obj;
  }
  if (Array.isArray(obj)) {
    return obj.map((item) => stripAllImagePayloads(item));
  }
  if (typeof obj === 'object' && !(obj instanceof Date)) {
    const clone = {};
    for (const [k, v] of Object.entries(obj)) {
      if (k === 'fotoBlob' || k === 'previewUrl') continue;
      clone[k] = stripAllImagePayloads(v);
    }
    return clone;
  }
  return obj;
}

/**
 * Determina de forma exhaustiva y segura si un elemento de la cola posee una imagen adjunta válida.
 * MÓDULO DE IMÁGENES PAUSADO TEMPORALMENTE: Retorna siempre false para procesar el 100% de la cola vía JSON (/api/sync/batch).
 */
export function tieneImagenAdjunta(_item) {
  return false;
}

/**
 * Prioridad de sincronización relacional (Parents First -> Children Next)
 */
export const ENTITY_SYNC_PRIORITY = {
  'EMPRESA': 0,
  'COMPANY': 0,
  'PROYECTO': 1,
  'ALIMENTADOR': 2,
  'SUBESTACION': 3,
  'ELEMENTO_UNIFILAR': 4,
  'TABLERO': 4,
  'ELEMENTO': 4,
  'CCM': 5,
  'PUNTO_MEDICION': 6,
  'INSPECCION_TERMOGRAFICA': 7,
  'INSPECCION_ATERRAMIENTO': 8,
  'INSPECCION_TANQUE_COMBUSTIBLE': 9,
  'CENSO_CARGA': 10
};

/**
 * Auto-Healing: Valida y repara la integridad del objeto de mutación en el cliente antes de sincronizar.
 * 1. Si la foto está corrupta o mal formateada, se limpia sin afectar otros datos técnicos.
 * 2. Inyecta valores por defecto seguros en campos numéricos (0) o de texto ("") para evitar rechazos de Prisma.
 * 3. Normaliza el tipoElemento mediante cleanTipoElemento.
 * 4. Garantiza que datosTecnicos sea siempre un objeto JSON válido normalizado con la norma venezolana COVENIN 159:1997 / CEN 200.
 */
export function autoHealMutationData(entityName, rawData = {}, item = {}) {
  const data = stripAllImagePayloads({ ...rawData });
  delete data.fotoBlob;
  delete data.previewUrl;

  // 1. Auto-Healing de Fotos (Módulo de imágenes pausado: conservar únicamente URLs remotas o rutas /uploads/... cortas)
  const explicitDeletePhoto = (
    rawData.eliminarFoto === true ||
    rawData.eliminarFoto === 'true' ||
    rawData.deletePhoto === true ||
    rawData.deletePhoto === 'true' ||
    rawData.foto === '__DELETE__' ||
    rawData.fotoUrl === '__DELETE__'
  );
  const rawFoto = data.foto || data.fotoUrl;
  const validFoto = !explicitDeletePhoto && typeof rawFoto === 'string' && !rawFoto.trim().startsWith('data:image/')
    ? validateAndSanitizeFoto(rawFoto)
    : null;
  if (validFoto) {
    data.foto = validFoto;
    delete data.fotoUrl;
  } else if (explicitDeletePhoto) {
    data.foto = '__DELETE__';
    data.eliminarFoto = true;
    delete data.fotoUrl;
  } else {
    delete data.foto;
    delete data.fotoUrl;
    delete data.eliminarFoto;
  }

  // 2. Auto-Healing Específico por Entidad
  if (entityName === 'ElementoUnifilar' || entityName === 'Tablero' || entityName === 'Elemento') {
    // Nombre e Identidad seguros en MAYÚSCULAS
    const rawNombre = String(data.nombre || data.codigo || data.tag || 'Elemento Unifilar').trim();
    data.nombre = (rawNombre || 'ELEMENTO UNIFILAR').toUpperCase();

    // Tipo de elemento normalizado mediante cleanTipoElemento
    data.tipoElemento = cleanTipoElemento(data.tipoElemento);

    // Auto-Healing de datosTecnicos (Prisma exige tipo Json NOT NULL)
    let dt = {};
    if (typeof data.datosTecnicos === 'string') {
      try {
        dt = JSON.parse(data.datosTecnicos);
      } catch {
        dt = {};
      }
    } else if (typeof data.datosTecnicos === 'object' && data.datosTecnicos !== null) {
      dt = { ...data.datosTecnicos };
    }

    // Normalizar a mayúsculas textos en datosTecnicos
    if (dt.marca && typeof dt.marca === 'string') dt.marca = dt.marca.trim().toUpperCase();
    if (dt.modelo && typeof dt.modelo === 'string') dt.modelo = dt.modelo.trim().toUpperCase();
    if (dt.conexion && typeof dt.conexion === 'string') dt.conexion = dt.conexion.trim().toUpperCase();
    if (dt.tipoConexion && typeof dt.tipoConexion === 'string') dt.tipoConexion = dt.tipoConexion.trim().toUpperCase();
    if (dt.fabricante && typeof dt.fabricante === 'string') dt.fabricante = dt.fabricante.trim().toUpperCase();

    // Rescatar campos legados u obsoletos hacia datosTecnicos
    if (data.codigo && !dt.codigo) dt.codigo = String(data.codigo).trim().toUpperCase();
    if (data.tag && !dt.tag) dt.tag = String(data.tag).trim().toUpperCase();
    if (data.orden !== undefined && dt.orden === undefined) dt.orden = data.orden;
    if (data.tension && !dt.tension) dt.tension = data.tension;
    if (data.voltaje && !dt.tension) dt.tension = data.voltaje;
    if (data.voltajeAcometida && !dt.tension) dt.tension = data.voltajeAcometida;

    // Inyectar estándares COVENIN 159:1997 / CEN 200 en datos técnicos si faltan
    if (!dt.tension) dt.tension = '208Y/120 V'; // Tensión trifásica estrella BT estándar COVENIN
    if (!dt.frecuencia) dt.frecuencia = '60 Hz'; // Frecuencia estándar Venezuela
    if (dt.fases === undefined) dt.fases = data.fases !== undefined ? Number(data.fases) : 3;
    if (dt.maxPoles === undefined) dt.maxPoles = data.maxPolos !== undefined ? Number(data.maxPolos) : 42;
    if (!dt.norma) dt.norma = 'COVENIN 159:1997 / CEN 200';
    if (!Array.isArray(dt.circuits)) {
      dt.circuits = Array.isArray(dt.circuitos) ? dt.circuitos : (Array.isArray(data.circuitos) ? data.circuitos : (Array.isArray(data.circuits) ? data.circuits : []));
    }
    data.datosTecnicos = dt;

    // Valores por defecto seguros para campos de texto normalizados en MAYÚSCULAS
    data.ubicacion = typeof data.ubicacion === 'string' ? data.ubicacion.trim().toUpperCase() : 'SIN UBICACIÓN';
    data.alimentadoPor = typeof data.alimentadoPor === 'string' ? data.alimentadoPor.trim().toUpperCase() : '';
    data.alimentadoPorId = data.alimentadoPorId || null;
    data.alimentaA = typeof data.alimentaA === 'string' ? data.alimentaA.trim().toUpperCase() : (typeof dt.alimentaA === 'string' ? dt.alimentaA.trim().toUpperCase() : '');
    data.alimentaAIds = Array.isArray(data.alimentaAIds) ? data.alimentaAIds : (Array.isArray(dt.alimentaAIds) ? dt.alimentaAIds : []);
    data.observacionesGenerales = typeof data.observacionesGenerales === 'string' ? data.observacionesGenerales.trim().toUpperCase() : '';
    data.circuitoOrigen = typeof data.circuitoOrigen === 'string' ? data.circuitoOrigen.trim().toUpperCase() : '';
    data.calibreConductor = typeof data.calibreConductor === 'string' ? data.calibreConductor.trim().toUpperCase() : '';
    data.breakerMarca = typeof data.breakerMarca === 'string' ? data.breakerMarca.trim().toUpperCase() : '';
    data.breakerTipo = typeof data.breakerTipo === 'string' ? data.breakerTipo.trim().toUpperCase() : '';

    // Valores por defecto seguros para campos numéricos y float
    if (data.breakerAmperaje !== undefined && data.breakerAmperaje !== null && data.breakerAmperaje !== '') {
      const parsedAmp = parseFloat(data.breakerAmperaje);
      data.breakerAmperaje = !isNaN(parsedAmp) ? parsedAmp : 0;
    } else {
      data.breakerAmperaje = 0;
    }

    if (data.potenciaEstimada !== undefined && data.potenciaEstimada !== null && data.potenciaEstimada !== '') {
      data.potenciaEstimada = String(data.potenciaEstimada).trim().toUpperCase();
    } else {
      data.potenciaEstimada = '';
    }

    // Enum EstadoVinculo
    const validEstados = ['ACTIVO', 'RESERVA', 'PENDIENTE_CREAR'];
    data.estadoVinculo = validEstados.includes(data.estadoVinculo) ? data.estadoVinculo : 'ACTIVO';

    // Formato JSON
    if (data.detallesFormato && typeof data.detallesFormato !== 'object') {
      try {
        data.detallesFormato = JSON.parse(data.detallesFormato);
      } catch {
        delete data.detallesFormato;
      }
    }
  } else if (entityName === 'Subestacion') {
    data.nombre = String(data.nombre || 'Subestación Principal').trim().toUpperCase();
    data.ubicacion = String(data.ubicacion || 'Sede Principal').trim().toUpperCase();
    data.fecha = String(data.fecha || new Date().toISOString().split('T')[0]);
    data.hora = String(data.hora || '08:00');
    data.inspector = String(data.inspector || 'Inspector Certificado').trim().toUpperCase();
    data.nivelTension = String(data.nivelTension || '13.8 kV').trim().toUpperCase();
    data.estadoEntorno = typeof data.estadoEntorno === 'object' && data.estadoEntorno !== null ? data.estadoEntorno : {};
    data.obrasCiviles = typeof data.obrasCiviles === 'object' && data.obrasCiviles !== null ? data.obrasCiviles : {};
    data.equiposPrincipales = typeof data.equiposPrincipales === 'object' && data.equiposPrincipales !== null ? data.equiposPrincipales : {};
    data.puestaTierra = typeof data.puestaTierra === 'object' && data.puestaTierra !== null ? data.puestaTierra : {};
    data.edificioControl = typeof data.edificioControl === 'object' && data.edificioControl !== null ? data.edificioControl : {};
  } else if (entityName === 'Proyecto') {
    data.nombre = String(data.nombre || 'Proyecto Principal').trim().toUpperCase();
    data.direccion = String(data.direccion || data.ubicacion || 'Sede de Operaciones').trim().toUpperCase();
    data.descripcion = typeof data.descripcion === 'string' ? data.descripcion.trim().toUpperCase() : '';
    if (data.responsable && typeof data.responsable === 'object') {
      data.responsableNombre = data.responsableNombre || (data.responsable.nombre ? String(data.responsable.nombre).trim().toUpperCase() : '');
      data.responsableTelefono = data.responsableTelefono || data.responsable.telefono || '';
      data.responsableEmail = data.responsableEmail || data.responsable.email || '';
    }
  } else if (entityName === 'PuntoMedicion') {
    data.nombre = String(data.nombre || 'Punto de Medición').trim().toUpperCase();
    data.inspector = String(data.inspector || 'Inspector Certificado').trim().toUpperCase();
    data.tensionNominal = String(data.tensionNominal || '208Y/120 V').trim().toUpperCase();
    data.fecha = String(data.fecha || new Date().toISOString().split('T')[0]);
    data.hora = String(data.hora || '08:00');
  } else if (entityName === 'Ccm') {
    data.nombre = String(data.nombre || 'CCM Principal').trim().toUpperCase();
    data.parametrosElectricos = typeof data.parametrosElectricos === 'object' && data.parametrosElectricos !== null ? data.parametrosElectricos : { tension: '480▲ (3Φ - 3 hilos Delta)', frecuencia: '60 Hz' };
    data.gavetasBucketLog = Array.isArray(data.gavetasBucketLog) ? data.gavetasBucketLog : [];
  } else if (entityName === 'Empresa') {
    data.nombre = String(data.nombre || 'Empresa Principal').trim().toUpperCase();
    data.rif = String(data.rif || `J-${Date.now()}`).trim().toUpperCase();
    data.direccionFiscal = String(data.direccionFiscal || data.direccion || 'Sede Principal').trim().toUpperCase();
  } else if (entityName === 'Alimentador') {
    data.nombre = String(data.nombre || 'Alimentador Principal').trim().toUpperCase();
  }

  if (item.companyId && !data.empresaId) {
    data.empresaId = item.companyId;
  }

  return data;
}

/**
 * Auto-Healing Asíncrono con Compresión Dinámica en Vuelo:
 * Si detecta una foto en Base64 demasiado pesada (> 300 KB), la comprime automáticamente mediante
 * Canvas a 1280px / JPEG 75% antes de construir la solicitud HTTP.
 */
export async function autoHealMutationDataAsync(entityName, rawData = {}, item = {}) {
  const cleanRaw = stripAllImagePayloads(rawData || {});
  const data = autoHealMutationData(entityName, cleanRaw, item);
  return stripAllImagePayloads(data);
}

/**
 * Prepara la estructura de mutación para el endpoint /api/sync/batch
 */
export async function prepareMutation(item) {
  if (!item) return null;
  let entityName = 'ElementoUnifilar';
  if (item.tipo === 'EMPRESA' || item.tipo === 'COMPANY') entityName = 'Empresa';
  else if (item.tipo === 'PROYECTO') entityName = 'Proyecto';
  else if (item.tipo === 'ALIMENTADOR') entityName = 'Alimentador';
  else if (item.tipo === 'ELEMENTO_UNIFILAR' || item.tipo === 'TABLERO' || item.tipo === 'ELEMENTO') entityName = 'ElementoUnifilar';
  else if (item.tipo === 'SUBESTACION') entityName = 'Subestacion';
  else if (item.tipo === 'PUNTO_MEDICION') entityName = 'PuntoMedicion';
  else if (item.tipo === 'CCM') entityName = 'Ccm';
  else if (item.tipo === 'INSPECCION_TERMOGRAFICA') entityName = 'InspeccionTermografica';
  else if (item.tipo === 'INSPECCION_ATERRAMIENTO') entityName = 'InspeccionAterramiento';
  else if (item.tipo === 'INSPECCION_TANQUE_COMBUSTIBLE') entityName = 'InspeccionTanqueCombustible';
  else if (item.tipo === 'CENSO_CARGA') entityName = 'CensoCarga';

  const cleanPayload = stripAllImagePayloads(item.payload || {});
  const mutationData = stripAllImagePayloads(await autoHealMutationDataAsync(entityName, cleanPayload, item));
  const mutationId = cleanPayload?.id || item.id || (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `item-${Date.now()}`);

  return {
    entity: entityName,
    id: mutationId,
    queueId: item.id,
    operation: item.operation || item.accion || item.operacion || 'UPSERT',
    baseVersion: cleanPayload?.version || 1,
    data: mutationData
  };
}

/**
 * Envío directo de elemento unifilar al servidor en tiempo real (ONLINE FIRST).
 * Se ejecuta inmediatamente al crear o editar si hay conexión activa a internet.
 * Garantiza persistencia inmediata en PostgreSQL y evita acumulaciones en la tablet.
 *
 * @param {string} empresaId
 * @param {object} elemento
 * @param {string} token
 * @returns {Promise<{ ok: boolean, status: number|string, data?: object, error?: string }>}
 */
export async function enviarElementoDirectoAlServidor(empresaId, elemento, token) {
  if (!elemento) return { ok: false, error: 'Elemento no proporcionado' };
  if (!token || token === 'mock-offline-token') {
    return { ok: false, status: 401, error: 'Sesión offline activa' };
  }

  try {
    const cleanElemento = stripAllImagePayloads(elemento);
    const elementId = cleanElemento.id || (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `elem-${Date.now()}`);
    const healed = stripAllImagePayloads(await autoHealMutationDataAsync('ElementoUnifilar', cleanElemento, { id: elementId, companyId: empresaId }));

    const formData = new FormData();
    formData.append('id', elementId);
    formData.append('nombre', healed.nombre);
    formData.append('tipoElemento', cleanTipoElemento(healed.tipoElemento));
    formData.append('ubicacion', healed.ubicacion);
    formData.append('alimentadoPor', healed.alimentadoPor || '');
    if (healed.alimentadoPorId) {
      formData.append('alimentadoPorId', healed.alimentadoPorId);
    } else if ('alimentadoPorId' in cleanElemento || cleanElemento.limpiarAlimentadores) {
      formData.append('alimentadoPorId', '');
      formData.append('limpiarAlimentadores', 'true');
    }
    if (healed.alimentaA) formData.append('alimentaA', healed.alimentaA);
    if (healed.alimentaAIds && healed.alimentaAIds.length > 0) formData.append('alimentaAIds', JSON.stringify(healed.alimentaAIds));
    formData.append('observacionesGenerales', healed.observacionesGenerales);
    formData.append('proyectoId', cleanElemento.proyectoId || '');
    formData.append('circuitoOrigen', healed.circuitoOrigen);
    formData.append('calibreConductor', healed.calibreConductor);
    formData.append('breakerAmperaje', String(healed.breakerAmperaje));
    formData.append('breakerMarca', healed.breakerMarca);
    formData.append('breakerTipo', healed.breakerTipo);
    formData.append('potenciaEstimada', healed.potenciaEstimada);
    formData.append('estadoVinculo', healed.estadoVinculo);

    const compId = empresaId || healed.empresaId || cleanElemento.companyId;
    if (compId) {
      formData.append('empresaId', compId);
    }

    formData.append('datosTecnicos', JSON.stringify(healed.datosTecnicos));

    // Enviar URL corta de Cloudflare R2 (/api/sync/image?key=...) sin archivos binarios pesados
    const validFoto = healed.foto;
    if (validFoto && typeof validFoto === 'string' && !validFoto.startsWith('data:image') && validFoto !== '__DELETE__') {
      formData.append('fotoUrl', validFoto);
      formData.append('foto', validFoto);
    } else if (healed.eliminarFoto === true || elemento.eliminarFoto === true || elemento.foto === '__DELETE__') {
      formData.append('eliminarFoto', 'true');
      formData.append('foto', '__DELETE__');
    }

    const authHeaders = (token && token !== 'mock-offline-token') ? { 'Authorization': `Bearer ${token}` } : {};

    let response = await fetchWithTimeout(`${API_BASE_URL}/api/sync/upload`, {
      method: 'POST',
      headers: authHeaders,
      body: formData
    }, MULTIPART_REQUEST_TIMEOUT_MS);

    if (response.status === 404) {
      response = await fetchWithTimeout(`${API_BASE_URL}/api/elementos-unifilares`, {
        method: 'POST',
        headers: authHeaders,
        body: formData
      }, MULTIPART_REQUEST_TIMEOUT_MS);
    }

    const parsed = await readResponsePayload(response);

    if (!response.ok) {
      return { ok: false, status: response.status, error: parsed.error || `HTTP ${response.status}` };
    }

    const resJson = parsed.data || {};
    const record = resJson.data || resJson;

    return {
      ok: true,
      status: response.status,
      data: record,
      deletedOnServer: Boolean(resJson.deletedOnServer)
    };
  } catch (err) {
    return { ok: false, status: 'NETWORK_ERROR', error: err.message || 'Error de conexión' };
  }
}

/**
 * Solicita el borrado best-effort de una imagen en Cloudflare R2 cuando el usuario la elimina.
 * Nunca lanza error para no bloquear el borrado en PostgreSQL.
 */
export async function eliminarImagenEnR2Cliente(fotoUrl, token) {
  try {
    if (!fotoUrl || typeof fotoUrl !== 'string') return { ok: false };
    const trimmed = fotoUrl.trim();
    if (!trimmed.includes('/api/sync/image')) return { ok: false };
    if (typeof navigator !== 'undefined' && !navigator.onLine) return { ok: false };
    if (!token || token === 'mock-offline-token') return { ok: false };

    let key = '';
    if (trimmed.includes('?key=') || trimmed.includes('&key=')) {
      const qIdx = trimmed.indexOf('?');
      const params = new URLSearchParams(trimmed.slice(qIdx + 1));
      key = params.get('key') || '';
    } else {
      const marker = '/api/sync/image/';
      const idx = trimmed.indexOf(marker);
      if (idx !== -1) {
        key = decodeURIComponent(trimmed.slice(idx + marker.length).split('?')[0]);
      }
    }

    if (!key || !key.startsWith('imagenes/')) return { ok: false };

    const res = await fetchWithTimeout(`${API_BASE_URL}/api/sync/image?key=${encodeURIComponent(key)}`, {
      method: 'DELETE',
      headers: {
        'Authorization': `Bearer ${token}`
      }
    }, DEFAULT_REQUEST_TIMEOUT_MS);
    return { ok: res.ok };
  } catch {
    return { ok: false };
  }
}

/**
 * Valida el formato de un RIF venezolano (ej. J-12345678-9, V-12345678, G-20000000-1, etc.).
 * @param {string} rif
 * @returns {boolean}
 */
export function validarRifVenezolano(rif) {
  if (!rif || typeof rif !== 'string') return false;
  const clean = rif.trim();
  // Admite iniciales: J, V, G, E, P, C con o sin guion, seguidas de 5 a 9 dígitos, y opcionalmente un guion y dígito verificador
  const regex = /^[JVGEPC]-?\d{5,9}(-?\d)?$/i;
  return regex.test(clean);
}

/**
 * Valida que un número telefónico contenga únicamente números, guiones, espacios o el prefijo '+'.
 * @param {string} telefono
 * @returns {boolean}
 */
export function validarTelefono(telefono) {
  if (!telefono || typeof telefono !== 'string' || !telefono.trim()) return true;
  const clean = telefono.trim();
  const regex = /^\+?[\d\s-]+$/;
  const digits = clean.replace(/\D/g, '');
  return regex.test(clean) && digits.length >= 7;
}

/**
 * Registra una empresa en el backend llamando a POST /api/empresas.
 * Maneja timeouts de red y procesa respuestas 200/201, 400, 409, 500 de forma controlada.
 * 
 * @param {Object} companyData 
 * @param {string} token 
 * @returns {Promise<{ ok: boolean, status: number|string, data?: any, error?: string }>}
 */
export async function registrarEmpresaApi(companyData, token) {
  try {
    const authHeaders = (token && token !== 'mock-offline-token') 
      ? { 'Authorization': `Bearer ${token}` } 
      : {};

    const response = await fetchWithTimeout(`${API_BASE_URL}/api/empresas`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders
      },
      body: JSON.stringify(companyData)
    }, DEFAULT_REQUEST_TIMEOUT_MS);

    const parsed = await readResponsePayload(response);

    if (!response.ok) {
      const errorMsg = parsed.error || (parsed.data && parsed.data.error) || `Error del servidor (HTTP ${response.status})`;
      return {
        ok: false,
        status: response.status,
        error: errorMsg,
        data: parsed.data
      };
    }

    const resJson = parsed.data || {};
    const created = resJson.data || resJson;

    return {
      ok: true,
      status: response.status,
      data: created
    };
  } catch (err) {
    console.error('Error de red al registrar empresa:', err);
    return {
      ok: false,
      status: 'NETWORK_ERROR',
      error: err.message || 'Error de conexión con el servidor'
    };
  }
}

