import { useState } from 'react';
import { mediaUrl } from '../api';
import { formatTime } from '../format';
import Timer from './Timer.jsx';

export default function FoodCard({ post, serverNow, onOpen, index = 0 }) {
  const [imageFailed, setImageFailed] = useState(false);
  const available = Number(post.plates_available);
  const total = Math.max(1, Number(post.plates_total));
  const usedPercent = Math.min(100, Math.max(0, ((total - available) / total) * 100));
  const hasDistance = post.distance_km !== null && post.distance_km !== undefined;
  const photo = mediaUrl(post.photo);

  return (
    <article
      className="food-card fade-in"
      style={{ animationDelay: `${Math.min(index, 8) * 55}ms` }}
    >
      <div className="food-card__media">
        {photo && !imageFailed ? (
          <img
            src={photo}
            alt={post.food_type}
            onError={() => setImageFailed(true)}
          />
        ) : (
          <div className="food-card__placeholder" aria-hidden="true">
            <span>{post.food_type.slice(0, 1)}</span>
          </div>
        )}
        <span className="badge badge--glass food-card__distance">
          {hasDistance ? `${Number(post.distance_km).toFixed(1)} km` : 'Lahore'}
        </span>
        <Timer expiresAt={post.expires_at} serverNow={serverNow} size="sm" />
      </div>

      <div className="food-card__body">
        <p className="food-card__hall">
          <span className="dot" aria-hidden="true" />
          {post.hall.name}
        </p>
        <h3 className="food-card__title">{post.food_type}</h3>
        <p className="food-card__address">{post.hall.address}</p>

        <div className="food-card__meta">
          <span>Pickup by {formatTime(post.expires_at)}</span>
          <span>{post.pickup_window} min window</span>
        </div>

        <div className="plate-bar" aria-label={`${available} of ${total} plates available`}>
          <div className="plate-bar__track">
            <div className="plate-bar__fill" style={{ width: `${100 - usedPercent}%` }} />
          </div>
          <div className="plate-bar__legend">
            <strong>{available} left</strong>
            <span>of {total}</span>
          </div>
        </div>

        <button type="button" className="btn btn--primary btn--block" onClick={() => onOpen(post.id)}>
          Reserve plates
        </button>
      </div>
    </article>
  );
}
