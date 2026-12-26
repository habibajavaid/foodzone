import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { initials, platesLabel } from '../format';
import { EmptyState, ErrorState, Loading, PageHeader } from '../components/Ui.jsx';

export default function LeaderboardPage({ me }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await api.getLeaderboard();
      setData(result);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) {
    return (
      <div className="page page--narrow">
        <Loading label="Counting rescued plates..." />
      </div>
    );
  }

  if (error) {
    return (
      <div className="page page--narrow">
        <ErrorState message={error} onRetry={load} title="Leaderboard did not load" />
      </div>
    );
  }

  const halls = data.leaderboard || [];
  const topThree = halls.slice(0, 3);
  const rest = halls.slice(3);
  const mine = data.mine;
  const myId = me?.role === 'hall' ? me.id : null;

  return (
    <div className="page">
      <PageHeader
        eyebrow="Rescue leaderboard"
        title="Halls turning leftovers into meals"
        subtitle="One point for every plate collected and confirmed. Updated whenever a handover is marked."
        actions={
          <button type="button" className="btn btn--secondary btn--sm" onClick={load}>
            Refresh
          </button>
        }
      />

      {halls.length === 0 ? (
        <EmptyState title="No points on the board yet">
          Approved halls appear here as soon as they post food and confirm their first pickup.
        </EmptyState>
      ) : (
        <>
          <div className="podium">
            {topThree.map((hall) => {
              const isMine = myId === hall.id;
              return (
                <article
                  key={hall.id}
                  className={`podium__item podium__item--rank${hall.rank} ${isMine ? 'is-mine' : ''}`}
                >
                  <span className="podium__rank">{hall.rank}</span>
                  <div className="podium__avatar">{initials(hall.name)}</div>
                  <h3>{hall.name}</h3>
                  <p>{hall.address}</p>
                  <strong>{platesLabel(hall.points)} rescued</strong>
                  {isMine && <span className="podium__you">Your hall</span>}
                </article>
              );
            })}
          </div>

          {rest.length > 0 && (
            <section className="panel">
              <div className="panel__head">
                <div>
                  <h2>Full ranking</h2>
                  <p className="muted">All approved halls, ranked by plates rescued.</p>
                </div>
              </div>
              <div className="table-wrap">
                <table className="data-table leaderboard-table">
                  <thead>
                    <tr>
                      <th>Rank</th>
                      <th>Hall</th>
                      <th>Area</th>
                      <th>Plates rescued</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rest.map((hall) => (
                      <tr key={hall.id} className={myId === hall.id ? 'is-mine' : ''}>
                        <td>
                          <span className="rank-pill">{hall.rank}</span>
                        </td>
                        <td>
                          <strong>{hall.name}</strong>
                          {myId === hall.id && <span className="you-tag">Your hall</span>}
                        </td>
                        <td>{hall.address}</td>
                        <td>{hall.points}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}

      {mine && mine.rank > 10 && (
        <div className="notice notice--info">
          <strong>Your hall is ranked #{mine.rank}</strong>
          <p>
            {mine.name} has {platesLabel(mine.points)} on the board. Only the top 10 are listed above.
          </p>
        </div>
      )}

      <div className="score-note">
        <h3>How points work</h3>
        <p>
          Points equal confirmed plates. If a receiver switches to proof-photo confirmation, the same
          points are awarded once. A repeated handover never double-counts. Expired and cancelled
          reservations earn nothing.
        </p>
      </div>
    </div>
  );
}
