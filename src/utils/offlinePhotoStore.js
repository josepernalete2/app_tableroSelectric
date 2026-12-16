import localforage from 'localforage';

const OFFLINE_PHOTO_PREFIX = 'offline-photo://';

const offlinePhotoDb = localforage.createInstance({
  name: 'app-tableros-electricos',
  storeName: 'offline_photos_store'
});

export function isOfflinePhotoUri(val) {
  return typeof val === 'string' && val.trim().startsWith(OFFLINE_PHOTO_PREFIX);
}

function extractKey(uri) {
  if (!isOfflinePhotoUri(uri)) return '';
  return uri.trim().slice(OFFLINE_PHOTO_PREFIX.length);
}

export async function saveOfflinePhoto(blob, meta = {}) {
  if (!blob) throw new Error('Blob de fotografía requerido');
  const id = typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `ph_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const uri = `${OFFLINE_PHOTO_PREFIX}${id}`;
  const mimeType = meta.mimeType || blob.type || 'image/jpeg';
  const ext = meta.ext || (mimeType.includes('png') ? 'png' : mimeType.includes('webp') ? 'webp' : 'jpg');

  await offlinePhotoDb.setItem(id, {
    blob,
    mimeType,
    ext,
    createdAt: Date.now(),
    ...meta
  });

  return uri;
}

export async function getOfflinePhotoRecord(uri) {
  const key = extractKey(uri);
  if (!key) return null;
  try {
    const rec = await offlinePhotoDb.getItem(key);
    return rec && rec.blob ? rec : null;
  } catch (err) {
    console.warn('[offlinePhotoStore] Error leyendo foto offline:', err);
    return null;
  }
}

export async function getOfflinePhotoBlob(uri) {
  const rec = await getOfflinePhotoRecord(uri);
  return rec?.blob || null;
}

export async function removeOfflinePhoto(uri) {
  const key = extractKey(uri);
  if (!key) return;
  try {
    await offlinePhotoDb.removeItem(key);
  } catch (err) {
    console.warn('[offlinePhotoStore] Error eliminando foto offline:', err);
  }
}

async function uploadOfflineUriToR2(uri, apiBaseUrl, token) {
  const rec = await getOfflinePhotoRecord(uri);
  if (!rec || !rec.blob) return null;

  const mimeType = rec.mimeType || rec.blob.type || 'image/jpeg';
  const ext = rec.ext || (mimeType.includes('png') ? 'png' : mimeType.includes('webp') ? 'webp' : 'jpg');
  const uploadFile = new File([rec.blob], `foto.${ext}`, { type: mimeType });
  const formData = new FormData();
  formData.append('foto', uploadFile, `foto.${ext}`);

  const response = await fetch(`${apiBaseUrl}/api/sync/upload-image`, {
    method: 'POST',
    headers: token && token !== 'mock-offline-token' ? { Authorization: `Bearer ${token}` } : {},
    body: formData
  });

  if (response.status === 401 || response.status === 403) {
    const authErr = new Error('Sesión expirada al subir fotografía offline');
    authErr.status = response.status;
    throw authErr;
  }

  const rawText = await response.text();
  let result = {};
  try {
    result = rawText ? JSON.parse(rawText) : {};
  } catch {
    result = {};
  }

  if (!response.ok || !result.ok || !result.url) {
    throw new Error(result.error || `Error subiendo foto offline (HTTP ${response.status})`);
  }

  await removeOfflinePhoto(uri);
  return result.url;
}

/**
 * Escanea recursivamente un payload (foto, estadoEntorno.__foto, __fotoSecundaria,
 * datosTecnicos.foto, datosTecnicos.motor.foto, circuits[].fotografia, etc.),
 * sube a Cloudflare R2 todas las URIs `offline-photo://...` y devuelve el payload actualizado.
 */
export async function resolveAndUploadOfflinePhotosInPayload(payload, apiBaseUrl, token) {
  if (!payload || typeof payload !== 'object') {
    return { payload, uploadedCount: 0, replacedMap: {} };
  }

  const replacedMap = {};
  let uploadedCount = 0;

  const walk = async (node) => {
    if (node === null || node === undefined) return node;
    if (typeof node === 'string') {
      if (isOfflinePhotoUri(node)) {
        if (replacedMap[node]) return replacedMap[node];
        try {
          const uploadedUrl = await uploadOfflineUriToR2(node, apiBaseUrl, token);
          if (uploadedUrl) {
            replacedMap[node] = uploadedUrl;
            uploadedCount += 1;
            return uploadedUrl;
          }
        } catch (err) {
          if (err?.status === 401 || err?.status === 403) throw err;
          console.warn('[offlinePhotoStore] Reintento pendiente para foto offline:', node, err?.message);
        }
      }
      return node;
    }

    if (Array.isArray(node)) {
      const nextArr = [];
      for (const item of node) {
        nextArr.push(await walk(item));
      }
      return nextArr;
    }

    if (typeof node === 'object' && !(node instanceof Date) && !(typeof Blob !== 'undefined' && node instanceof Blob)) {
      const nextObj = {};
      for (const [k, v] of Object.entries(node)) {
        nextObj[k] = await walk(v);
      }
      return nextObj;
    }

    return node;
  };

  const resolvedPayload = await walk(payload);
  return { payload: resolvedPayload, uploadedCount, replacedMap };
}
