import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { formatDateTime, formatTime } from '../api/fetch';

function authHeaders() {
  const t = localStorage.getItem('access_token');
  return { Authorization: `Bearer ${t}` };
}

function ReviewFeed() {
  const [utterances, setUtterances] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [harmful, setHarmful] = useState(true);
  const [deviceId, setDeviceId] = useState('');
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const navigate = useNavigate();
  const LIMIT = 20;

  useEffect(() => { setOffset(0); }, [harmful, deviceId]);
  useEffect(() => { load(); }, [harmful, deviceId, offset]);

  const load = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ limit: LIMIT, offset });
      if (harmful !== null) params.set('harmful', harmful);
      if (deviceId.trim()) params.set('device_id', deviceId.trim());
      const res = await fetch(`/api/utterances?${params}`, { headers: authHeaders() });
      if (!res.ok) throw new Error('加载失败');
      const data = await res.json();
      setUtterances(offset === 0 ? data : prev => [...prev, ...data]);
      setHasMore(data.length === LIMIT);
      setError(null);
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  };

  const sevColor = (utt) => utt.harmful_flag ? '#ff4d4f' : '#888';

  return (
    <div className="container">
      <div className="header">
        <h1>复盘流</h1>
        <p>跨会话片段浏览</p>
      </div>
      <button className="back-button" onClick={() => navigate('/sessions')}>← 返回列表</button>

      {/* Filters */}
      <div className="feed-filters">
        <label className="feed-filter-item">
          <span>类型</span>
          <select value={String(harmful)} onChange={e => setHarmful(e.target.value === 'null' ? null : e.target.value === 'true')}>
            <option value="true">仅有害</option>
            <option value="false">仅正常</option>
            <option value="null">全部</option>
          </select>
        </label>
        <label className="feed-filter-item">
          <span>设备 ID</span>
          <input value={deviceId} onChange={e => setDeviceId(e.target.value)} placeholder="全部设备" />
        </label>
      </div>

      {error && <div className="error">{error}</div>}

      {utterances.length === 0 && !loading ? (
        <div className="empty">暂无记录</div>
      ) : (
        <div className="feed-list">
          {utterances.map(utt => (
            <div key={utt.id} className="feed-item" onClick={() => navigate(`/sessions/${utt.session_id}?utt=${utt.id}`)}>
              <div className="feed-item-header">
                <span className="feed-speaker">{utt.speaker === 'A' ? '家长' : '孩子'}</span>
                <span className="feed-time">{formatTime(utt.start)}</span>
                {utt.harmful_flag && <span className="utt-harmful-badge">⚠ 有害</span>}
                <span className="feed-session" title="点击跳转到会话">会话 {utt.session_id.slice(0, 8)}…</span>
              </div>
              <div className="feed-text" style={{ color: sevColor(utt) }}>{utt.text}</div>
            </div>
          ))}
        </div>
      )}

      {loading && <div className="loading">加载中...</div>}

      {hasMore && !loading && (
        <button className="upload-button" style={{ margin: '16px auto', display: 'block' }}
          onClick={() => setOffset(o => o + LIMIT)}>
          加载更多
        </button>
      )}
    </div>
  );
}

export default ReviewFeed;
