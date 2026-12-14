/**
 * Catálogo de Presets y Opciones Predefinidas Estándar en Instalaciones Eléctricas
 * Cumple con normas COVENIN 159:1997, COVENIN 200 (Código Eléctrico Nacional) y NFPA 70 / NEC.
 * Permite autocompletado rápido sin restringir el ingreso de valores personalizados.
 */

import {
  UNIVERSAL_PRESET_MARCAS,
  UNIVERSAL_PRESET_KVA,
  UNIVERSAL_PRESET_KW,
  UNIVERSAL_PRESET_AMPERAJES,
  UNIVERSAL_PRESET_CONDUCTORES,
  UNIVERSAL_BREAKER_TIPOS,
  UNIVERSAL_UBICACIONES,
  UNIVERSAL_CONEXIONES_TRAFO,
  UNIVERSAL_TENSIONES_TODAS
} from './universalLists';

export const PRESET_MARCAS = UNIVERSAL_PRESET_MARCAS;

export const PRESET_VOLTAJES = UNIVERSAL_TENSIONES_TODAS;

export const PRESET_KVA = UNIVERSAL_PRESET_KVA;

export const PRESET_KW = UNIVERSAL_PRESET_KW;

export const PRESET_AMPERAJES = UNIVERSAL_PRESET_AMPERAJES;

export const PRESET_CONDUCTORES = UNIVERSAL_PRESET_CONDUCTORES;

export const PRESET_BREAKER_TIPOS = UNIVERSAL_BREAKER_TIPOS;

export const PRESET_UBICACIONES = UNIVERSAL_UBICACIONES;

export const PRESET_CONEXIONES_TRAFO = UNIVERSAL_CONEXIONES_TRAFO;

export const PRESET_TIPOS_ELEMENTO = [
  { value: 'TABLERO', label: '⚡ Tablero Eléctrico / Panel de Distribución' },
  { value: 'TRANSFORMADOR', label: '🔄 Transformador de Potencia / Distribución' },
  { value: 'GENERADOR', label: '🔋 Generador / Grupo Electrógeno' },
  { value: 'TRANSFER', label: '🔀 Transferencia Automática / Manual (ATS/MTS)' },
  { value: 'CCM', label: '🎛️ Centro de Control de Motores (CCM)' },
  { value: 'PUNTO_SUMINISTRO', label: '🌐 Punto de Suministro / Acometida Eléctrica' },
  { value: 'PUNTO_MEDICION', label: '📊 Punto de Medición / Medidor de Frontera' },
  { value: 'BANCO_CONDENSADOR', label: '⚡ Banco de Condensadores' },
  { value: 'VARIADOR_FRECUENCIA', label: '🎛️ Variador de Frecuencia (VFD / VSD)' }
];
