import React, { useMemo } from 'react';
import CustomCombobox from './CustomCombobox';
import {
  UNIVERSAL_TENSIONES_BT,
  UNIVERSAL_TENSIONES_MT,
  UNIVERSAL_TENSIONES_TODAS
} from '../utils/universalLists';

/**
 * ============================================================================
 * COMPONENTE: TensionNominalInput
 * Normativa: Norma Venezolana COVENIN 159:1997 / Código Eléctrico Nacional CEN 200
 * Unificado visualmente bajo CustomCombobox con encabezados de grupo:
 * - Baja Tensión (Hasta 1.000 V)
 * - Media Tensión (> 1.000 V – 34,5 kV)
 * ============================================================================
 */
export default function TensionNominalInput({
  value = '',
  onChange,
  tipo = 'TODAS', // 'BT' | 'MT' | 'TODAS'
  placeholder = 'Ej. 13,8 kV (13.800 V) o 208Y/120 V...',
  className = '',
  disabled = false,
  id = 'tension-nominal-input'
}) {
  const defaultOptions = useMemo(() => {
    if (tipo === 'MT') return UNIVERSAL_TENSIONES_MT;
    if (tipo === 'BT') return UNIVERSAL_TENSIONES_BT;
    return UNIVERSAL_TENSIONES_TODAS;
  }, [tipo]);

  const categoryKey = `tensiones_${String(tipo || 'TODAS').toLowerCase()}`;

  return (
    <div className={`relative w-full ${className}`}>
      <div className="no-print">
        <CustomCombobox
          id={id}
          value={value}
          onChange={(val) => onChange?.(val)}
          category={categoryKey}
          defaultOptions={defaultOptions}
          sortMode="none"
          allowCustom={true}
          placeholder={placeholder}
          disabled={disabled}
        />
      </div>
      <div className="hidden print:block text-[10px] font-mono font-black text-slate-950 leading-tight py-0.5 break-words">
        {value || '—'}
      </div>
    </div>
  );
}
