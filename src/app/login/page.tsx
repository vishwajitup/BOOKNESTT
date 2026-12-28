'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  User,
  ShieldCheck,
  Eye,
  EyeOff,
  BookOpen,
  ClipboardList,
  RefreshCw,
  Loader2,
  CheckCircle2,
  Circle,
  UserPlus,
  AlertCircle,
  Lock,
  RotateCw,
  ArrowRight,
  Sparkles,
  Layers,
  Zap,
  Smartphone,
  Download,
} from 'lucide-react';
import { SlidePanel, SlideTabs, SwipeDeck } from '@/components/SwipeMotion';

const SIMULATION_STEPS_USER = [
  { pct: 25, label: 'Verifying Supabase Auth session & member profile' },
  { pct: 55, label: 'Syncing BookNest catalog & copy availability' },
  { pct: 84, label: 'Loading borrowing & exchange workspace' },
  { pct: 100, label: 'Workspace initialized — opening BookNest' },
];

const SIMULATION_STEPS_ADMIN = [
  { pct: 25, label: 'Verifying Administrator session & RLS claims' },
  { pct: 55, label: 'Connecting to BookNest Supabase Postgres tables' },
  { pct: 84, label: 'Loading Donors, Circulation & Governance ledgers' },
  { pct: 100, label: 'Admin console verified — launching dashboard' },
];

const HERO_SLIDES = [
  {
    id: 'donations',
    tag: 'Catalog & Donations',
    title: 'Real-Time Book Donation & Inventory',
    desc: 'Log community and school donations with ISBN metadata, condition grades, and instant copy synchronization.',
    bg: '#e6f6f8',
    fg: '#0e9aa7',
    icon: BookOpen,
  },
  {
    id: 'circulation',
    tag: 'Smart Circulation',
    title: 'Automated Borrowing & Due-Date Tracking',
    desc: 'Track pending requests, issued copies, returns, and overdue reminders with atomic stock protection.',
    bg: '#e0f2fe',
    fg: '#0284c7',
    icon: ClipboardList,
  },
  {
    id: 'exchanges',
    tag: 'Peer Swaps',
    title: 'Community & Campus Book Exchanges',
    desc: 'Coordinate verified peer-to-peer book exchanges across students, professors, and partner institutions.',
    bg: '#dcfce7',
    fg: '#16a34a',
    icon: RefreshCw,
  },
  {
    id: 'governance',
    tag: 'Role Security',
    title: 'Hardened Role-Based Access Portal',
    desc: 'Dedicated permissions for Students, Professors, Community Members, Coordinators, and Administrators.',
    bg: '#ede9fe',
    fg: '#6d28d9',
    icon: ShieldCheck,
  },
] as const;

const ORBIT_RADIUS = 52;
const ORBIT_CIRCUMFERENCE = 2 * Math.PI * ORBIT_RADIUS;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

type HealthStatus = 'checking' | 'healthy' | 'misconfigured' | 'offline';

function evaluatePassword(pwd: string): { score: number; label: string; color: string } {
  if (!pwd) return { score: 0, label: '', color: '#94a3b8' };
  if (pwd.trim().length < 6) {
    return { score: 1, label: 'Too short', color: '#ef4444' };
  }
  let score = 1;
  if (pwd.length >= 9) score++;
  if (/[A-Z]/.test(pwd) && /[a-z]/.test(pwd)) score++;
  if (/\d/.test(pwd) || /[^A-Za-z0-9]/.test(pwd)) score++;
  if (score <= 1) return { score: 1, label: 'Weak', color: '#ef4444' };
  if (score === 2) return { score: 2, label: 'Fair', color: '#f59e0b' };
  if (score === 3) return { score: 3, label: 'Good', color: '#0ea5e9' };
  return { score: 4, label: 'Strong', color: '#16a34a' };
}

export default function LoginPage() {
  const router = useRouter();
  const isMountedRef = useRef(true);
  const [portal, setPortal] = useState<'user' | 'admin'>('user');
  const [userMode, setUserMode] = useState<'signin' | 'signup'>('signin');
  const [slideDir, setSlideDir] = useState<1 | -1>(1);

  // Sign In fields
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);

  // Sign Up fields
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regInstitution, setRegInstitution] = useState('');
  const [regRole, setRegRole] = useState<'2' | '3' | '4' | '5'>('4');
  const [regPassword, setRegPassword] = useState('');

  const [error, setError] = useState('');
  const [suggestedPortal, setSuggestedPortal] = useState<'user' | 'admin' | null>(null);
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);

  // Loading simulation state
  const [simulating, setSimulating] = useState(false);
  const [simPortal, setSimPortal] = useState<'user' | 'admin'>('user');
  const [simUserName, setSimUserName] = useState('');
  const [simStepIdx, setSimStepIdx] = useState(0);
  const [simPct, setSimPct] = useState(0);

  // Live health indicator
  const [healthStatus, setHealthStatus] = useState<HealthStatus>('checking');
  const [healthDetail, setHealthDetail] = useState('');

  const checkHealth = useCallback(async () => {
    setHealthStatus('checking');
    setHealthDetail('');
    try {
      const res = await fetch('/api/health', { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (!isMountedRef.current) return;
      if (res.ok && data?.ok) {
        setHealthStatus('healthy');
      } else if (data?.status === 'misconfigured') {
        setHealthStatus('misconfigured');
        if (data?.detail) {
          setHealthDetail(String(data.detail));
        } else if (Array.isArray(data?.missing) && data.missing.length > 0) {
          setHealthDetail(`Missing: ${data.missing.join(', ')}`);
        }
      } else {
        setHealthStatus('offline');
      }
    } catch {
      if (isMountedRef.current) setHealthStatus('offline');
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    const params = new URLSearchParams(window.location.search);
    if (params.get('auth_error') === 'verification_failed') {
      setError(
        'Email verification link expired or invalid. Please register again or contact your administrator.'
      );
    }
    checkHealth();
    return () => {
      isMountedRef.current = false;
    };
  }, [checkHealth]);

  const pwdStrength = evaluatePassword(regPassword);

  function switchPortal(next: 'user' | 'admin', dir?: 1 | -1) {
    if (loading || simulating) return;
    setSlideDir(dir ?? (next === 'admin' ? 1 : -1));
    setPortal(next);
    setError('');
    setSuggestedPortal(null);
    setNotice('');
    setIdentifier('');
    setPassword('');
    setShowPwd(false);
  }

  function switchUserMode(next: 'signin' | 'signup', dir?: 1 | -1) {
    if (loading || simulating) return;
    setSlideDir(dir ?? (next === 'signup' ? 1 : -1));
    setUserMode(next);
    setError('');
    setSuggestedPortal(null);
    setNotice('');
    setShowPwd(false);
  }

  async function runLoadingSimulation(targetPortal: 'user' | 'admin', displayName = '') {
    const steps = targetPortal === 'admin' ? SIMULATION_STEPS_ADMIN : SIMULATION_STEPS_USER;
    setSimPortal(targetPortal);
    setSimUserName(displayName);
    setSimStepIdx(0);
    setSimPct(8);
    setSimulating(true);

    await new Promise((r) => setTimeout(r, 120));
    for (let i = 0; i < steps.length; i++) {
      if (!isMountedRef.current) return;
      setSimStepIdx(i);
      setSimPct(steps[i].pct);
      await new Promise((r) => setTimeout(r, i === steps.length - 1 ? 240 : 310));
    }

    if (!isMountedRef.current) return;
    router.push('/');
    router.refresh();
  }

  async function submitLogin(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSuggestedPortal(null);
    setNotice('');

    const trimmedId = identifier.trim();
    if (!trimmedId || !password) {
      setError('Please enter both your login identifier and password.');
      return;
    }
    if (portal === 'user' && !EMAIL_PATTERN.test(trimmedId.toLowerCase())) {
      setError('Please enter a valid registered email address for your BookNest account.');
      return;
    }

    setLoading(true);
    try {
      const payload =
        portal === 'admin'
          ? { identifier: trimmedId, password, portal: 'admin' }
          : { email: trimmedId, password, portal: 'user' };

      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 403) {
          setSuggestedPortal(portal === 'user' ? 'admin' : 'user');
        }
        setError(data.error || 'Authentication failed.');
        setLoading(false);
        return;
      }
      setLoading(false);
      await runLoadingSimulation(portal, String(data?.user?.name || ''));
    } catch {
      setError('Network error while connecting to Supabase Auth. Please try again.');
      setLoading(false);
    }
  }

  async function submitRegister(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSuggestedPortal(null);
    setNotice('');

    const trimmedName = regName.trim();
    const trimmedEmail = regEmail.trim().toLowerCase();

    if (trimmedName.length < 2) {
      setError('Full name must be at least 2 characters.');
      return;
    }
    if (!EMAIL_PATTERN.test(trimmedEmail)) {
      setError('Please provide a valid email address.');
      return;
    }
    if (regPassword.trim().length < 6 || regPassword.length > 72) {
      setError('Password must be between 6 and 72 characters.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: trimmedName,
          email: trimmedEmail,
          institution: regInstitution.trim() || 'Community Reader',
          role: regRole,
          password: regPassword,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Unable to register account.');
        setLoading(false);
        return;
      }
      setLoading(false);
      if (data.sessionActive) {
        await runLoadingSimulation('user', String(data?.user?.name || trimmedName));
        return;
      }
      setNotice(
        data.message ||
          'Account registered! Please verify your email inbox before signing in.'
      );
      setIdentifier(trimmedEmail);
      setPassword('');
      switchUserMode('signin', -1);
    } catch {
      setError('Network error while registering account. Please try again.');
      setLoading(false);
    }
  }

  const activeSimSteps =
    simPortal === 'admin' ? SIMULATION_STEPS_ADMIN : SIMULATION_STEPS_USER;
  const strokeOffset = ORBIT_CIRCUMFERENCE * (1 - simPct / 100);

  const portalHeading =
    portal === 'admin'
      ? 'Administrator Sign In'
      : userMode === 'signup'
        ? 'Create BookNest Account'
        : 'Sign In to BookNest';

  const portalSubtitle =
    portal === 'admin'
      ? 'Governance access for librarians and system administrators'
      : userMode === 'signup'
        ? 'Register your live community, student, or educator account'
        : 'Swipe or select your portal to access the live library workspace';

  const activeSlideKey = portal === 'admin' ? 'admin-signin' : `user-${userMode}`;

  return (
    <>
      {simulating && (
        <div className="loading-sim-overlay" role="status" aria-live="polite">
          <div className="loading-sim-card fade-in">
            <div className="sim-orbital-wrap">
              <svg className="sim-orbital-svg" viewBox="0 0 116 116" aria-hidden="true">
                <defs>
                  <linearGradient id="booknestSimGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#0e9aa7" />
                    <stop offset="100%" stopColor="#2563eb" />
                  </linearGradient>
                </defs>
                <circle className="sim-orbital-track" cx="58" cy="58" r={ORBIT_RADIUS} />
                <circle
                  className="sim-orbital-progress"
                  cx="58"
                  cy="58"
                  r={ORBIT_RADIUS}
                  strokeDasharray={ORBIT_CIRCUMFERENCE}
                  strokeDashoffset={strokeOffset}
                />
              </svg>
              <div className="loading-sim-medallion">
                <img src="/booknest-logo.png" alt="BookNest Logo" className="loading-sim-logo" />
              </div>
            </div>

            <div className="sim-header-row">
              <div className="loading-sim-title">
                Book<span>Nest</span>
              </div>
              <span className="sim-pct-badge">{simPct}%</span>
            </div>
            <div className="loading-sim-subtitle">
              {simUserName ? `${simUserName} · ` : ''}
              {simPortal === 'admin'
                ? 'Administrator Governance Session'
                : 'Supabase Live Member Session'}
            </div>

            <div className="sim-checklist">
              {activeSimSteps.map((step, idx) => {
                const isDone = simPct === 100 || idx < simStepIdx;
                const isActive = simPct < 100 && idx === simStepIdx;
                return (
                  <div
                    key={step.label}
                    className={`sim-check-item ${isDone ? 'done' : isActive ? 'active' : ''}`}
                  >
                    {isDone ? (
                      <CheckCircle2 size={15} color="#16a34a" style={{ flexShrink: 0 }} />
                    ) : isActive ? (
                      <Loader2 size={15} color="#0e9aa7" className="spin" style={{ flexShrink: 0 }} />
                    ) : (
                      <Circle size={15} color="#cbd5e1" style={{ flexShrink: 0 }} />
                    )}
                    <span>{step.label}</span>
                  </div>
                );
              })}
            </div>

            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${simPct}%` }} />
            </div>
          </div>
        </div>
      )}

      <div className="login-page">
        <div className="login-left">
          <div className="brand-crest-orbit">
            <div className="brand-crest-ring">
              <img
                src="/booknest-logo.png"
                alt="BookNest Tree & Book Emblem"
                className="brand-hero-logo"
              />
            </div>
          </div>
          <div className="brand-wordmark">
            Book<span>Nest</span>
          </div>
          <div className="brand-subpill">
            <Sparkles size={13} />
            <span>Digital Public Library &amp; Book Exchange System</span>
          </div>
          <p>
            A unified community and school platform to donate books, browse shared catalogs,
            manage borrowing and due-date returns, and coordinate peer-to-peer book exchanges.
          </p>

          <div className="login-metrics-strip">
            <span className="login-metric-pill">
              <Zap size={12} color="#0e9aa7" /> Live Inventory Sync
            </span>
            <span className="login-metric-pill">
              <ShieldCheck size={12} color="#0284c7" /> Row-Level Security
            </span>
            <span className="login-metric-pill">
              <Layers size={12} color="#6366f1" /> 8 Curated Shelves
            </span>
          </div>

          <div className="login-showcase-wrap">
            <SwipeDeck
              items={HERO_SLIDES}
              keyExtractor={(s) => s.id}
              slidesPerView={{ mobile: 1, tablet: 1, desktop: 1 }}
              autoPlayMs={5200}
              showArrows
              showDots
              renderItem={(slide) => {
                const Icon = slide.icon;
                return (
                  <div className="login-slide-card">
                    <div
                      className="login-slide-icon"
                      style={{ background: slide.bg, color: slide.fg }}
                    >
                      <Icon size={21} />
                    </div>
                    <div>
                      <span className="login-slide-tag">
                        <Sparkles size={11} style={{ display: 'inline', marginRight: 4, verticalAlign: -1 }} />
                        {slide.tag}
                      </span>
                      <div className="login-slide-title">{slide.title}</div>
                      <p className="login-slide-desc">{slide.desc}</p>
                    </div>
                  </div>
                );
              }}
            />
          </div>

          <div className="brand-roles-caption">
            Swipe slides above · Role-based workspace for Students, Professors, Members, Coordinators &amp; Librarians
          </div>
        </div>

        <div className="login-right">
          <div className="login-portal-header">
            <h1>{portalHeading}</h1>
            <p>{portalSubtitle}</p>
          </div>

          <div className={`login-card fade-in ${portal === 'admin' ? 'login-card-admin' : ''}`}>
            <SlideTabs
              ariaLabel="Login portal selection"
              variant={portal === 'admin' ? 'portal-admin' : 'portal'}
              fullWidth
              activeId={portal}
              onChange={(next, dir) => switchPortal(next, dir)}
              tabs={[
                { id: 'user', label: 'User Login', icon: <User size={16} /> },
                { id: 'admin', label: 'Admin Login', icon: <ShieldCheck size={16} /> },
              ]}
            />

            {portal === 'user' && (
              <SlideTabs
                ariaLabel="User authentication mode"
                variant="sub"
                fullWidth
                activeId={userMode}
                onChange={(next, dir) => switchUserMode(next, dir)}
                tabs={[
                  { id: 'signin', label: 'Sign In' },
                  { id: 'signup', label: 'Create Account' },
                ]}
              />
            )}

            <SlidePanel
              slideKey={activeSlideKey}
              direction={slideDir}
              onSwipeLeft={() => {
                if (portal === 'user' && userMode === 'signin') switchUserMode('signup', 1);
                else if (portal === 'user' && userMode === 'signup') switchPortal('admin', 1);
              }}
              onSwipeRight={() => {
                if (portal === 'admin') switchPortal('user', -1);
                else if (portal === 'user' && userMode === 'signup') switchUserMode('signin', -1);
              }}
            >
              <div className="portal-note" id="portal-panel" role="tabpanel">
                {portal === 'admin' ? (
                  <>
                    <ShieldCheck size={15} color="#132a46" style={{ flexShrink: 0 }} />
                    <span>Library Administrator Portal (Full Database Governance)</span>
                  </>
                ) : userMode === 'signin' ? (
                  <>
                    <User size={15} color="#0e9aa7" style={{ flexShrink: 0 }} />
                    <span>Live Student, Professor, Coordinator &amp; Member Sign In</span>
                  </>
                ) : (
                  <>
                    <UserPlus size={15} color="#0e9aa7" style={{ flexShrink: 0 }} />
                    <span>Register a Live Student, Professor or Member Account</span>
                  </>
                )}
              </div>

              {error && (
                <div className="alert-err login-alert" role="alert">
                  <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                  <div className="login-alert-body">
                    <span>{error}</span>
                    {suggestedPortal && (
                      <button
                        type="button"
                        className="alert-switch-btn"
                        onClick={() => switchPortal(suggestedPortal)}
                      >
                        Switch to {suggestedPortal === 'admin' ? 'Admin Login' : 'User Login'}
                        <ArrowRight size={13} />
                      </button>
                    )}
                  </div>
                </div>
              )}
              {notice && (
                <div className="alert-ok login-alert" role="status">
                  <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                  <span>{notice}</span>
                </div>
              )}

              {portal === 'user' && userMode === 'signup' ? (
                <form onSubmit={submitRegister} noValidate>
                  <div className="form-group">
                    <label htmlFor="reg-name">Full Name</label>
                    <input
                      id="reg-name"
                      className="form-input"
                      type="text"
                      placeholder="e.g., Riya Sharma"
                      value={regName}
                      onChange={(e) => setRegName(e.target.value)}
                      required
                      minLength={2}
                      maxLength={100}
                      autoComplete="name"
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="reg-email">Email Address</label>
                    <input
                      id="reg-email"
                      className="form-input"
                      type="email"
                      placeholder="you@example.com"
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      required
                      maxLength={120}
                      autoComplete="email"
                    />
                  </div>
                  <div className="form-row-2">
                    <div className="form-group">
                      <label htmlFor="reg-inst">School / Town</label>
                      <input
                        id="reg-inst"
                        className="form-input"
                        type="text"
                        placeholder="Institution or Town"
                        value={regInstitution}
                        onChange={(e) => setRegInstitution(e.target.value)}
                        maxLength={120}
                        autoComplete="organization"
                      />
                    </div>
                    <div className="form-group">
                      <label htmlFor="reg-role">Account Role</label>
                      <select
                        id="reg-role"
                        className="form-input"
                        value={regRole}
                        onChange={(e) => {
                          const v = e.target.value;
                          setRegRole(v === '2' || v === '3' || v === '4' || v === '5' ? v : '4');
                        }}
                      >
                        <option value="4">Student</option>
                        <option value="5">Professor</option>
                        <option value="3">Community Member</option>
                        <option value="2">School Coordinator</option>
                      </select>
                    </div>
                  </div>
                  <div className="form-group">
                    <label htmlFor="reg-password">Password (6–72 characters)</label>
                    <div className="password-wrap">
                      <input
                        id="reg-password"
                        className="form-input"
                        type={showPwd ? 'text' : 'password'}
                        placeholder="Create a strong password"
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                        required
                        minLength={6}
                        maxLength={72}
                        autoComplete="new-password"
                        style={{ paddingRight: 40 }}
                      />
                      <button
                        type="button"
                        className="password-toggle"
                        onClick={() => setShowPwd((v) => !v)}
                        aria-label={showPwd ? 'Hide password' : 'Show password'}
                      >
                        {showPwd ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                    {regPassword.length > 0 && (
                      <div className="pwd-meter-wrap" aria-live="polite">
                        <div className="pwd-meter-bars">
                          {[1, 2, 3, 4].map((seg) => (
                            <div
                              key={seg}
                              className="pwd-meter-seg"
                              style={{
                                background:
                                  seg <= pwdStrength.score ? pwdStrength.color : '#e2e8f0',
                              }}
                            />
                          ))}
                        </div>
                        <span className="pwd-meter-lbl" style={{ color: pwdStrength.color }}>
                          {pwdStrength.label}
                        </span>
                      </div>
                    )}
                  </div>

                  <button
                    type="submit"
                    className="btn-primary"
                    disabled={loading}
                    style={{ width: '100%', height: 42, marginTop: 6 }}
                  >
                    {loading ? (
                      <>
                        <Loader2 size={16} className="spin" /> Creating Account...
                      </>
                    ) : (
                      'Create Live BookNest Account'
                    )}
                  </button>
                </form>
              ) : (
                <form onSubmit={submitLogin} noValidate>
                  <div className="form-group">
                    <label htmlFor="identifier">
                      {portal === 'admin' ? 'Administrator Name or Email' : 'Registered Email Address'}
                    </label>
                    <input
                      id="identifier"
                      className="form-input"
                      type={portal === 'admin' ? 'text' : 'email'}
                      placeholder={
                        portal === 'admin'
                          ? 'Enter admin alias (e.g. admin) or email'
                          : 'Enter your registered email address'
                      }
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      required
                      maxLength={120}
                      autoComplete={portal === 'admin' ? 'username' : 'email'}
                    />
                  </div>

                  <div className="form-group">
                    <label htmlFor="password">Password</label>
                    <div className="password-wrap">
                      <input
                        id="password"
                        className="form-input"
                        type={showPwd ? 'text' : 'password'}
                        placeholder="Enter your password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        required
                        maxLength={128}
                        autoComplete="current-password"
                        style={{ paddingRight: 40 }}
                      />
                      <button
                        type="button"
                        className="password-toggle"
                        onClick={() => setShowPwd((v) => !v)}
                        aria-label={showPwd ? 'Hide password' : 'Show password'}
                      >
                        {showPwd ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    className={`btn-primary ${portal === 'admin' ? 'btn-admin' : ''}`}
                    disabled={loading}
                    style={{ width: '100%', height: 42, marginTop: 6 }}
                  >
                    {loading ? (
                      <>
                        <Loader2 size={16} className="spin" /> Authenticating...
                      </>
                    ) : portal === 'admin' ? (
                      'Sign In as Administrator'
                    ) : (
                      'Sign In to BookNest'
                    )}
                  </button>
                </form>
              )}
            </SlidePanel>

            <div className="login-card-footer">
              <Lock size={12} />
              <span>Protected by Supabase Auth &amp; HTTP-only session cookies</span>
            </div>
          </div>

          <div className="supabase-status-bar" aria-live="polite">
            <span
              className={`status-indicator ${
                healthStatus === 'healthy'
                  ? 'status-healthy'
                  : healthStatus === 'checking'
                    ? 'status-checking'
                    : healthStatus === 'misconfigured'
                      ? 'status-warn'
                      : 'status-offline'
              }`}
              aria-hidden="true"
            />
            <span>
              {healthStatus === 'healthy'
                ? 'Live · Supabase Auth & Row-Level Security'
                : healthStatus === 'checking'
                  ? 'Checking Supabase Auth status...'
                  : healthStatus === 'misconfigured'
                    ? healthDetail || 'Supabase Setup Required · Check Environment Keys'
                    : 'Supabase Unreachable · Connection Degraded'}
            </span>
            {healthStatus !== 'healthy' && healthStatus !== 'checking' && (
              <button
                type="button"
                className="status-retry-btn"
                onClick={checkHealth}
                aria-label="Recheck Supabase API health"
                title="Retry /api/health check"
              >
                <RotateCw size={12} />
              </button>
            )}
          </div>

          <a
            href="/BookNest.apk"
            download="BookNest.apk"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              width: '100%',
              marginTop: 10,
              padding: '10px 14px',
              borderRadius: 999,
              background: 'rgba(20, 184, 166, 0.14)',
              border: '1px solid rgba(45, 212, 191, 0.35)',
              color: '#ccfbf1',
              fontSize: 12.5,
              fontWeight: 600,
              textDecoration: 'none',
              backdropFilter: 'blur(10px)',
            }}
          >
            <Smartphone size={14} />
            <span>Download BookNest Android App (.apk)</span>
            <Download size={13} style={{ marginLeft: 'auto', opacity: 0.85 }} />
          </a>
        </div>
      </div>
    </>
  );
}
