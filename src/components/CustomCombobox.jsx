import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Plus, Check, X, Search } from 'lucide-react';
import { getSavedCustomOptions, saveCustomOption, removeCustomOption } from '../utils/customPresets';
import { sortOptionsByMode, inferAutoSortMode, normalizeSearchText } from '../utils/universalLists';

const CUSTOM_GROUP_NAME = 'Guardadas recientemente';

/**
 * Normaliza una opción (string o { value, label, group, subtitle, searchAliases })
 * a una estructura uniforme.
 */
function normalizeOption(opt, overrides = {}) {
  if (opt && typeof opt === 'object') {
    const val = opt.value !== undefined && opt.value !== null ? String(opt.value) : '';
    const lbl = opt.label !== undefined && opt.label !== null ? String(opt.label) : val;
    return {
      value: val,
      label: lbl,
      group: opt.group ? String(opt.group) : (overrides.group || ''),
      subtitle: opt.subtitle ? String(opt.subtitle) : '',
      searchAliases: Array.isArray(opt.searchAliases) ? opt.searchAliases.map(String) : [],
      isCustomSaved: Boolean(opt.isCustomSaved || overrides.isCustomSaved)
    };
  }
  const str = opt !== undefined && opt !== null ? String(opt) : '';
  return {
    value: str,
    label: str,
    group: overrides.group || '',
    subtitle: '',
    searchAliases: [],
    isCustomSaved: Boolean(overrides.isCustomSaved)
  };
}

/**
 * Combobox universal del sistema Selectric:
 * - Soporta strings simples y objetos agrupados { value, label, group, subtitle, searchAliases }
 * - Ordenamiento progresivo/alfabético automático o explícito (sortMode)
 * - Encabezados de sección sticky con conteo
 * - Sección dedicada "Guardadas recientemente" con eliminación individual (×)
 * - Búsqueda inteligente tolerante a tildes, comas y puntos decimales
 * - Navegación completa por teclado (ArrowDown, ArrowUp, Enter, Escape)
 * - Renderizado en Portal (document.body) con z-[9999] y soporte completo html.light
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
  sortMode = 'auto',
  id
}) {
  const baseDefaults = useMemo(
    () => (Array.isArray(optionsProp) && optionsProp.length > 0 ? optionsProp : defaultOptions),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [JSON.stringify(optionsProp), JSON.stringify(defaultOptions)]
  );

  const [isOpen, setIsOpen] = useState(false);
  const [hasTypedSinceOpen, setHasTypedSinceOpen] = useState(false);
  const [menuSearch, setMenuSearch] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [coords, setCoords] = useState({ top: 0, left: 0, width: 240, openUpward: false });

  const containerRef = useRef(null);
  const menuRef = useRef(null);
  const inputRef = useRef(null);
  const itemRefs = useRef([]);

  const loadMergedOptions = useCallback(() => {
    const normalizedDefaults = baseDefaults.map((o) => normalizeOption(o));
    const effectiveMode =
      sortMode === 'auto'
        ? (normalizedDefaults.some((o) => o.group) ? 'none' : inferAutoSortMode(normalizedDefaults))
        : sortMode;

    const sortedDefaults = sortOptionsByMode(normalizedDefaults, effectiveMode);

    if (!allowCustom) {
      return sortedDefaults;
    }

    const savedOnly = getSavedCustomOptions(category, baseDefaults).map((s) =>
      normalizeOption(s, { group: CUSTOM_GROUP_NAME, isCustomSaved: true })
    );

    return [...sortedDefaults, ...savedOnly];
  }, [allowCustom, baseDefaults, category, sortMode]);

  const [options, setOptions] = useState(loadMergedOptions);

  useEffect(() => {
    setOptions(loadMergedOptions());
  }, [loadMergedOptions]);

  useEffect(() => {
    if (!allowCustom) return;
    const handleUpdate = (e) => {
      if (!e.detail || e.detail.category === category) {
        setOptions(loadMergedOptions());
      }
    };
    window.addEventListener('custom_options_updated', handleUpdate);
    return () => window.removeEventListener('custom_options_updated', handleUpdate);
  }, [allowCustom, category, loadMergedOptions]);

  const updateCoords = useCallback(() => {
    if (!containerRef.current || typeof window === 'undefined') return;
    const rect = containerRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    const openUpward = spaceBelow < 260 && spaceAbove > spaceBelow;
    const desiredWidth = Math.max(rect.width, 210);

    setCoords({
      left: Math.max(8, Math.min(rect.left, window.innerWidth - desiredWidth - 8)),
      width: desiredWidth,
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
        setHighlightedIndex(-1);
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
    setHighlightedIndex(-1);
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
    setHighlightedIndex(-1);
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
    if (trimmed) {
      saveCustomOption(category, trimmed, baseDefaults);
    }
    onCommit?.(strValue);
  };

  const handleSelectOption = (opt) => {
    const val = opt.value;
    onChange?.(val);
    if (allowCustom && val.trim()) {
      saveCustomOption(category, val.trim(), baseDefaults);
    }
    onCommit?.(val);
    setIsOpen(false);
    setHasTypedSinceOpen(false);
    setMenuSearch('');
    setHighlightedIndex(-1);
  };

  const handleRemoveCustom = (e, optVal) => {
    e.preventDefault();
    e.stopPropagation();
    removeCustomOption(category, optVal);
  };

  const handleClear = (e) => {
    e.stopPropagation();
    setHasTypedSinceOpen(false);
    setHighlightedIndex(-1);
    onChange?.('');
    if (allowCustom) {
      inputRef.current?.focus();
    }
  };

  const rawQuery = allowCustom
    ? (hasTypedSinceOpen ? strValue : '')
    : menuSearch;
  const normQuery = normalizeSearchText(rawQuery);

  const filteredOptions = useMemo(() => {
    if (!normQuery) return options;
    const matched = options.filter((opt) => {
      if (normalizeSearchText(opt.label).includes(normQuery)) return true;
      if (normalizeSearchText(opt.value).includes(normQuery)) return true;
      if (opt.subtitle && normalizeSearchText(opt.subtitle).includes(normQuery)) return true;
      if (opt.searchAliases?.some((al) => normalizeSearchText(al).includes(normQuery))) return true;
      return false;
    });

    // Si hay búsqueda activa, priorizar personalizadas coincidentes arriba para acceso inmediato
    const customHits = matched.filter((o) => o.isCustomSaved);
    const stdHits = matched.filter((o) => !o.isCustomSaved);
    return [...customHits, ...stdHits];
  }, [options, normQuery]);

  // Agrupación para encabezados sticky
  const groupedSections = useMemo(() => {
    const hasAnyGroup = filteredOptions.some((o) => o.group);
    if (!hasAnyGroup) {
      return [{ groupName: '', items: filteredOptions }];
    }
    const order = [];
    const map = new Map();
    filteredOptions.forEach((opt) => {
      const g = opt.group || 'Opciones';
      if (!map.has(g)) {
        map.set(g, []);
        order.push(g);
      }
      map.get(g).push(opt);
    });
    return order.map((groupName) => ({ groupName, items: map.get(groupName) }));
  }, [filteredOptions]);

  // Lista plana en el mismo orden de renderizado para navegación con teclado
  const flatRenderList = useMemo(
    () => groupedSections.flatMap((sec) => sec.items),
    [groupedSections]
  );

  useEffect(() => {
    if (!isOpen || highlightedIndex < 0) return;
    const el = itemRefs.current[highlightedIndex];
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ block: 'nearest' });
    }
  }, [highlightedIndex, isOpen]);

  const handleKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!isOpen) {
        openMenu();
        setHighlightedIndex(0);
        return;
      }
      setHighlightedIndex((prev) =>
        flatRenderList.length === 0 ? -1 : (prev + 1) % flatRenderList.length
      );
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!isOpen) {
        openMenu();
        setHighlightedIndex(Math.max(0, flatRenderList.length - 1));
        return;
      }
      setHighlightedIndex((prev) =>
        flatRenderList.length === 0
          ? -1
          : prev <= 0
            ? flatRenderList.length - 1
            : prev - 1
      );
      return;
    }

    if (e.key === 'Enter') {
      if (isOpen && highlightedIndex >= 0 && flatRenderList[highlightedIndex]) {
        e.preventDefault();
        handleSelectOption(flatRenderList[highlightedIndex]);
        return;
      }
      if (allowCustom) {
        e.preventDefault();
        const trimmed = strValue.trim();
        if (trimmed) {
          saveCustomOption(category, trimmed, baseDefaults);
        }
        onCommit?.(strValue);
        setIsOpen(false);
        setHasTypedSinceOpen(false);
        setHighlightedIndex(-1);
        inputRef.current?.blur();
      } else {
        e.preventDefault();
        if (isOpen) setIsOpen(false);
        else openMenu();
      }
      return;
    }

    if (e.key === 'Escape') {
      setIsOpen(false);
      setHasTypedSinceOpen(false);
      setMenuSearch('');
      setHighlightedIndex(-1);
    }
  };

  const trimmedLower = strValue.trim().toLowerCase();
  const exactMatchExists = options.some(
    (o) =>
      o.value.toLowerCase().trim() === trimmedLower ||
      o.label.toLowerCase().trim() === trimmedLower
  );

  let runningFlatIndex = -1;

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
            className="bg-slate-900 border border-slate-700/90 rounded-xl shadow-2xl backdrop-blur-md max-h-72 flex flex-col overflow-hidden ring-1 ring-amber-500/25"
          >
            {showMenuSearch && (
              <div className="p-2 border-b border-slate-800/90 bg-slate-950/60 shrink-0">
                <div className="relative flex items-center">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
                  <input
                    type="text"
                    value={menuSearch}
                    onChange={(e) => {
                      setMenuSearch(e.target.value);
                      setHighlightedIndex(-1);
                    }}
                    onKeyDown={handleKeyDown}
                    placeholder="Buscar opción..."
                    autoFocus
                    className="w-full bg-slate-950 border border-slate-700/80 focus:border-amber-500 rounded-lg pl-8 pr-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-500 outline-none"
                  />
                </div>
              </div>
            )}

            <div className="overflow-y-auto flex-1">
              {groupedSections.map((section) => (
                <div key={section.groupName || '__root__'}>
                  {section.groupName && (
                    <div className="sticky top-0 z-10 bg-slate-950/90 backdrop-blur-sm text-[10px] font-bold uppercase tracking-wider text-amber-400/90 border-y border-slate-800/80 px-3 py-1.5 flex items-center justify-between">
                      <span className="truncate">{section.groupName}</span>
                      <span className="font-mono text-[9.5px] text-slate-400 ml-2 shrink-0">
                        {section.items.length}
                      </span>
                    </div>
                  )}

                  <div className="p-1.5 space-y-0.5">
                    {section.items.map((opt) => {
                      runningFlatIndex += 1;
                      const currentIdx = runningFlatIndex;
                      const isSelected =
                        strValue === opt.value ||
                        (allowCustom && trimmedLower !== '' && trimmedLower === opt.value.toLowerCase().trim());
                      const isHighlighted = highlightedIndex === currentIdx;

                      return (
                        <div
                          key={`${opt.group}__${opt.value}__${opt.label}`}
                          ref={(el) => {
                            itemRefs.current[currentIdx] = el;
                          }}
                          onMouseEnter={() => setHighlightedIndex(currentIdx)}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => handleSelectOption(opt)}
                          role="option"
                          aria-selected={isSelected}
                          className={`w-full text-left px-3 py-1.5 min-h-[38px] rounded-lg text-xs font-mono flex items-center justify-between transition-colors cursor-pointer ${
                            isSelected
                              ? 'bg-amber-500/20 text-amber-300 font-bold border border-amber-500/40'
                              : isHighlighted
                                ? 'bg-slate-800 text-slate-100 border border-slate-700/80'
                                : 'text-slate-200 hover:bg-slate-800/80 hover:text-slate-100 border border-transparent'
                          }`}
                        >
                          <div className="min-w-0 flex-1 pr-2">
                            <div className="truncate leading-tight">{opt.label}</div>
                            {opt.subtitle && (
                              <div className="text-[10px] text-slate-400 font-sans truncate leading-tight mt-0.5">
                                {opt.subtitle}
                              </div>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {opt.isCustomSaved && (
                              <>
                                <span className="text-[9px] px-1.5 py-0.5 bg-sky-950 text-sky-400 border border-sky-800 rounded font-sans">
                                  Personalizada
                                </span>
                                <button
                                  type="button"
                                  tabIndex={-1}
                                  onMouseDown={(e) => e.preventDefault()}
                                  onClick={(e) => handleRemoveCustom(e, opt.value)}
                                  className="p-0.5 rounded text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition-colors cursor-pointer"
                                  title="Eliminar opción guardada"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </>
                            )}
                            {isSelected && <Check className="w-3.5 h-3.5 text-amber-400" />}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}

              {allowCustom && strValue.trim() && !exactMatchExists && (
                <div className="p-1.5 pt-0">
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
                </div>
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
                setHighlightedIndex(-1);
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
                setHighlightedIndex(-1);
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
