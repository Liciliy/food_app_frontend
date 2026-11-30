/**
 * Authentication Page
 * Combined login and registration page with tab switching
 */

import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { LoginForm } from '../components/auth/LoginForm';
import { RegisterForm } from '../components/auth/RegisterForm';
import { ForgotPasswordForm } from '../components/auth/ForgotPasswordForm';
import { LanguageSwitcher } from '../components/common/LanguageSwitcher';

type AuthMode = 'login' | 'register' | 'forgot';

/** Other pages can open the page on the reset request form (`state.mode`). */
function initialMode(state: unknown): AuthMode {
  const isForgot = typeof state === 'object' && state !== null
    && (state as { mode?: unknown }).mode === 'forgot';
  return isForgot ? 'forgot' : 'login';
}

/**
 * Authentication page component
 * Provides both login and registration functionality with tab switching
 */
export function AuthPage() {
  const { t } = useTranslation('auth');
  const location = useLocation();
  const [mode, setMode] = useState<AuthMode>(() => initialMode(location.state));

  return (
    <div className="min-h-screen bg-gradient-to-br from-primary-50 to-secondary-50 flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-md">
        {/* Language Switcher: in the flow on phones so it never covers the tabs */}
        <div className="mb-4 flex justify-end sm:fixed sm:top-4 sm:right-4 sm:z-50 sm:mb-0">
          <LanguageSwitcher />
        </div>

        {/* Tab Navigation */}
        <div className="mb-6">
          <div className="flex bg-white rounded-lg p-1 shadow-sm border border-gray-200">
            <button
              onClick={() => setMode('login')}
              className={`min-h-[2.75rem] flex-1 py-2.5 px-4 text-sm font-medium rounded-md transition-colors duration-200 ${
                mode !== 'register'
                  ? 'bg-primary-600 text-white shadow-sm'
                  : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              {t('login.signIn')}
            </button>
            <button
              onClick={() => setMode('register')}
              className={`min-h-[2.75rem] flex-1 py-2.5 px-4 text-sm font-medium rounded-md transition-colors duration-200 ${
                mode === 'register'
                  ? 'bg-primary-600 text-white shadow-sm'
                  : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              {t('register.signUp')}
            </button>
          </div>
        </div>

        {/* Form Content */}
        {mode === 'login' && (
          <LoginForm
            onSwitchToRegister={() => setMode('register')}
            onForgotPassword={() => setMode('forgot')}
          />
        )}
        {mode === 'register' && <RegisterForm onSwitchToLogin={() => setMode('login')} />}
        {mode === 'forgot' && <ForgotPasswordForm onBack={() => setMode('login')} />}

        {/* App Info */}
        <div className="mt-8 text-center">
          <h2 className="text-lg font-semibold text-gray-900 mb-2">
            🍽️ {t('appInfo.title')}
          </h2>
          <p className="text-sm text-gray-600 max-w-sm mx-auto">
            {t('appInfo.description')}
          </p>
        </div>

        {/* Features */}
        <div className="mt-6 bg-white rounded-lg p-4 shadow-sm border border-gray-200">
          <h3 className="text-sm font-medium text-gray-900 mb-3">{t('appInfo.features')}</h3>
          <ul className="space-y-2 text-xs text-gray-600">
            <li className="flex items-center">
              <span className="text-green-500 mr-2">✓</span>
              {t('appInfo.feature1')}
            </li>
            <li className="flex items-center">
              <span className="text-green-500 mr-2">✓</span>
              {t('appInfo.feature2')}
            </li>
            <li className="flex items-center">
              <span className="text-green-500 mr-2">✓</span>
              {t('appInfo.feature3')}
            </li>
            <li className="flex items-center">
              <span className="text-green-500 mr-2">✓</span>
              {t('appInfo.feature4')}
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}
