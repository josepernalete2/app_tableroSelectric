import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import useStore from '../store/useStore';
import { Zap, ShieldCheck, Loader2, AlertCircle, WifiOff, Eye, EyeOff } from 'lucide-react';

export const LoginView = () => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [isNetworkError, setIsNetworkError] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const login = useStore((state) => state.login);
  const navigate = useNavigate();

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setIsNetworkError(false);

    const cleanUsername = typeof username === 'string' ? username.trim() : '';
    const rawPassword = typeof password === 'string' ? password : '';

    if (!cleanUsername || !rawPassword) {
      setError('Por favor, ingresa tus credenciales.');
      return;
    }

    if (rawPassword.length < 4) {
      setError('La contraseña debe tener al menos 4 caracteres.');
      return;
    }

    setIsLoading(true);
    try {
      const result = await login(cleanUsername, rawPassword);
      if (result.success) {
        navigate('/', { replace: true });
      } else {
        setError(result.error || 'Usuario o contraseña incorrectos.');
        setIsNetworkError(Boolean(result.isNetworkError));
      }
    } catch (err) {
      setError(err.message || 'Error inesperado al iniciar sesión.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
      {/* Tarjeta de Login */}
      <div className="w-full max-w-md bg-slate-950 border border-slate-800 rounded-2xl p-8 shadow-2xl flex flex-col justify-between">

        {/* Cabecera */}
        <div className="text-center space-y-2 mb-8">
          <div className="inline-flex bg-amber-500 text-slate-950 p-3 rounded-2xl shadow-lg shadow-amber-500/20 mb-2">
            <Zap className="w-8 h-8 fill-slate-950" />
          </div>
          <h2 className="text-2xl font-bold tracking-tight bg-gradient-to-r from-amber-400 to-amber-200 bg-clip-text text-transparent">
            TableroSelectric Pro
          </h2>
          <p className="text-sm text-slate-400">
            Plataforma Profesional de Inspección de Tableros
          </p>
        </div>

        {/* Formulario */}
        <form onSubmit={handleSubmit} className="space-y-6">
          {!isOnline && (
            <div className="p-3.5 rounded-xl bg-amber-950/40 border border-amber-700/70 text-amber-200 text-xs flex items-start gap-2.5 leading-relaxed">
              <WifiOff className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
              <span>
                <strong>Sin conexión a internet</strong> — Puedes iniciar sesión en Modo Offline si ya ingresaste antes en este equipo.
              </span>
            </div>
          )}

          {error && (
            <div className={`p-4 rounded-xl text-xs flex items-start gap-2.5 leading-relaxed ${isNetworkError
              ? 'bg-amber-950/40 border border-amber-800/80 text-amber-300'
              : 'bg-red-950/40 border border-red-800/80 text-red-400'
              }`}>
              {isNetworkError ? (
                <WifiOff className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
              )}
              <div className="flex-1">
                <p className="font-bold mb-0.5">{isNetworkError ? 'Aviso de Conectividad' : 'Error de Autenticación'}</p>
                <p>{error}</p>
              </div>
            </div>
          )}

          <div className="space-y-4">
            {/* Username */}
            <div>
              <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-2">
                Nombre de Usuario
              </label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="ej. admin1, inspector1"
                disabled={isLoading}
                className="w-full px-4 py-3 bg-slate-900 border border-slate-700 focus:border-amber-500 focus:ring-1 focus:ring-amber-500 rounded-xl text-sm focus:outline-none text-slate-100 placeholder-slate-500 h-12 disabled:opacity-50"
              />
            </div>

            {/* Contraseña */}
            <div>
              <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-2">
                Contraseña
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••"
                  disabled={isLoading}
                  className="w-full pl-4 pr-11 py-3 bg-slate-900 border border-slate-700 focus:border-amber-500 focus:ring-1 focus:ring-amber-500 rounded-xl text-sm focus:outline-none text-slate-100 placeholder-slate-500 h-12 disabled:opacity-50 font-sans"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  disabled={isLoading}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-amber-400 p-1.5 rounded-lg transition-colors focus:outline-none cursor-pointer"
                  title={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                  tabIndex={-1}
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="w-full h-12 bg-amber-500 hover:bg-amber-600 active:scale-98 text-slate-950 font-bold rounded-xl shadow-lg hover:shadow-amber-500/15 transition-all text-sm cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin text-slate-950" />
                <span>Verificando credenciales...</span>
              </>
            ) : (
              <span>Iniciar Sesión</span>
            )}
          </button>
        </form>

        {/* Footer */}
        <div className="mt-8 text-center flex items-center justify-center gap-1.5 text-[10px] text-slate-500">
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>Acceso seguro para inspectores de campo (Tablet PWA)</span>
        </div>
      </div>
    </div>
  );
};

export default LoginView;
