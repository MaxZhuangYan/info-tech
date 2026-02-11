import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { fetchSessions, formatDateTime, formatTime } from '../api/fetch';

function SessionsList() {
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const navigate = useNavigate();

  useEffect(() => {
    loadSessions();
  }, []);

  const loadSessions = async () => {
    try {
      setLoading(true);
      const data = await fetchSessions();
      setSessions(data);
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleSessionClick = (sessionId) => {
    navigate(`/sessions/${sessionId}`);
  };

  if (loading) {
    return (
      <div className="container">
        <div className="loading">加载中...</div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="container">
        <div className="error">错误: {error}</div>
      </div>
    );
  }

  return (
    <div className="container">
      <div className="header">
        <h1>会话列表</h1>
        <p>家庭情绪交互系统 - 录音会话管理</p>
      </div>

      <div className="action-buttons">
        <button
          className="upload-button-main"
          onClick={() => navigate('/upload')}
        >
          上传音频文件
        </button>
        <button
          className="upload-button-main live-button"
          onClick={() => navigate('/live')}
        >
          实时监听
        </button>
        <button
          className="upload-button-main device-button"
          onClick={() => navigate('/devices')}
        >
          设备管理
        </button>
        <button
          className="upload-button-main review-feed-button"
          onClick={() => navigate('/review')}
        >
          复盘流
        </button>
      </div>

      {sessions.length === 0 ? (
        <div className="empty">暂无会话记录</div>
      ) : (
        <div className="sessions-list">
          {sessions.map((session) => (
            <div
              key={session.session_id}
              className="session-item"
              onClick={() => handleSessionClick(session.session_id)}
            >
              <div className="session-header">
                <span className="session-id">
                  会话 ID: {session.session_id.slice(0, 8)}...
                </span>
                {session.harmful_count > 0 && (
                  <span className="harmful-badge">
                    {session.harmful_count} 条有害语句
                  </span>
                )}
              </div>
              <div className="session-meta">
                <span>设备: {session.device_id}</span>
                <span>开始: {formatDateTime(session.start_time)}</span>
                {session.duration_seconds && (
                  <span>时长: {formatTime(session.duration_seconds)}</span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default SessionsList;
