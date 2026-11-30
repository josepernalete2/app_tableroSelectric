import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Plus, Check, X, Search } from 'lucide-react';
import { getCustomOptions, saveCustomOption } from '../utils/customPresets';

/**
 * Normaliza una opción (string o { value, label }) a { value, label }.
 */
function normalizeOption(opt) {
  if (opt && typeof opt === 'object') {
    const val = opt.value !== undefined && opt.value !== null ? String(opt.value) : '';
    const lbl = opt.label !== undefined && opt.label !== null ? String(opt.label) : val;
    return { value: val, label: lbl };
  }
  const str = opt !== undefined && opt !== null ? String(opt) : '';
  return { value: str, label: str };
}

/**
 * Combobox híbrido estándar del sistema Selectric:
 * - Modo híbrido (allowCustom=true): escritura libre total + sugerencias con unidades
 * - Modo estricto (allowCustom=false): reemplazo visual de <select> con estética oscura Selectric
 * - Renderizado en Portal (document.body) con z-[9999] para evitar recortes en modales/tablas
 * - Borrado limpio sin rebote: emite onChange('') inmediatamente y nunca restaura al salir
 */
export default function CustomCombobox({
  value = '',
  onChange,
  category = 'general',
  defaultOptions = [],
  options: optionsProp = null,
  placeholder = 'Escribir o seleccionar...',
  className = '',
  inputClassName = '',
  disabled = false,
  inputMode = undefined,
  onCommit = null,
  allowCustom = true,
  searchable = undefined,
  allowClear = undefined,
  id
}) {
  const baseDefaults = useMemo(
    () => (Array.isArray(optionsProp) && optionsProp.length > 0 ? optionsProp : defaultOptions),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [JSON.stringify(optionsProp), JSON.stringify(defaultOptions)]
  );

  const hasObjectOptions = useMemo(
    () => baseDefaults.some((o) => o && typeof o === 'object'),
    [baseDefaults]
  );

  const [isOpen, setIsOpen] = useState(false);
  const [hasTypedSinceOpen, setHasTypedSinceOpen] = useState(false);
  const [menuSearch, setMenuSearch] = useState('');
  const [coords, setCoords] = useState({ top: 0, left: 0, width: 220, openUpward: false });

  const containerRef = useRef(null);
  const menuRef = useRef(null);
  const inputRef = useRef(null);

  const loadMergedOptions = useCallback(() => {
    if (!allowCustom || hasObjectOptions) {
      return baseDefaults.map(normalizeOption);
    }
    const stringDefaults = baseDefaults.map((o) => String(o));
    return getCustomOptions(category, stringDefaults).map(normalizeOption);
  }, [allowCustom, hasObjectOptions, baseDefaults, category]);

  const [options, setOptions] = useState(loadMergedOptions);

  useEffect(() => {
    setOptions(loadMergedOptions());
  }, [loadMergedOptions]);

  useEffect(() => {
    if (!allowCustom || hasObjectOptions) return;
    const handleUpdate = (e) => {
      if (!e.detail || e.detail.category === category) {
        setOptions(loadMergedOptions());
      }
    };
    window.addEventListener('custom_options_updated', handleUpdate);
    return () => window.removeEventListener('custom_options_updated', handleUpdate);
  }, [allowCustom, hasObjectOptions, category, loadMergedOptions]);

  const updateCoords = useCallback(() => {
    if (!containerRef.current || typeof window === 'undefined') return;
    const rect = containerRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    const openUpward = spaceBelow < 240 && spaceAbove > spaceBelow;

    setCoords({
      left: Math.max(8, Math.min(rect.left, window.innerWidth - Math.max(rect.width, 180) - 8)),
      width: Math.max(rect.width, 160),
      top: openUpward ? rect.top - 6 : rect.bottom + 6,
      openUpward
    });
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    updateCoords();

    const handleReposition = () => updateCoords();
    window.addEventListener('scroll', handleReposition, true);
    window.addEventListener('resize', handleReposition);
    return () => {
      window.removeEventListener('scroll', handleReposition, true);
      window.removeEventListener('resize', handleReposition);
    };
  }, [isOpen, updateCoords]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      const inContainer = containerRef.current && containerRef.current.contains(e.target);
      const inMenu = menuRef.current && menuRef.current.contains(e.target);
      if (!inContainer && !inMenu) {
        setIsOpen(false);
        setHasTypedSinceOpen(false);
        setMenuSearch('');
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, []);

  const openMenu = () => {
    if (disabled) return;
    updateCoords();
    setHasTypedSinceOpen(false);
    setIsOpen(true);
  };

  const strValue = value === null || value === undefined ? '' : String(value);

  const selectedOption = useMemo(
    () => options.find((o) => o.value === strValue) || null,
    [options, strValue]
  );

  const displayValue = allowCustom
    ? strValue
    : (selectedOption ? selectedOption.label : strValue);

  const showClear = allowClear !== undefined ? allowClear : allowCustom;
  const showMenuSearch = searchable !== undefined ? searchable : (!allowCustom && options.length > 6);

  const handleInputChange = (e) => {
    if (!allowCustom) return;
    const nextVal = e.target.value;
    setHasTypedSinceOpen(true);
    onChange?.(nextVal);
    if (!isOpen) {
      updateCoords();
      setIsOpen(true);
    }
  };

  const handleBlur = () => {
    if (!allowCustom) return;
    setHasTypedSinceOpen(false);
    const trimmed = strValue.trim();
    if (trimmed && !hasObjectOptions) {
      saveCustomOption(category, trimmed, baseDefaults.map(String));
    }
    onCommit?.(strValue);
  };

  const handleSelectOption = (opt) => {
    const val = opt.value;
    onChange?.(val);
    if (allowCustom && val.trim() && !hasObjectOptions) {
      saveCustomOption(category, val.trim(), baseDefaults.map(String));
    }
    onCommit?.(val);
    setIsOpen(false);
    setHasTypedSinceOpen(false);
    setMenuSearch('');
  };

  const handleClear = (e) => {
    e.stopPropagation();
    setHasTypedSinceOpen(false);
    onChange?.('');
    if (allowCustom) {
      inputRef.current?.focus();
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') {
      if (allowCustom) {
        e.preventDefault();
        const trimmed = strValue.trim();
        if (trimmed && !hasObjectOptions) {
          saveCustomOption(category, trimmed, baseDefaults.map(String));
        }
        onCommit?.(strValue);
        setIsOpen(false);
        setHasTypedSinceOpen(false);
        inputRef.current?.blur();
      } else {
        e.preventDefault();
        if (isOpen) setIsOpen(false);
        else openMenu();
      }
    } else if (e.key === 'Escape') {
      setIsOpen(false);
      setHasTypedSinceOpen(false);
      setMenuSearch('');
    }
  };

  const searchQuery = allowCustom
    ? (hasTypedSinceOpen ? strValue.trim().toLowerCase() : '')
    : menuSearch.trim().toLowerCase();
  const filteredOptions = searchQuery
    ? options.filter(
        (opt) =>
          opt.label.toLowerCase().includes(searchQuery) ||
          opt.value.toLowerCase().includes(searchQuery)
      )
    : options;

  const trimmedLower = strValue.trim().toLowerCase();
  const exactMatchExists = options.some(
    (o) => o.value.toLowerCase().trim() === trimmedLower || o.label.toLowerCase().trim() === trimmedLower
  );

  const presetValues = useMemo(
    () => new Set(baseDefaults.map((o) => normalizeOption(o).value)),
    [baseDefaults]
  );

  const menuPortal =
    isOpen && !disabled && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={menuRef}
            style={{
              position: 'fixed',
              left: `${coords.left}px`,
              width: `${coords.width}px`,
              top: `${coords.top}px`,
              transform: coords.openUpward ? 'translateY(-100%)' : 'none',
              zIndex: 9999
            }}
            className="bg-slate-900/95 border border-slate-700/90 rounded-xl shadow-2xl backdrop-blur-md max-h-64 flex flex-col overflow-hidden ring-1 ring-amber-500/25"
          >
            {showMenuSearch && (
              <div className="p-2 border-b border-slate-800/90 bg-slate-950/60 shrink-0">
                <div className="relative flex items-center">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
                  <input
                    type="text"
                    value={menuSearch}
                    onChange={(e) => setMenuSearch(e.target.value)}
                    placeholder="Buscar opción..."
                    autoFocus
                    className="w-full bg-slate-900 border border-slate-700/80 focus:border-amber-500 rounded-lg pl-8 pr-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-500 outline-none"
                  />
                </div>
              </div>
            )}

            <div className="p-1.5 space-y-1 overflow-y-auto">
              {filteredOptions.map((opt) => {
                const isSelected = strValue === opt.value || (allowCustom && trimmedLower !== '' && trimmedLower === opt.value.toLowerCase().trim());
                const isPreset = !allowCustom || hasObjectOptions || presetValues.has(opt.value);

                return (
                  <button
                    key={`${opt.value}__${opt.label}`}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handleSelectOption(opt)}
                    className={`w-full text-left px-3 py-2 min-h-[38px] rounded-lg text-xs font-mono flex items-center justify-between transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-amber-500/20 text-amber-300 font-bold border border-amber-500/40'
                        : 'text-slate-200 hover:bg-slate-800/90 hover:text-white'
                    }`}
                  >
                    <span className="truncate">{opt.label}</span>
                    <div className="flex items-center gap-1.5 shrink-0 ml-2">
                      {!isPreset && (
                        <span className="text-[9px] px-1.5 py-0.5 bg-sky-950 text-sky-400 border border-sky-800 rounded font-sans">
                          Frecuente
                        </span>
                      )}
                      {isSelected && <Check className="w-3.5 h-3.5 text-amber-400" />}
                    </div>
                  </button>
                );
              })}

              {allowCustom && strValue.trim() && !exactMatchExists && (
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleSelectOption({ value: strValue.trim(), label: strValue.trim() })}
                  className="w-full text-left px-3 py-2 min-h-[38px] rounded-lg text-xs font-mono bg-amber-500/15 text-amber-200 border border-amber-500/40 hover:bg-amber-500/25 flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span className="truncate">
                    Usar valor personalizado: <strong className="text-amber-300">"{strValue.trim()}"</strong>
                  </span>
                </button>
              )}

              {filteredOptions.length === 0 && (!allowCustom || !strValue.trim()) && (
                <div className="p-3 text-center text-xs text-slate-400 font-sans">
                  {allowCustom ? 'Escribe cualquier valor personalizado...' : 'Sin coincidencias'}
                </div>
              )}
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <div ref={containerRef} className={`relative w-full ${className}`}>
      <div className="relative flex items-center">
        <input
          ref={inputRef}
          type="text"
          id={id}
          title={displayValue}
          readOnly={!allowCustom}
          inputMode={allowCustom ? inputMode : undefined}
          disabled={disabled}
          value={displayValue}
          onChange={handleInputChange}
          onBlur={handleBlur}
          onKeyDown={handleKeyDown}
          onFocus={() => {
            if (allowCustom) openMenu();
          }}
          onClick={() => {
            if (!allowCustom) {
              if (isOpen) {
                setIsOpen(false);
                setHasTypedSinceOpen(false);
                setMenuSearch('');
              } else {
                openMenu();
              }
            } else if (!isOpen) {
              openMenu();
            }
          }}
          placeholder={placeholder}
          autoComplete="off"
          className={`w-full min-h-[40px] bg-slate-950 border border-slate-700/80 hover:border-slate-600 focus:border-amber-500 focus:ring-1 focus:ring-amber-500 rounded-xl pl-3 ${
            showClear && strValue && !disabled ? 'pr-12' : 'pr-7'
          } py-2 text-xs font-mono text-slate-100 placeholder-slate-500 outline-none transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-inner ${
            !allowCustom ? 'cursor-pointer select-none' : ''
          } ${inputClassName}`}
        />

        <div className="absolute right-1 flex items-center gap-0.5">
          {showClear && strValue && !disabled && (
            <button
              type="button"
              tabIndex={-1}
              onMouseDown={(e) => e.preventDefault()}
              onClick={handleClear}
              className="p-1 text-slate-400 hover:text-rose-400 transition-colors cursor-pointer rounded-lg hover:bg-slate-800/80"
              title="Limpiar campo"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            tabIndex={-1}
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              if (isOpen) {
                setIsOpen(false);
                setHasTypedSinceOpen(false);
                setMenuSearch('');
              } else {
                openMenu();
                if (allowCustom) inputRef.current?.focus();
              }
            }}
            className="p-1 text-slate-400 hover:text-amber-400 transition-colors cursor-pointer rounded-lg hover:bg-slate-800/80 disabled:opacity-40"
            title="Mostrar opciones sugeridas"
          >
            <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${isOpen ? 'rotate-180 text-amber-400' : ''}`} />
          </button>
        </div>
      </div>

      {menuPortal}
    </div>
  );
}
