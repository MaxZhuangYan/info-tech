import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { fetchSessionDetail, formatDateTime, formatTime } from '../api/fetch';

function SessionDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    loadSessionDetail();
  }, [id]);

  const loadSessionDetail = async () => {
    try {
      setLoading(true);
      const data = await fetchSessionDetail(id);
      setSession(data);
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const getSpeakerLabel = (speaker) => {
    return speaker === 'A' ? '家长' : '孩子';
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
        <button className="back-button" onClick={() => navigate('/sessions')}>
          返回列表
        </button>
        <div className="error">错误: {error}</div>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="container">
        <div className="empty">会话未找到</div>
      </div>
    );
  }

  return (
    <div className="container">
      <button className="back-button" onClick={() => navigate('/sessions')}>
        ← 返回列表
      </button>

      <div className="detail-container">
        <h1>会话详情</h1>

        <div className="session-info">
          <div className="info-row">
            <span className="info-label">会话 ID:</span>
            <span>{session.session_id}</span>
          </div>
          <div className="info-row">
            <span className="info-label">设备 ID:</span>
            <span>{session.device_id}</span>
          </div>
          <div className="info-row">
            <span className="info-label">开始时间:</span>
            <span>{formatDateTime(session.start_time)}</span>
          </div>
          {session.end_time && (
            <div className="info-row">
              <span className="info-label">结束时间:</span>
              <span>{formatDateTime(session.end_time)}</span>
            </div>
          )}
          {session.duration_seconds && (
            <div className="info-row">
              <span className="info-label">时长:</span>
              <span>{formatTime(session.duration_seconds)}</span>
            </div>
          )}
          <div className="info-row">
            <span className="info-label">有害语句数量:</span>
            <span style={{ color: session.harmful_count > 0 ? '#cf1322' : '#52c41a' }}>
              {session.harmful_count}
            </span>
          </div>
        </div>

        <div className="utterances-list">
          <h2 className="utterances-title">对话内容</h2>

          {!session.utterances || session.utterances.length === 0 ? (
            <div className="empty">暂无对话记录</div>
          ) : (
            session.utterances.map((utterance) => (
              <div
                key={utterance.id}
                className={`utterance speaker-${utterance.speaker}${
                  utterance.harmful_flag ? ' harmful' : ''
                }`}
              >
                <div className="utterance-time">
                  [{formatTime(utterance.start)}]
                </div>
                <div className="utterance-content">
                  <div className="utterance-speaker">
                    {getSpeakerLabel(utterance.speaker)}
                    {utterance.speaker}
                    {utterance.harmful_flag && ' ⚠️'}
                  </div>
                  <div className="utterance-text">{utterance.text}</div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

export default SessionDetail;
