import { useEffect, useState, useRef, useCallback } from 'react';
import useStore from '../store/useStore.js';
import { API_BASE_URL } from './api.js';
import { compressImageToBase64 } from './imageUtils.js';
import { resolveAndUploadOfflinePhotosInPayload } from './offlinePhotoStore.js';
import {
  VALID_TIPOS_ELEMENTO,
  cleanTipoElemento,
  DEFAULT_REQUEST_TIMEOUT_MS,
  MULTIPART_REQUEST_TIMEOUT_MS,
  SYNC_BATCH_SIZE,
  fetchWithTimeout,
  readResponsePayload,
  validateAndSanitizeFoto,
  dataURLtoBlob,
  stripAllImagePayloads,
  tieneImagenAdjunta,
  ENTITY_SYNC_PRIORITY,
  autoHealMutationData,
  autoHealMutationDataAsync,
  prepareMutation,
  enviarElementoDirectoAlServidor
} from './syncService.js';

// Re-exportar todas las utilidades para compatibilidad absoluta con cualquier componente
export {
  VALID_TIPOS_ELEMENTO,
  cleanTipoElemento,
  DEFAULT_REQUEST_TIMEOUT_MS,
  MULTIPART_REQUEST_TIMEOUT_MS,
  SYNC_BATCH_SIZE,
  fetchWithTimeout,
  readResponsePayload,
  validateAndSanitizeFoto,
  dataURLtoBlob,
  stripAllImagePayloads,
  tieneImagenAdjunta,
  ENTITY_SYNC_PRIORITY,
  autoHealMutationData,
  autoHealMutationDataAsync,
  prepareMutation,
  enviarElementoDirectoAlServidor
};

export function useSync() {
  const syncQueue = useStore((state) => state.syncQueue);
  const safeSyncQueue = Array.isArray(syncQueue) ? syncQueue : [];
  const removeFromQueue = useStore((state) => state.removeFromQueue);
  const markQueueItemError = useStore((state) => state.markQueueItemError);
  const clearQueueItemError = useStore((state) => state.clearQueueItemError);
  const isStoreSyncing = useStore((state) => state.isSyncing || false);
  const syncProgress = useStore((state) => state.syncProgress || null);
  const showToast = useStore((state) => state.showToast);

  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [isServerReachable, setIsServerReachable] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [isSyncing, setIsSyncing] = useState(false);

  // Semáforo de bloqueo para impedir concurrencia destructiva
  const isSyncingRef = useRef(false);
  const isServerReachableRef = useRef(isServerReachable);
  const healthCheckInFlightRef = useRef(false);

  const setServerReachableSafe = useCallback((reachable) => {
    const val = Boolean(reachable);
    isServerReachableRef.current = val;
    setIsServerReachable((prev) => (prev === val ? prev : val));
  }, []);

  // Verificación real de alcance al servidor central (evita falsos positivos de Wi-Fi sin internet)
  const checkServerReachability = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setServerReachableSafe(false);
      return false;
    }
    if (healthCheckInFlightRef.current) return isServerReachableRef.current;
    healthCheckInFlightRef.current = true;
    try {
      const res = await fetchWithTimeout(
        `${API_BASE_URL}/api/health`,
        { method: 'GET', cache: 'no-store' },
        3000
      );
      const ok = Boolean(res && res.ok);
      setServerReachableSafe(ok);
      return ok;
    } catch {
      setServerReachableSafe(false);
      return false;
    } finally {
      healthCheckInFlightRef.current = false;
    }
  }, [setServerReachableSafe]);

  const getFreshToken = useCallback(() => {
    return useStore.getState().token || (typeof localStorage !== 'undefined' ? localStorage.getItem('token') : '') || '';
  }, []);

  const getAuthHeaders = useCallback((extra = {}) => {
    const token = getFreshToken();
    return {
      'Content-Type': 'application/json',
      ...(token && token !== 'mock-offline-token' ? { 'Authorization': `Bearer ${token}` } : {}),
      ...extra
    };
  }, [getFreshToken]);

  // Manejo de eventos de conectividad de red + verificación real contra /api/health
  useEffect(() => {
    checkServerReachability();

    const handleOnline = async () => {
      setIsOnline(true);
      const reachable = await checkServerReachability();
      if (!reachable) return;
      const state = useStore.getState();
      const currentQueue = Array.isArray(state.syncQueue) ? state.syncQueue : [];
      if (state.token && state.token !== 'mock-offline-token') {
        if (currentQueue.length > 0) {
          procesarColaSincronizacion(false);
        } else {
          state.pullInitialData?.();
        }
      }
    };
    const handleOffline = () => {
      setIsOnline(false);
      setServerReachableSafe(false);
      useStore.getState().setSyncProgress?.(null);
    };

    const handleTriggerSyncEvent = async () => {
      if (typeof navigator !== 'undefined' && navigator.onLine) {
        const reachable = await checkServerReachability();
        if (reachable) {
          procesarColaSincronizacion(false);
        }
      }
    };

    const healthInterval = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      checkServerReachability();
    }, 20000);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('selectric-trigger-sync', handleTriggerSyncEvent);

    return () => {
      clearInterval(healthInterval);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('selectric-trigger-sync', handleTriggerSyncEvent);
    };
  }, [checkServerReachability, setServerReachableSafe]);

  // Auto-sincronización silenciosa entre dispositivos:
  // 1) Al volver a enfocar la pestaña / desbloquear la tablet (cooldown mínimo de 10s)
  // 2) Polling ligero cada 25 segundos si está online, visible y sin input activo
  const lastAutoSyncRef = useRef(0);

  useEffect(() => {
    const isActivelyTyping = () => {
      if (typeof document === 'undefined') return false;
      const el = document.activeElement;
      const tag = el?.tagName ? String(el.tagName).toUpperCase() : '';
      return (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') && !el.readOnly && !el.disabled;
    };

    const runSilentSync = async (minCooldownMs = 10000) => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      if (isSyncingRef.current || isActivelyTyping()) return;

      const reachable = await checkServerReachability();
      if (!reachable) return;

      const state = useStore.getState();
      if (!state.token || state.token === 'mock-offline-token') return;

      const now = Date.now();
      if (now - (state.lastLocalSaveAt || 0) < 15000) return;
      if (now - lastAutoSyncRef.current < minCooldownMs) return;
      lastAutoSyncRef.current = now;

      const q = Array.isArray(state.syncQueue) ? state.syncQueue : [];
      if (q.length > 0) {
        procesarColaSincronizacion(false);
      } else {
        state.pullInitialData?.();
      }
    };

    const handleFocusOrVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        runSilentSync(10000);
      }
    };

    window.addEventListener('focus', handleFocusOrVisibility);
    document.addEventListener('visibilitychange', handleFocusOrVisibility);

    const pollTimer = setInterval(() => {
      runSilentSync(24000);
    }, 25000);

    return () => {
      window.removeEventListener('focus', handleFocusOrVisibility);
      document.removeEventListener('visibilitychange', handleFocusOrVisibility);
      clearInterval(pollTimer);
    };
  }, []);

  // Control de reintentos con backoff progresivo
  const retryCountRef = useRef(0);
  const lastSyncAttemptRef = useRef(0);
  const syncTimeoutRef = useRef(null);
  const prevQueueLengthRef = useRef(safeSyncQueue.length);

  // Disparar sincronización automática cuando cambie la red o la cola de elementos (con backoff progresivo)
  useEffect(() => {
    // Si la cola aumentó de tamaño (nuevo elemento local agregado), reiniciar contador de reintentos
    if (safeSyncQueue.length > prevQueueLengthRef.current) {
      retryCountRef.current = 0;
    }
    prevQueueLengthRef.current = safeSyncQueue.length;

    // Si la cola está vacía (0 pendientes), limpiar timeouts y forzar el reseteo de flags de sincronización
    if (safeSyncQueue.length === 0) {
      if (syncTimeoutRef.current) {
        clearTimeout(syncTimeoutRef.current);
        syncTimeoutRef.current = null;
      }
      retryCountRef.current = 0;
      if (isSyncingRef.current) {
        isSyncingRef.current = false;
        setIsSyncing(false);
        useStore.getState().setIsSyncing?.(false);
      }
      if (useStore.getState().syncProgress) {
        useStore.getState().setSyncProgress?.(null);
      }
      return;
    }

    if (isOnline && isServerReachable && safeSyncQueue.length > 0 && !isSyncingRef.current) {
      const activeToken = getFreshToken();
      if (!activeToken || activeToken === 'mock-offline-token') return;
      if (retryCountRef.current >= 5) {
        console.warn('[SYNC CLIENT] ⏸️ Reintentos automáticos en pausa tras 5 intentos. Presione "Sincronizar Ahora" para forzar.');
        return;
      }

      const backoffMs = Math.min(2000 * Math.pow(1.5, retryCountRef.current), 25000);
      const now = Date.now();
      const elapsed = now - lastSyncAttemptRef.current;

      if (elapsed < backoffMs) {
        if (!syncTimeoutRef.current) {
          syncTimeoutRef.current = setTimeout(() => {
            syncTimeoutRef.current = null;
            const q = Array.isArray(useStore.getState().syncQueue) ? useStore.getState().syncQueue : [];
            if (!isSyncingRef.current && isServerReachableRef.current && q.length > 0) {
              lastSyncAttemptRef.current = Date.now();
              procesarColaSincronizacion(false);
            }
          }, backoffMs - elapsed);
        }
        return;
      }

      lastSyncAttemptRef.current = now;
      procesarColaSincronizacion(false);
    }
  }, [isOnline, isServerReachable, safeSyncQueue.length, getFreshToken]);

  /**
   * Envía un micro-lote de mutaciones (máximo 3 elementos) a /api/sync/batch con timeout robusto de 25s.
   * Utiliza readResponsePayload para evitar errores de stream duplicado.
   */
  const sincronizarLote = async (mutaciones, timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS) => {
    try {
      const safeMutations = Array.isArray(mutaciones) ? mutaciones : [];
      const payloadString = JSON.stringify({ mutations: safeMutations });
      const payloadBytes = payloadString.length;
      console.log(`[SYNC CLIENT] 📤 Enviando lote de ${safeMutations.length} mutaciones (${(payloadBytes / 1024).toFixed(0)} KB) a ${API_BASE_URL}/api/sync/batch`);

      const response = await fetchWithTimeout(`${API_BASE_URL}/api/sync/batch`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: payloadString
      }, timeoutMs);

      console.log(`[SYNC CLIENT] 📥 Respuesta del backend: HTTP ${response.status} ${response.statusText}`);
      setServerReachableSafe(true);

      if (response.status === 401 || response.status === 403) {
        console.warn(`[SYNC CLIENT] 🔒 Error de autenticación HTTP ${response.status}.`);
        useStore.getState().handleAuthError?.(response.status);
        return { success: false, status: response.status, error: 'Sesión expirada' };
      }

      // Lectura segura garantizada sin doble lectura de stream
      const parsed = await readResponsePayload(response);

      if (response.status === 413 || parsed.error?.includes('FUNCTION_PAYLOAD_TOO_LARGE') || parsed.error?.includes('Payload Too Large')) {
        console.warn(`[SYNC CLIENT] ⚠️ Error 413 Payload Too Large (${(payloadBytes / 1024).toFixed(0)} KB). Se requiere degradación a elemento por elemento.`);
        return { success: false, status: 413, error: 'Payload excede límite de 4.5MB en Vercel (Payload Too Large)' };
      }

      if (!response.ok) {
        console.error(`[SYNC CLIENT] ❌ Error HTTP ${response.status}:`, parsed.error);
        return { success: false, status: response.status, error: parsed.error || `Error HTTP ${response.status}` };
      }

      return { success: true, data: parsed.data || {} };
    } catch (err) {
      console.error('[SYNC CLIENT] 🔌 Error de red/timeout en sincronizarLote:', err);
      setServerReachableSafe(false);
      return { success: false, status: 'NETWORK_ERROR', error: err.message || 'Error de conexión' };
    }
  };

  /**
   * Sincronización individual de elemento multipart con fotografía vía FormData y timeout de 30s.
   * Sanitiza la foto antes de enviarla para evitar errores fatales en Prisma.
   */
  const sincronizarElementoUnifilar = async (empresaId, rawElemento, queueItemId) => {
    try {
      const elemento = stripAllImagePayloads(rawElemento || {});
      const elementId = elemento?.id || queueItemId;
      const healed = stripAllImagePayloads(await autoHealMutationDataAsync('ElementoUnifilar', elemento || {}, { id: elementId, companyId: empresaId }));

      const formData = new FormData();
      formData.append('id', elementId);
      formData.append('nombre', healed.nombre);
      formData.append('tipoElemento', cleanTipoElemento(healed.tipoElemento));
      formData.append('ubicacion', healed.ubicacion);
      formData.append('alimentadoPor', healed.alimentadoPor);
      if (healed.alimentadoPorId) formData.append('alimentadoPorId', healed.alimentadoPorId);
      formData.append('observacionesGenerales', healed.observacionesGenerales);
      formData.append('proyectoId', elemento?.proyectoId || '');
      formData.append('circuitoOrigen', healed.circuitoOrigen);
      formData.append('calibreConductor', healed.calibreConductor);
      formData.append('breakerAmperaje', String(healed.breakerAmperaje));
      formData.append('breakerMarca', healed.breakerMarca);
      formData.append('breakerTipo', healed.breakerTipo);
      formData.append('potenciaEstimada', healed.potenciaEstimada);
      formData.append('estadoVinculo', healed.estadoVinculo);

      const compId = empresaId || healed.empresaId || elemento?.companyId;
      if (compId) {
        formData.append('empresaId', compId);
      }

      formData.append('datosTecnicos', JSON.stringify(healed.datosTecnicos));

      // Módulo de imágenes pausado: nunca adjuntar blobs ni data:image/...
      const validFoto = healed.foto;
      if (validFoto && typeof validFoto === 'string' && !validFoto.startsWith('data:image') && validFoto !== '__DELETE__') {
        formData.append('fotoUrl', validFoto);
      } else if (healed.eliminarFoto === true || rawElemento?.eliminarFoto === true || rawElemento?.foto === '__DELETE__') {
        formData.append('eliminarFoto', 'true');
        formData.append('foto', '__DELETE__');
      }

      const token = getFreshToken();
      let response = await fetchWithTimeout(`${API_BASE_URL}/api/sync/upload`, {
        method: 'POST',
        headers: {
          ...(token && token !== 'mock-offline-token' ? { 'Authorization': `Bearer ${token}` } : {})
        },
        body: formData
      }, MULTIPART_REQUEST_TIMEOUT_MS);

      if (response.status === 404) {
        response = await fetchWithTimeout(`${API_BASE_URL}/api/elementos-unifilares`, {
          method: 'POST',
          headers: {
            ...(token && token !== 'mock-offline-token' ? { 'Authorization': `Bearer ${token}` } : {})
          },
          body: formData
        }, MULTIPART_REQUEST_TIMEOUT_MS);
      }

      if (response.status === 401 || response.status === 403) {
        useStore.getState().handleAuthError?.(response.status);
        return { success: false, status: response.status, error: 'Sesión expirada' };
      }

      const parsed = await readResponsePayload(response);

      if (!response.ok) {
        return { success: false, status: response.status, error: parsed.error || `Error HTTP ${response.status}` };
      }

      const resJson = parsed.data || {};
      const record = resJson.data || resJson;
      if (record) {
        const returnedFoto = record.foto || resJson.foto;
        const normalizedFoto = returnedFoto
          ? ((returnedFoto.startsWith('data:') || returnedFoto.startsWith('http://') || returnedFoto.startsWith('https://') || returnedFoto.startsWith('blob:'))
              ? returnedFoto
              : `${API_BASE_URL}${returnedFoto}`)
          : null;

        useStore.getState().updateElementoUnifilar(elemento?.proyectoId, elementId, {
          foto: normalizedFoto,
          fotoBlob: null,
          version: record.version || 1
        }, { skipNetworkSync: true });
      }

      return { success: true, data: record };
    } catch (error) {
      console.error('[SYNC MULTIPART] 🔌 Error en sincronizarElementoUnifilar:', error);
      return { success: false, status: 'NETWORK_ERROR', error: error.message };
    }
  };

  /**
   * Sincronización individual de proyecto con timeout y lectura segura de respuesta
   */
  const sincronizarProyecto = async (empresaId, proyecto) => {
    try {
      const respNom = proyecto?.responsableNombre !== undefined ? proyecto.responsableNombre : (typeof proyecto?.responsable === 'object' ? proyecto.responsable?.nombre : proyecto?.responsable) || '';
      const respTel = proyecto?.responsableTelefono !== undefined ? proyecto.responsableTelefono : (typeof proyecto?.responsable === 'object' ? proyecto.responsable?.telefono : '') || '';
      const respMail = proyecto?.responsableEmail !== undefined ? proyecto.responsableEmail : (typeof proyecto?.responsable === 'object' ? proyecto.responsable?.email : '') || '';
      const dir = proyecto?.direccion || proyecto?.ubicacion || '';

      const payload = {
        id: proyecto?.id,
        nombre: proyecto?.nombre,
        descripcion: proyecto?.descripcion || '',
        direccion: dir,
        ubicacion: dir,
        responsableNombre: respNom,
        responsableTelefono: respTel,
        responsableEmail: respMail,
        responsable: { nombre: respNom, telefono: respTel, email: respMail },
        empresaId
      };

      const response = await fetchWithTimeout(`${API_BASE_URL}/api/proyectos`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(payload)
      }, DEFAULT_REQUEST_TIMEOUT_MS);

      if (response.status === 401 || response.status === 403) {
        useStore.getState().handleAuthError?.(response.status);
        return { success: false, status: response.status, error: 'Sesión expirada' };
      }

      const parsed = await readResponsePayload(response);

      if (!response.ok) {
        return { success: false, status: response.status, error: parsed.error };
      }

      return { success: true, data: parsed.data };
    } catch (error) {
      return { success: false, status: 'NETWORK_ERROR', error: error.message };
    }
  };

  /**
   * Aplica la actualización de registros en el store local tras confirmación del backend
   * de forma silenciosa (skipNetworkSync: true) para evitar bucles de re-envío.
   */
  const actualizarRegistroEnStore = (appItem) => {
    if (!appItem || !appItem.record) return;
    const rec = appItem.record;
    if (appItem.entity === 'ElementoUnifilar' || appItem.entity === 'Tablero') {
      useStore.getState().updateElementoUnifilar(rec.proyectoId, appItem.id, {
        ...(rec.foto !== undefined ? { foto: rec.foto || null } : {}),
        fotoBlob: null,
        version: rec.version
      }, { skipNetworkSync: true });
    } else if (appItem.entity === 'Subestacion') {
      useStore.getState().updateSubestacion?.(rec.proyectoId, appItem.id, { version: rec.version }, { skipNetworkSync: true });
    } else if (appItem.entity === 'PuntoMedicion') {
      useStore.getState().updatePuntoMedicion?.(rec.proyectoId, appItem.id, { version: rec.version }, { skipNetworkSync: true });
    } else if (appItem.entity === 'Ccm') {
      useStore.getState().updateCcm?.(rec.proyectoId, appItem.id, { version: rec.version }, { skipNetworkSync: true });
    }
  };

  /**
   * PROCESO CENTRAL DE SINCRONIZACIÓN POR MICRO-LOTES Y SECUENCIAL
   * 1. Ordena mutaciones con prioridad padre (Proyectos primero).
   * 2. Recorre en micro-lotes de 3 en 3 (o elemento por elemento para fotos).
   * 3. Remueve inmediatamente de la cola cada elemento que suba exitosamente.
   * 4. Si un ítem falla, captura su error y continúa con los demás sin bloquear.
   * 5. Emite progreso en tiempo real ("Sincronizando X de Y...").
   */
  const procesarColaSincronizacion = async (isManual = false) => {
    if (isSyncingRef.current) return { success: false, busy: true };

    if (isManual) {
      retryCountRef.current = 0;
      if (syncTimeoutRef.current) {
        clearTimeout(syncTimeoutRef.current);
        syncTimeoutRef.current = null;
      }
    }

    const token = getFreshToken();
    if (!token || token === 'mock-offline-token') {
      return { success: false, offline: true, error: 'Sin sesión activa con el servidor central' };
    }

    if (!navigator.onLine) {
      return { success: false, offline: true, error: 'Sin conexión a internet' };
    }

    try {
      isSyncingRef.current = true;
      setIsSyncing(true);
      useStore.getState().setIsSyncing?.(true);

      // Limpiar errores previos en la cola para un reintento limpio
      useStore.getState().clearAllQueueErrors?.();

      const initialQueue = Array.isArray(useStore.getState().syncQueue) ? [...useStore.getState().syncQueue] : [];
      if (initialQueue.length === 0) {
        useStore.getState().setSyncProgress?.(null);
        useStore.getState().setIsSyncing?.(false);
        setIsSyncing(false);
        isSyncingRef.current = false;
        return { success: true, count: 0 };
      }

      // Ordenar por prioridad relacional con respaldos de array
      const sortedQueue = initialQueue.sort((a, b) => {
        const prioA = ENTITY_SYNC_PRIORITY[a?.tipo] || 99;
        const prioB = ENTITY_SYNC_PRIORITY[b?.tipo] || 99;
        return prioA - prioB;
      });

      const totalItems = sortedQueue.length;
      let processedCount = 0;
      let successCount = 0;
      let errorCount = 0;

      console.group(`🔄 [SYNC PROCESADOR] Iniciando sincronización de ${totalItems} elementos pendientes`);

      useStore.getState().setSyncProgress?.({
        current: 0,
        total: totalItems,
        message: `Iniciando sincronización de ${totalItems} elementos...`,
        currentName: '',
        successCount: 0,
        errorCount: 0
      });

      // Separar elementos que requieren multipart (fotos) de elementos JSON puros
      const multipartItems = [];
      const jsonItems = [];

      for (const item of sortedQueue) {
        if (!item) continue;
        if (tieneImagenAdjunta(item)) {
          multipartItems.push(item);
        } else {
          jsonItems.push(item);
        }
      }

      // PASO 1: PROCESAR ELEMENTOS JSON EN MICRO-LOTES DE 3 EN 3
      for (let i = 0; i < jsonItems.length; i += SYNC_BATCH_SIZE) {
        if (!navigator.onLine) {
          console.warn('[SYNC CLIENT] Conexión perdida durante el procesamiento de la cola.');
          break;
        }

        const chunk = jsonItems.slice(i, i + SYNC_BATCH_SIZE);
        const safeChunk = Array.isArray(chunk) ? chunk : [];
        const freshToken = getFreshToken();
        const hydratedChunk = [];
        let authExpiredDuringPhotoUpload = false;

        for (const item of safeChunk) {
          try {
            const { payload: resolvedPayload, uploadedCount } = await resolveAndUploadOfflinePhotosInPayload(
              item?.payload,
              API_BASE_URL,
              freshToken
            );
            if (uploadedCount > 0) {
              hydratedChunk.push({ ...item, payload: resolvedPayload });
            } else {
              hydratedChunk.push(item);
            }
          } catch (photoErr) {
            if (photoErr?.status === 401 || photoErr?.status === 403) {
              authExpiredDuringPhotoUpload = true;
              break;
            }
            hydratedChunk.push(item);
          }
        }

        if (authExpiredDuringPhotoUpload) {
          const pendingCount = (useStore.getState().syncQueue || []).length;
          showToast?.(`Sesión vencida: vuelve a iniciar sesión para subir tus ${pendingCount} cambio(s) pendiente(s).`, 'warning');
          break;
        }

        const chunkMutations = (await Promise.all(hydratedChunk.map(prepareMutation))).filter(Boolean);

        const currentStep = Math.min(processedCount + safeChunk.length, totalItems);
        const itemNames = safeChunk.map((c) => c?.payload?.nombre || c?.payload?.codigo || c?.tipo || 'Ítem').join(', ');

        useStore.getState().setSyncProgress?.({
          current: currentStep,
          total: totalItems,
          message: `Sincronizando ${currentStep} de ${totalItems}...`,
          currentName: itemNames,
          successCount,
          errorCount
        });

        console.log(`[SYNC LOTE] Procesando micro-lote (${safeChunk.length} elementos):`, safeChunk.map((c) => c?.id));
        let batchRes = await sincronizarLote(chunkMutations, DEFAULT_REQUEST_TIMEOUT_MS);

        if (batchRes.status === 401 || batchRes.status === 403) {
          const pendingCount = (useStore.getState().syncQueue || []).length;
          console.warn('[SYNC CLIENT] Sesión expirada durante la sincronización.');
          showToast?.(`Sesión vencida: vuelve a iniciar sesión para subir tus ${pendingCount} cambio(s) pendiente(s).`, 'warning');
          break;
        }

        // Si el micro-lote se aplicó con éxito (HTTP 200)
        if (batchRes.success && batchRes.data?.applied) {
          const applied = Array.isArray(batchRes.data.applied) ? batchRes.data.applied : [];
          const conflicts = Array.isArray(batchRes.data.conflicts) ? batchRes.data.conflicts : [];
          const appliedIdSet = new Set(applied.map((a) => a?.id).filter(Boolean));
          const conflictMap = new Map(conflicts.map((c) => [c?.id, c?.error || 'Conflicto']));

          // Tratar cada elemento del micro-lote de forma individual e inmediata
          for (const item of safeChunk) {
            const mutId = item?.payload?.id || item?.id;
            if (appliedIdSet.has(mutId) || appliedIdSet.has(item?.id)) {
              console.log(`[SYNC CLIENT] ✅ Ítem sincronizado exitosamente: ${item?.id}. Removiendo de cola local.`);
              removeFromQueue(item?.id);
              if (item?.payload?.id && item?.payload.id !== item?.id) {
                removeFromQueue(item.payload.id);
              }
              successCount++;
              processedCount++;

              const appRecord = applied.find((a) => a?.id === mutId || a?.id === item?.id);
              if (appRecord?.deletedOnServer) {
                useStore.getState().pullInitialData?.({ force: true });
              } else if (appRecord) {
                actualizarRegistroEnStore(appRecord);
              }
            } else if (conflictMap.has(mutId) || conflictMap.has(item?.id)) {
              const err = conflictMap.get(mutId) || conflictMap.get(item?.id);
              console.warn(`[SYNC CLIENT] ⚠️ Conflicto en ítem ${item?.id}:`, err);
              markQueueItemError(item?.id, err);
              errorCount++;
              processedCount++;
            } else {
              // Si no vino explícito en applied ni en conflicts, NO eliminar de la cola para evitar pérdida silenciosa
              const ambiguousErr = 'Respuesta del servidor sin confirmación explícita de aplicación';
              console.warn(`[SYNC CLIENT] ⚠️ Respuesta ambigua para ítem ${item?.id}: reteniendo en cola local.`);
              markQueueItemError(item?.id, ambiguousErr);
              errorCount++;
              processedCount++;
            }
          }
        } else {
          // DEGRADACIÓN A ELEMENTO POR ELEMENTO:
          // Si el micro-lote completo falló (ej. error 400 por payload o timeout de red),
          // intentamos cada elemento individualmente para que un ítem atascado no bloquee a los otros 2.
          console.warn(`[SYNC CLIENT] ⚠️ Micro-lote falló (${batchRes.error || batchRes.status}). Degradando a sincronización elemento por elemento...`);

          for (const item of safeChunk) {
            if (!navigator.onLine) break;

            const singleMutation = await prepareMutation(item);
            if (!singleMutation) {
              processedCount++;
              continue;
            }

            const singleName = item?.payload?.nombre || item?.payload?.codigo || item?.tipo || 'Elemento';
            useStore.getState().setSyncProgress?.({
              current: processedCount + 1,
              total: totalItems,
              message: `Sincronizando ${processedCount + 1} de ${totalItems}...`,
              currentName: singleName,
              successCount,
              errorCount
            });

            console.log(`[SYNC INDIVIDUAL] Reintentando ítem individualmente: ${item?.id} (${singleName})`);
            const singleRes = await sincronizarLote([singleMutation], DEFAULT_REQUEST_TIMEOUT_MS);

            if (singleRes.status === 401 || singleRes.status === 403) {
              break;
            }

            const singleApplied = Array.isArray(singleRes.data?.applied) ? singleRes.data.applied : [];
            if (singleRes.success && singleApplied.length > 0) {
              console.log(`[SYNC CLIENT] ✅ Ítem individual sincronizado exitosamente: ${item?.id}. Removiendo de cola local.`);
              removeFromQueue(item?.id);
              if (item?.payload?.id && item?.payload.id !== item?.id) {
                removeFromQueue(item.payload.id);
              }
              clearQueueItemError(item?.id);
              successCount++;
              processedCount++;

              const appRecord = singleApplied[0];
              if (appRecord) actualizarRegistroEnStore(appRecord);
            } else {
              // CAPTURA DE ERROR ESPECÍFICO DEL ÍTEM:
              // Marcamos el error en este ítem puntual y CONTINUAMOS con el siguiente
              const errMsg = singleRes.error || (singleRes.data?.conflicts?.[0]?.error) || `Fallo al sincronizar (HTTP ${singleRes.status || 'ERROR'})`;
              console.warn(`[SYNC CLIENT] ❌ Error puntual en ítem ${item?.id}:`, errMsg);
              markQueueItemError(item?.id, errMsg);
              errorCount++;
              processedCount++;
            }
          }
        }
      }

      // PASO 2: PROCESAR ELEMENTOS CON ARCHIVOS (FOTOGRAFÍAS MULTIPART) UNO A UNO
      for (const item of multipartItems) {
        if (!navigator.onLine) {
          console.warn('[SYNC MULTIPART] Conexión perdida durante envío de fotos.');
          break;
        }

        const itemName = item?.payload?.nombre || item?.payload?.codigo || 'Elemento con fotografía';
        useStore.getState().setSyncProgress?.({
          current: processedCount + 1,
          total: totalItems,
          message: `Sincronizando fotografía ${processedCount + 1} de ${totalItems}...`,
          currentName: itemName,
          successCount,
          errorCount
        });

        console.log(`[SYNC MULTIPART] 📸 Subiendo elemento con archivo: ${item?.id} (${itemName})`);
        let res = null;

        if (item?.tipo === 'PROYECTO') {
          res = await sincronizarProyecto(item?.companyId, item?.payload);
        } else if (
          item?.tipo === 'SUBESTACION' ||
          item?.tipo === 'CCM' ||
          item?.tipo === 'PUNTO_MEDICION' ||
          item?.tipo === 'EMPRESA' ||
          item?.tipo === 'COMPANY' ||
          item?.tipo === 'ALIMENTADOR' ||
          item?.tipo === 'INSPECCION_TERMOGRAFICA' ||
          item?.tipo === 'INSPECCION_ATERRAMIENTO' ||
          item?.tipo === 'INSPECCION_TANQUE_COMBUSTIBLE'
        ) {
          const singleMutation = await prepareMutation(item);
          if (singleMutation) {
            const batchSingle = await sincronizarLote([singleMutation], MULTIPART_REQUEST_TIMEOUT_MS);
            const singleApplied = Array.isArray(batchSingle.data?.applied) ? batchSingle.data.applied : [];
            if (batchSingle.success && singleApplied.length > 0) {
              actualizarRegistroEnStore(singleApplied[0]);
              res = { success: true, status: batchSingle.status, data: singleApplied[0] };
            } else {
              res = {
                success: false,
                status: batchSingle.status,
                error: batchSingle.error || batchSingle.data?.conflicts?.[0]?.error || 'Error en lote individual'
              };
            }
          } else {
            res = { success: false, error: 'Mutación inválida' };
          }
        } else {
          res = await sincronizarElementoUnifilar(item?.companyId, item?.payload, item?.id);
        }

        if (res && (res.status === 401 || res?.status === 403)) {
          break;
        }

        if (res && res.success) {
          console.log(`[SYNC MULTIPART] ✅ Fotografía e información subidas para ${item?.id}. Removiendo de cola local.`);
          removeFromQueue(item?.id);
          if (item?.payload?.id && item?.payload.id !== item?.id) {
            removeFromQueue(item.payload.id);
          }
          clearQueueItemError(item?.id);
          successCount++;
          processedCount++;
        } else {
          // Captura de error puntual para esta imagen sin bloquear a los demás
          const errDetail = res?.error || `Error HTTP ${res?.status || 'desconocido'}`;
          console.warn(`[SYNC MULTIPART] ❌ No se pudo enviar foto de ${item?.id}: ${errDetail}. Continuando con la cola.`);
          markQueueItemError(item?.id, errDetail);
          errorCount++;
          processedCount++;
        }
      }

      const finalRemainingQueue = Array.isArray(useStore.getState().syncQueue) ? useStore.getState().syncQueue : [];

      if (successCount > 0) {
        retryCountRef.current = 0;
      } else if (errorCount > 0) {
        retryCountRef.current += 1;
      }

      // Si toda la cola se vació con éxito
      if (finalRemainingQueue.length === 0) {
        console.log('[SYNC CLIENT] 🎉 Toda la cola se sincronizó exitosamente.');
        if (showToast) {
          showToast('¡Todos los datos y fotografías han sido sincronizados exitosamente!', 'success');
        }
        if (successCount > 0) {
          await useStore.getState().pullInitialData?.();
        }
      } else if (successCount > 0 && errorCount > 0) {
        if (showToast) {
          showToast(`Sincronizados ${successCount} elementos. ${errorCount} elemento(s) no pudieron subirse (ver detalles).`, 'warning');
        }
      } else if (successCount === 0 && errorCount > 0 && isManual) {
        if (showToast) {
          showToast(`No se pudieron sincronizar los elementos pendientes. Revisa los detalles en la cola.`, 'error');
        }
      }

      // Limpiar inmediatamente el indicador de progreso para que la UI no quede pegada
      useStore.getState().setSyncProgress?.(null);

      return {
        success: finalRemainingQueue.length === 0,
        appliedCount: successCount,
        errorCount: errorCount,
        remainingCount: finalRemainingQueue.length
      };
    } catch (criticalErr) {
      console.error('[SYNC CRITICAL] 💥 Excepción no controlada en procesarColaSincronizacion:', criticalErr);
      useStore.getState().setSyncProgress?.(null);
      return { success: false, error: criticalErr.message || 'Error inesperado' };
    } finally {
      setIsSyncing(false);
      isSyncingRef.current = false;
      useStore.getState().setIsSyncing?.(false);
      useStore.getState().setSyncProgress?.(null);
      console.groupEnd();
    }
  };

  /**
   * Sincroniza un elemento específico de forma individual (Depuración Local)
   */
  const syncSingleItem = async (itemId) => {
    if (!itemId) return { success: false, error: 'ID no proporcionado' };
    const currentQueue = Array.isArray(useStore.getState().syncQueue) ? useStore.getState().syncQueue : [];
    const item = currentQueue.find((q) => q?.id === itemId || q?.payload?.id === itemId);
    if (!item) return { success: false, error: 'Elemento no encontrado en la cola' };

    clearQueueItemError(item.id);
    useStore.getState().setIsSyncing?.(true);

    try {
      if (tieneImagenAdjunta(item)) {
        let res = null;
        if (item.tipo === 'PROYECTO') {
          res = await sincronizarProyecto(item.companyId, item.payload);
        } else if (
          item.tipo === 'ELEMENTO_UNIFILAR' ||
          item.tipo === 'TABLERO' ||
          item.tipo === 'ELEMENTO' ||
          !item.tipo
        ) {
          res = await sincronizarElementoUnifilar(item.companyId, item.payload, item.id);
        } else {
          const singleMutation = await prepareMutation(item);
          if (singleMutation) {
            const batchSingle = await sincronizarLote([singleMutation], MULTIPART_REQUEST_TIMEOUT_MS);
            const singleApplied = Array.isArray(batchSingle.data?.applied) ? batchSingle.data.applied : [];
            if (batchSingle.success && singleApplied.length > 0) {
              res = { success: true, status: batchSingle.status, data: singleApplied[0] };
            } else {
              res = {
                success: false,
                status: batchSingle.status,
                error: batchSingle.error || batchSingle.data?.conflicts?.[0]?.error || 'Error al sincronizar'
              };
            }
          } else {
            res = { success: false, error: 'Mutación inválida' };
          }
        }

        if (res?.success) {
          removeFromQueue(item.id);
          if (item.payload?.id) removeFromQueue(item.payload.id);
          if (res.data) {
            actualizarRegistroEnStore(res.data);
          }
          if (showToast) showToast('Elemento sincronizado exitosamente', 'success');
          return { success: true };
        } else {
          const err = res?.error || 'Error al sincronizar';
          markQueueItemError(item.id, err);
          if (showToast) showToast(`Error: ${err}`, 'error');
          return { success: false, error: err };
        }
      } else {
        const mutation = await prepareMutation(item);
        const res = await sincronizarLote([mutation], DEFAULT_REQUEST_TIMEOUT_MS);
        const resApplied = Array.isArray(res.data?.applied) ? res.data.applied : [];
        if (res.success && resApplied.length > 0) {
          removeFromQueue(item.id);
          if (item.payload?.id) removeFromQueue(item.payload.id);
          actualizarRegistroEnStore(resApplied[0]);
          if (showToast) showToast('Elemento sincronizado exitosamente', 'success');
          return { success: true };
        } else {
          const err = res.error || res.data?.conflicts?.[0]?.error || 'Error al sincronizar';
          markQueueItemError(item.id, err);
          if (showToast) showToast(`Error: ${err}`, 'error');
          return { success: false, error: err };
        }
      }
    } finally {
      useStore.getState().setIsSyncing?.(false);
    }
  };

  /**
   * Elimina un elemento corrupto o atascado de la cola de sincronización
   */
  const removeSingleItem = (itemId) => {
    if (!itemId) return;
    removeFromQueue(itemId);
    if (showToast) {
      showToast('Elemento descartado de la cola local.', 'info');
    }
  };

  /**
   * Limpia toda la cola de sincronización pendiente
   */
  const clearQueue = () => {
    useStore.getState().clearSyncQueue?.();
    if (showToast) {
      showToast('Cola de sincronización vaciada por completo.', 'info');
    }
  };

  return {
    isOnline,
    isServerReachable,
    checkServerReachability,
    isSyncing: isSyncing || isStoreSyncing,
    pendingCount: safeSyncQueue.length,
    syncProgress,
    triggerSync: () => procesarColaSincronizacion(true),
    syncSingleItem,
    removeSingleItem,
    clearQueue,
    syncPendingData: () => procesarColaSincronizacion(true),
    pullInitialData: () => useStore.getState().pullInitialData?.(),
    refreshFromServer: () => useStore.getState().pullInitialData?.({ force: true })
  };
}

export default useSync;
