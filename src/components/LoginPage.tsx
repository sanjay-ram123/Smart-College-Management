import React, { useState } from 'react';
import { Eye, EyeOff, Lock, User, ChevronDown, ChevronUp, ArrowRight } from 'lucide-react';
import { apiFetch, setAuthToken } from '../lib/api.ts';
import { ROLE_META, type AuthUser, type UserRole } from '../types.ts';
import { FeedbackBanner, ModalDialog } from './ui/Primitives.tsx';

const CAMPUS_HERO = '/src/assets/images/campus_login_hero_1798021891180.jpg';
const CREST_LOGO = '/src/assets/images/college_crest_logo_1798021891052.jpg';

const ROLES: UserRole[] = ['hod', 'faculty', 'student', 'ao', 'placement'];

const DEMO_ACCOUNTS: Array<{
  label: string;
  role: UserRole;
  identifier: string;
  password: string;
  note: string;
}> = [
  { label: 'Dr. Priya Menon', role: 'hod', identifier: 'hod.cse@iasa.edu.in', password: 'Hod@2026', note: 'HOD · CSE' },
  { label: 'Prof. David Chen', role: 'faculty', identifier: 'david.chen@iasa.edu.in', password: 'Faculty@2026', note: 'Faculty · CS501/CS502' },
  { label: 'Aarav Nair (Student A)', role: 'student', identifier: 'cs2401', password: 'Student@2026', note: 'Roll CS2401 · Paid' },
  { label: 'Maya Deshmukh (Student B)', role: 'student', identifier: 'cs2402', password: 'Student@2026', note: 'Roll CS2402 · Partial Due' },
  { label: 'Suresh Narayanan', role: 'ao', identifier: 'ao.office@iasa.edu.in', password: 'Admin@2026', note: 'Administrative Office' },
  { label: 'Meera Subramanian', role: 'placement', identifier: 'placement@iasa.edu.in', password: 'Place@2026', note: 'Placement Officer' },
];

export function LoginPage({ onLoginSuccess }: { onLoginSuccess: (user: AuthUser) => void }) {
  const [selectedRole, setSelectedRole] = useState<UserRole>('student');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showDemos, setShowDemos] = useState(true);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);

  // Forgot password modal state
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotId, setForgotId] = useState('');
  const [forgotNote, setForgotNote] = useState('');
  const [forgotSubmitting, setForgotSubmitting] = useState(false);
  const [forgotMessage, setForgotMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!identifier.trim() || !password) {
      setError('Enter your username or college email and password.');
      return;
    }

    setSubmitting(true);
    try {
      const data = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          identifier: identifier.trim(),
          password,
          role: selectedRole,
        }),
      });
      setAuthToken(data.token);
      onLoginSuccess(data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  }

  function applyDemo(acc: (typeof DEMO_ACCOUNTS)[number]) {
    setSelectedRole(acc.role);
    setIdentifier(acc.identifier);
    setPassword(acc.password);
    setError(null);
  }

  async function handleForgotSubmit(e: React.FormEvent) {
    e.preventDefault();
    setForgotMessage(null);
    if (!forgotId.trim()) {
      setForgotMessage({ type: 'error', text: 'Please enter your username or college email.' });
      return;
    }
    setForgotSubmitting(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ identifier: forgotId.trim(), note: forgotNote.trim() }),
      });
      setForgotMessage({ type: 'success', text: res.message });
      setForgotId('');
      setForgotNote('');
    } catch (err) {
      setForgotMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not submit reset request.',
      });
    } finally {
      setForgotSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen w-full flex flex-col lg:flex-row bg-[#F4F6F9]">
      {/* Left Architectural Panel */}
      <aside className="relative lg:w-[46%] min-h-[240px] lg:min-h-screen bg-[#0F2952] overflow-hidden flex flex-col justify-end">
        {!heroImgFailed ? (
          <img
            src={CAMPUS_HERO}
            alt="Institute of Advanced Sciences and Arts campus atrium"
            referrerPolicy="no-referrer"
            onError={() => setHeroImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover object-center"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-[#0F2952] via-[#1E3A8A] to-[#0B1D3A]" />
        )}
        <div
          className="absolute inset-0 bg-gradient-to-t from-[#0B1E3D]/95 via-[#0F2952]/55 to-[#0F2952]/20"
          aria-hidden="true"
        />
        <div className="relative z-10 p-7 sm:p-10 lg:p-12 text-white">
          <p className="text-xs font-medium tracking-wide text-blue-100/90">
            Academic Portal · 2026–27
          </p>
          <h1 className="mt-2 font-display text-2xl sm:text-3xl lg:text-4xl font-semibold leading-tight text-balance max-w-md">
            Institute of Advanced Sciences &amp; Arts
          </h1>
          <p className="mt-3 text-sm sm:text-base text-slate-200 max-w-md leading-relaxed">
            Unified campus access for department leadership, faculty coursework, student records, fee administration, and placement drives.
          </p>
          <div className="mt-6 pt-5 border-t border-white/20 flex flex-wrap gap-x-6 gap-y-2 text-xs text-blue-100/90">
            <span>3 Engineering Departments</span>
            <span aria-hidden="true">·</span>
            <span>Role-Based Access</span>
            <span aria-hidden="true">·</span>
            <span>SQLite Records</span>
          </div>
        </div>
      </aside>

      {/* Right Authentication Form */}
      <main className="flex-1 flex items-center justify-center p-6 sm:p-10 lg:p-14 bg-white">
        <div className="w-full max-w-[440px]">
          <div className="flex items-center gap-3.5 mb-7">
            <div className="w-12 h-12 rounded-lg border border-slate-200 bg-white flex items-center justify-center overflow-hidden shrink-0">
              {!logoFailed ? (
                <img
                  src={CREST_LOGO}
                  alt="College emblem"
                  referrerPolicy="no-referrer"
                  onError={() => setLogoFailed(true)}
                  className="w-10 h-10 object-contain"
                />
              ) : (
                <span className="font-display font-bold text-blue-700 text-sm">IASA</span>
              )}
            </div>
            <div>
              <h2 className="font-display text-xl font-semibold tracking-tight text-slate-900">
                Smart College Management
              </h2>
              <p className="text-xs text-slate-500">
                Sign in with your assigned institutional credentials
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {/* Role Selector */}
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-2">
                Select Account Role
              </label>
              <div
                className="grid grid-cols-3 sm:grid-cols-5 gap-1 p-1 bg-slate-100 rounded-lg"
                role="radiogroup"
                aria-label="Account role"
              >
                {ROLES.map((role) => {
                  const active = selectedRole === role;
                  return (
                    <button
                      key={role}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => {
                        setSelectedRole(role);
                        setError(null);
                      }}
                      className={`px-2 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap truncate ${
                        active
                          ? 'bg-white text-blue-700 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {ROLE_META[role].shortLabel}
                    </button>
                  );
                })}
              </div>
              <p className="mt-1.5 text-xs text-slate-500">
                {ROLE_META[selectedRole].label} — {ROLE_META[selectedRole].subtitle}
              </p>
            </div>

            {error && (
              <FeedbackBanner
                type="error"
                message={error}
                onDismiss={() => setError(null)}
              />
            )}

            <div>
              <label
                htmlFor="login-identifier"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Username or College Email
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="login-identifier"
                  type="text"
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="e.g. cs2401 or name@iasa.edu.in"
                  className="w-full h-11 pl-10 pr-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="login-password"
                  className="block text-xs font-medium text-slate-700"
                >
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setForgotOpen(true);
                    setForgotMessage(null);
                  }}
                  className="text-xs font-medium text-blue-700 hover:text-blue-800 hover:underline"
                >
                  Forgot password?
                </button>
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full h-11 pl-10 pr-10 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="p-1.5 text-slate-400 hover:text-slate-700 absolute right-2 top-1/2 -translate-y-1/2 rounded"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full h-11 mt-2 bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 text-white text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 focus:outline-none focus:ring-2 focus:ring-blue-600/40"
            >
              <span>{submitting ? 'Signing in...' : `Sign In as ${ROLE_META[selectedRole].shortLabel}`}</span>
              {!submitting && <ArrowRight className="w-4 h-4" />}
            </button>
          </form>

          {/* Demo Accounts Quick-Fill Section */}
          <div className="mt-7 pt-5 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setShowDemos((prev) => !prev)}
              className="w-full flex items-center justify-between text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              <span>Sample preview accounts (fictional data)</span>
              {showDemos ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>

            {showDemos && (
              <div className="mt-3 divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
                {DEMO_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.identifier}
                    type="button"
                    onClick={() => applyDemo(acc)}
                    className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left bg-slate-50/50 hover:bg-blue-50/70 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-800 truncate">
                        {acc.label}
                      </div>
                      <div className="text-xs text-slate-500 font-mono truncate">
                        {acc.identifier}
                      </div>
                    </div>
                    <span className="text-xs text-blue-700 font-medium whitespace-nowrap shrink-0">
                      {acc.note}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </main>

      {/* Forgot Password Modal */}
      <ModalDialog
        open={forgotOpen}
        title="Password Reset Request"
        subtitle="Submit your institutional email or username for verification by the Administrative Office."
        onClose={() => setForgotOpen(false)}
      >
        <form onSubmit={handleForgotSubmit} className="space-y-4">
          {forgotMessage && (
            <FeedbackBanner type={forgotMessage.type} message={forgotMessage.text} />
          )}
          <div>
            <label htmlFor="forgot-id" className="block text-xs font-medium text-slate-700 mb-1.5">
              Username or College Email
            </label>
            <input
              id="forgot-id"
              type="text"
              value={forgotId}
              onChange={(e) => setForgotId(e.target.value)}
              placeholder="e.g. cs2401 or name@iasa.edu.in"
              className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>
          <div>
            <label htmlFor="forgot-note" className="block text-xs font-medium text-slate-700 mb-1.5">
              Department or Note (optional)
            </label>
            <textarea
              id="forgot-note"
              rows={2}
              value={forgotNote}
              onChange={(e) => setForgotNote(e.target.value)}
              placeholder="e.g. CSE Semester V student unable to access portal"
              className="w-full p-3 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setForgotOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={forgotSubmitting}
              className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 rounded-lg"
            >
              {forgotSubmitting ? 'Submitting...' : 'Submit Request'}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
