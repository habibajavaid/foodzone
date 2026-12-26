import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, setUnauthorizedHandler } from './api';
import Navbar from './components/Navbar.jsx';
import AuthModal from './components/AuthModal.jsx';
import { PageHeader } from './components/Ui.jsx';
import FeedPage from './pages/FeedPage.jsx';
import ReservePage from './pages/ReservePage.jsx';
import PickupPage from './pages/PickupPage.jsx';
import MyPickupsPage from './pages/MyPickupsPage.jsx';
import HallRegisterPage from './pages/HallRegisterPage.jsx';
import HallPostPage from './pages/HallPostPage.jsx';
import HallLivePage from './pages/HallLivePage.jsx';
import HallReportPage from './pages/HallReportPage.jsx';
import LeaderboardPage from './pages/LeaderboardPage.jsx';
import AdminPage from './pages/AdminPage.jsx';
import AbuseReviewPage from './pages/AbuseReviewPage.jsx';

const PAGE_ROLES = {
  pickup: 'receiver',
  'my-pickups': 'receiver',
  'hall-post': 'hall',
  'hall-live': 'hall',
  'hall-report': 'hall',
  admin: 'admin',
  abuse: 'admin',
};

const ROLE_TITLES = {
  receiver: 'receiver',
  hall: 'hall manager',
  admin: 'admin',
};

function Toast({ toast }) {
  if (!toast) return null;
  return (
    <div className={`toast toast--${toast.tone}`} role="status">
      <span className="toast__mark" aria-hidden="true" />
      {toast.message}
    </div>
  );
}

export default function App() {
  const [route, setRoute] = useState({ name: 'feed', params: {} });
  const [me, setMe] = useState(null);
  const [booting, setBooting] = useState(true);
  const [authOpen, setAuthOpen] = useState(false);
  const [authTab, setAuthTab] = useState('receiver');
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);

  const notify = useCallback((message, tone = 'success') => {
    setToast({ message, tone, id: Date.now() });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 4200);
  }, []);

  useEffect(() => () => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
  }, []);

  const navigate = useCallback((name, params = {}) => {
    setRoute({ name, params });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const refreshMe = useCallback(async () => {
    try {
      const data = await api.me();
      setMe(data.user || null);
    } catch (err) {
      if (err.status !== 401) {
        notify(err.message, 'error');
      }
      setMe(null);
    }
  }, [notify]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await api.me();
        if (!cancelled) setMe(data.user || null);
      } catch (err) {
        if (err.status !== 401 && !cancelled) {
          console.error('Session check failed', err);
        }
      } finally {
        if (!cancelled) setBooting(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => setMe(null));
    return () => setUnauthorizedHandler(null);
  }, []);

  const requireLogin = useCallback((tab = 'receiver') => {
    setAuthTab(tab);
    setAuthOpen(true);
  }, []);

  const handleAuthenticated = useCallback(
    (user) => {
      setMe(user);
      setAuthOpen(false);
      if (user.role === 'hall') {
        notify(`Welcome back, ${user.name}.`, 'success');
        navigate('hall-live');
      } else if (user.role === 'admin') {
        notify('Admin signed in.', 'success');
        navigate('admin');
      } else {
        notify(`Welcome, ${user.first_name}.`, 'success');
      }
    },
    [navigate, notify]
  );

  const handleLogout = useCallback(async () => {
    try {
      await api.logout();
    } catch (err) {
      // session may already be gone; clearing local state is enough
    }
    setMe(null);
    notify('You have been signed out.', 'info');
    navigate('feed');
  }, [navigate, notify]);

  const page = useMemo(() => {
    const common = { me, navigate, requireLogin, notify, refreshMe };

    switch (route.name) {
      case 'reserve':
        return <ReservePage {...common} postId={route.params.id} />;
      case 'pickup':
        return <PickupPage {...common} />;
      case 'my-pickups':
        return <MyPickupsPage {...common} />;
      case 'hall-register':
        return <HallRegisterPage {...common} />;
      case 'hall-post':
        return <HallPostPage {...common} />;
      case 'hall-live':
        return <HallLivePage {...common} />;
      case 'hall-report':
        return <HallReportPage {...common} postId={route.params.id} />;
      case 'leaderboard':
        return <LeaderboardPage {...common} />;
      case 'admin':
        return <AdminPage {...common} />;
      case 'abuse':
        return <AbuseReviewPage {...common} />;
      case 'feed':
      default:
        return <FeedPage {...common} />;
    }
  }, [route, me, navigate, requireLogin, notify, refreshMe]);

  const requiredRole = PAGE_ROLES[route.name];
  let content = page;

  if (requiredRole && !me) {
    const tab = requiredRole === 'hall' ? 'hall' : requiredRole === 'admin' ? 'admin' : 'receiver';
    content = (
      <div className="page">
        <PageHeader
          eyebrow="Members only"
          title="Sign in to continue"
          subtitle={`This page is for ${ROLE_TITLES[requiredRole]} accounts. Receivers and halls use a phone OTP; admins use a password.`}
        />
        <div className="state state--empty state--wide">
          <span className="state__dot" aria-hidden="true" />
          <h3>Your session is not active</h3>
          <p>Sign in and we will bring you straight back to your dashboard.</p>
          <button type="button" className="btn btn--primary" onClick={() => requireLogin(tab)}>
            Sign in
          </button>
        </div>
      </div>
    );
  } else if (requiredRole && me && me.role !== requiredRole) {
    const tab = requiredRole === 'hall' ? 'hall' : requiredRole === 'admin' ? 'admin' : 'receiver';
    content = (
      <div className="page">
        <PageHeader
          eyebrow="Wrong account"
          title="This door needs another key"
          subtitle={`You are signed in as a ${ROLE_TITLES[me.role]}. Switch accounts to open the ${ROLE_TITLES[requiredRole]} area.`}
        />
        <div className="state state--empty state--wide">
          <span className="state__dot" aria-hidden="true" />
          <h3>Switch to a {ROLE_TITLES[requiredRole]} account</h3>
          <p>Signing in again replaces the current session.</p>
          <div className="row-actions">
            <button type="button" className="btn btn--primary" onClick={() => requireLogin(tab)}>
              Switch account
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => navigate('feed')}>
              Back to feed
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (booting) {
    return (
      <div className="boot-screen">
        <div className="boot-logo">Food<span>Zone</span></div>
        <span className="spinner" aria-hidden="true" />
        <p>Warming up the kitchen...</p>
      </div>
    );
  }

  return (
    <div className="app">
      <Navbar me={me} route={route} navigate={navigate} onLogin={requireLogin} onLogout={handleLogout} />

      <main className="app-main" key={`${route.name}:${route.params.id || ''}`}>
        {content}
      </main>

      <footer className="footer">
        <div className="footer__inner">
          <div>
            <strong>FoodZone</strong>
            <p>Free surplus wedding food, collected in person within the hour. Lahore only.</p>
          </div>
          <p className="footer__note">
            No delivery and no payment. Pickup is the point. Food safety is the hall&apos;s responsibility.
          </p>
        </div>
      </footer>

      <AuthModal
        open={authOpen}
        initialTab={authTab}
        onClose={() => setAuthOpen(false)}
        onAuthenticated={handleAuthenticated}
        onGoRegister={() => navigate('hall-register')}
      />
      <Toast toast={toast} />
    </div>
  );
}
