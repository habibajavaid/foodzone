import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import FoodCard from '../components/FoodCard.jsx';
import {
  EmptyState,
  ErrorState,
  SkeletonGrid,
} from '../components/Ui.jsx';

const STORAGE_KEY = 'foodzone.location';

function readStoredLocation() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (typeof parsed.lat !== 'number' || typeof parsed.lng !== 'number') return null;
    return { lat: parsed.lat, lng: parsed.lng };
  } catch (err) {
    return null;
  }
}

export default function FeedPage({ navigate }) {
  const [coords, setCoords] = useState(readStoredLocation);
  const [posts, setPosts] = useState([]);
  const [serverNow, setServerNow] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [geoError, setGeoError] = useState('');
  const [locating, setLocating] = useState(false);
  const [query, setQuery] = useState('');

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setError('');
      try {
        const data = await api.getPosts(
          coords ? { lat: coords.lat, lng: coords.lng } : {}
        );
        setPosts(data.posts || []);
        setServerNow(data.server_now);
      } catch (err) {
        setError(err.message);
      } finally {
        if (!silent) setLoading(false);
        setRefreshing(false);
      }
    },
    [coords]
  );

  useEffect(() => {
    load(false);
    const id = setInterval(() => load(true), 20000);
    return () => clearInterval(id);
  }, [load]);

  const locate = () => {
    if (!navigator.geolocation) {
      setGeoError('This browser does not support location. Use the full Lahore list instead.');
      return;
    }
    setLocating(true);
    setGeoError('');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const next = {
          lat: Number(position.coords.latitude.toFixed(6)),
          lng: Number(position.coords.longitude.toFixed(6)),
        };
        try {
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        } catch (err) {
          // private mode may block storage; in-memory location still works
        }
        setCoords(next);
        setLocating(false);
      },
      (err) => {
        setLocating(false);
        if (err.code === 1) {
          setGeoError('Location permission was denied. Allow it in the browser or browse all of Lahore.');
        } else if (err.code === 3) {
          setGeoError('Location timed out. Try again near a window, or browse all of Lahore.');
        } else {
          setGeoError('Could not read your location. Browse all of Lahore instead.');
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  };

  const clearLocation = () => {
    setCoords(null);
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch (err) {
      // ignore storage failures
    }
  };

  const refresh = () => {
    setRefreshing(true);
    load(true);
  };

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return posts;
    return posts.filter((post) =>
      `${post.food_type} ${post.hall.name} ${post.hall.address}`.toLowerCase().includes(needle)
    );
  }, [posts, query]);

  const totals = useMemo(() => {
    const plates = posts.reduce((sum, post) => sum + Number(post.plates_available), 0);
    const halls = new Set(posts.map((post) => post.hall.id)).size;
    const distances = posts
      .map((post) => post.distance_km)
      .filter((value) => value !== null && value !== undefined);
    const nearest = distances.length ? Math.min(...distances) : null;
    return { plates, halls, nearest };
  }, [posts]);

  return (
    <div className="page page--wide">
      <section className="feed-hero">
        <div className="feed-hero__copy">
          <span className="eyebrow">Lahore &middot; live surplus</span>
          <h1>
            Wedding food should end up <em>on plates</em>, not in bins.
          </h1>
          <p>
            Fresh surplus from wedding halls, posted the moment the guests leave. Reserve a plate,
            walk over, and collect it free within the hour. No delivery, no payment, no middleman.
          </p>

          <div className="hero-actions">
            <button type="button" className="btn btn--primary" onClick={locate} disabled={locating}>
              {locating ? 'Finding you...' : coords ? 'Update my location' : 'Find food within 3 km'}
            </button>
            {coords && (
              <button type="button" className="btn btn--ghost" onClick={clearLocation}>
                Show all of Lahore
              </button>
            )}
          </div>

          <p className="hero-note">
            {coords
              ? `Showing posts within 3 km of ${coords.lat.toFixed(3)}, ${coords.lng.toFixed(3)}, nearest first.`
              : 'Showing every live post in Lahore, soonest pickup first. Share your location for a 3 km radius.'}
          </p>
          {geoError && <p className="form-message form-message--error">{geoError}</p>}
        </div>

        <div className="feed-hero__board" aria-label="Live totals">
          <div className="board-card board-card--front">
            <span className="board-card__label">Plates waiting</span>
            <strong>{totals.plates}</strong>
            <span className="board-card__hint">{posts.length} live {posts.length === 1 ? 'post' : 'posts'}</span>
          </div>
          <div className="board-card board-card--back">
            <span className="board-card__label">Halls giving today</span>
            <strong>{totals.halls}</strong>
            <span className="board-card__hint">
              {totals.nearest !== null ? `${totals.nearest.toFixed(1)} km closest` : 'All Lahore'}
            </span>
          </div>
        </div>
      </section>

      <div className="feed-toolbar">
        <div>
          <h2>Live food boards</h2>
          <p className="muted">
            Auto-refreshes every 20 seconds. Countdowns use the server clock.
          </p>
        </div>
        <div className="feed-toolbar__controls">
          <label className="search-field">
            <span className="sr-only">Search food or hall</span>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search biryani, hall, street..."
            />
          </label>
          <button type="button" className="btn btn--secondary btn--sm" onClick={refresh} disabled={refreshing}>
            {refreshing ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>
      </div>

      {error && posts.length > 0 && (
        <p className="inline-alert">
          Live refresh failed: {error}. Showing the last list we loaded.
        </p>
      )}

      {loading && posts.length === 0 ? (
        <SkeletonGrid count={6} />
      ) : error && posts.length === 0 ? (
        <ErrorState message={error} onRetry={() => load(false)} title="The feed did not load" />
      ) : filtered.length === 0 ? (
        <EmptyState
          title={posts.length === 0 ? 'No surplus food is live right now' : 'Nothing matches that search'}
          action={
            posts.length === 0 ? (
              <button type="button" className="btn btn--primary btn--sm" onClick={refresh}>
                Check again
              </button>
            ) : (
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setQuery('')}>
                Clear search
              </button>
            )
          }
        >
          {posts.length === 0
            ? 'Wedding halls post here when the guests leave. Come back after the next function, usually late evening.'
            : 'Try a shorter word, a hall name, or clear the search.'}
        </EmptyState>
      ) : (
        <div className="food-grid">
          {filtered.map((post, index) => (
            <FoodCard
              key={post.id}
              post={post}
              serverNow={serverNow}
              index={index}
              onOpen={(id) => navigate('reserve', { id })}
            />
          ))}
        </div>
      )}

      <section className="how-strip">
        <div className="how-strip__item">
          <span className="how-strip__num">1</span>
          <div>
            <h3>Halls post leftovers</h3>
            <p>Photo, plate count, cooked time, and a 30, 45, or 60 minute pickup window.</p>
          </div>
        </div>
        <div className="how-strip__item">
          <span className="how-strip__num">2</span>
          <div>
            <h3>You reserve in seconds</h3>
            <p>Phone OTP, no password. One active reservation per person, 1 to 25 plates.</p>
          </div>
        </div>
        <div className="how-strip__item">
          <span className="how-strip__num">3</span>
          <div>
            <h3>Walk over and collect</h3>
            <p>You get the hall phone and map pin. Show up within 20 minutes with proof of pickup.</p>
          </div>
        </div>
      </section>
    </div>
  );
}
