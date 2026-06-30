import React, { useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useBranding } from '../contexts/BrandingContext';
import { useTranslation } from 'react-i18next';

function Login() {
  const { login } = useAuth();
  const { branding } = useBranding();
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    const result = await login(email, password);

    if (!result.success) {
      setError(result.error || 'Login failed');
    }

    setLoading(false);
  };

  const bgStyle = branding.login_background_url
    ? { backgroundImage: `url(${branding.login_background_url})`, backgroundSize: 'cover', backgroundPosition: 'center' }
    : {};

  return (
    <div className="min-h-screen flex items-center justify-center bg-zinc-950 p-4" style={bgStyle}>
      <div className="w-full max-w-md">
        <div className="card p-8" style={branding.login_background_url ? { backgroundColor: 'rgba(24,24,27,0.92)', backdropFilter: 'blur(8px)' } : {}}>
          <div className="mb-8 flex items-center gap-4">
            {branding.logo_url ? (
              <img src={branding.logo_url} alt="Logo" className="h-12 w-auto" loading="lazy" data-testid="login-logo" />
            ) : null}
            <div>
              <h1 className="text-3xl font-bold tracking-tight mb-2" style={{ color: branding.primary_color || '#facc15' }} data-testid="login-title">
                {branding.login_title || branding.site_name || 'CMMS'}
              </h1>
              <p className="text-sm text-zinc-400 uppercase tracking-wider" data-testid="login-subtitle">
                {branding.login_subtitle || `${branding.company_name || ''} ${branding.tagline || ''}`.trim()}
              </p>
            </div>
          </div>

          {error && (
            <div className="bg-red-500/10 border border-red-500 text-red-400 px-4 py-3 mb-6 text-sm" data-testid="login-error">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} data-testid="login-form">
            <div className="space-y-4">
              <div>
                <label className="block text-xs uppercase tracking-wider text-zinc-400 mb-2">
                  {t('email')}
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="input-field w-full"
                  required
                  data-testid="email-input"
                  autoComplete="email"
                />
              </div>

              <div>
                <label className="block text-xs uppercase tracking-wider text-zinc-400 mb-2">
                  {t('password')}
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="input-field w-full"
                  required
                  data-testid="password-input"
                  autoComplete="current-password"
                />
              </div>

              <button
                type="submit"
                className="btn-primary w-full mt-6"
                disabled={loading}
                data-testid="login-submit-btn"
                style={{ backgroundColor: branding.primary_color || '#facc15' }}
              >
                {loading ? t('loading') : t('login')}
              </button>
            </div>
          </form>

          {branding.login_show_default_credentials && (
            <div className="mt-6 pt-6 border-t border-zinc-800">
              <p className="text-xs text-zinc-500 text-center" data-testid="login-default-credentials">
                Default credentials: admin@glensol.com / Admin@123
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default Login;
