import { useNavigate } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { useUser } from '../contexts/UserContext';
import api from '../services/api';
import { useTranslation } from '../contexts/TranslationContext';
import TradeClimbLogo from '../components/Logo';
import packageJson from '../../package.json';

const Login = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { login, currentUser } = useUser();

  const [userId, setUserId] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (currentUser) navigate('/', { replace: true });
  }, [currentUser, navigate]);

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.post('/auth/login', {
        userId: userId.trim().toLowerCase(),
        password,
      });
      login(res.data.user, res.data.token);
      navigate('/');
    } catch (err) {
      setError(err.response?.data?.message || t('login.error'));
    } finally {
      setLoading(false);
    }
  };

  const canSubmit = !loading && userId.trim() && password;

  return (
    <div
      className="min-h-screen flex items-center justify-center p-6"
      style={{ background: 'var(--tc-bg)' }}
    >
      <div className="w-full max-w-sm">
        <div
          className="flex items-center gap-2.5 mb-8"
          style={{ color: 'var(--user-color-600, #b58717)' }}
        >
          <TradeClimbLogo size={28} />
          <span className="font-semibold" style={{ color: 'var(--tc-text-1)' }}>
            {t('sidebar.appName')}
          </span>
        </div>

        <h1 className="text-2xl font-semibold mb-6">{t('login.title')}</h1>

        <form onSubmit={handleLogin} className="space-y-4">
          <div>
            <label
              htmlFor="userId"
              className="block text-sm mb-1.5"
              style={{ color: 'var(--tc-text-2)' }}
            >
              {t('login.username')}
            </label>
            {/* text-base (16px) evita el auto-zoom de iOS Safari al enfocar el input */}
            <input
              id="userId"
              type="text"
              value={userId}
              onChange={(e) => setUserId(e.target.value)}
              autoComplete="username"
              autoFocus
              required
              className="input-field !text-base"
            />
          </div>

          <div>
            <label
              htmlFor="password"
              className="block text-sm mb-1.5"
              style={{ color: 'var(--tc-text-2)' }}
            >
              {t('login.password')}
            </label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
              className="input-field !text-base"
            />
          </div>

          {error && (
            <p role="alert" className="text-sm text-red-600 dark:text-red-400">
              {error}
            </p>
          )}

          <button type="submit" disabled={!canSubmit} className="btn-primary w-full !py-2.5">
            {loading ? t('common.loading') : t('login.login')}
          </button>
        </form>

        <p className="mt-8 text-xs" style={{ color: 'var(--tc-text-3)' }}>
          v{packageJson.version}
        </p>
      </div>
    </div>
  );
};

export default Login;
