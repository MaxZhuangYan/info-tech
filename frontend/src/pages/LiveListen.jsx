import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';

function LiveListen() {
  const [activeSessions, setActiveSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedSession, setSelectedSession] = useState(null);
  const [listening, setListening] = useState(false);
  const [receivedBytes, setReceivedBytes] = useState(0);
  const [volume, setVolume] = useState(0);
  const [ended, setEnded] = useState(false);
  const navigate = useNavigate();

  const wsRef = useRef(null);
  const audioCtxRef = useRef(null);
  const nextPlayTimeRef = useRef(0);
  const analyserRef = useRef(null);
  const animFrameRef = useRef(null);
  const canvasRef = useRef(null);

  // Poll active sessions
  useEffect(() => {
    let timer;
    const poll = async () => {
      try {
        const res = await fetch('/ws/ingest/active');
        if (res.ok) {
          const data = await res.json();
          setActiveSessions(data.active || []);
        }
      } catch (e) {
        console.error('Failed to poll active sessions', e);
      } finally {
        setLoading(false);
      }
    };
    poll();
    timer = setInterval(poll, 3000);
    return () => clearInterval(timer);
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopListening();
    };
  }, []);

  const startListening = useCallback((sessionId) => {
    setSelectedSession(sessionId);
    setReceivedBytes(0);
    setEnded(false);
    setListening(true);

    // Create AudioContext
    const audioCtx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 16000 });
    audioCtxRef.current = audioCtx;
    nextPlayTimeRef.current = audioCtx.currentTime;

    // Analyser for volume meter
    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 256;
    analyser.connect(audioCtx.destination);
    analyserRef.current = analyser;

    // Connect WebSocket
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws/ingest/listen?session_id=${sessionId}`);
    ws.binaryType = 'arraybuffer';
    wsRef.current = ws;

    ws.onopen = () => {
      console.log('[Listen] WebSocket connected');
    };

    ws.onmessage = (event) => {
      if (typeof event.data === 'string') {
        // JSON message (e.g. session end)
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'end') {
            setEnded(true);
            setListening(false);
          }
        } catch (e) {
          console.warn('Invalid JSON from listen WS', e);
        }
        return;
      }

      // Binary PCM data: s16le, 16kHz, mono
      const arrayBuffer = event.data;
      setReceivedBytes(prev => prev + arrayBuffer.byteLength);

      const int16 = new Int16Array(arrayBuffer);
      const float32 = new Float32Array(int16.length);
      for (let i = 0; i < int16.length; i++) {
        float32[i] = int16[i] / 32768;
      }

      // Create audio buffer and schedule playback
      const buffer = audioCtx.createBuffer(1, float32.length, 16000);
      buffer.getChannelData(0).set(float32);

      const source = audioCtx.createBufferSource();
      source.buffer = buffer;
      source.connect(analyser);

      const now = audioCtx.currentTime;
      const startTime = Math.max(nextPlayTimeRef.current, now);
      source.start(startTime);
      nextPlayTimeRef.current = startTime + buffer.duration;

      // Update volume
      const dataArray = new Uint8Array(analyser.frequencyBinCount);
      analyser.getByteTimeDomainData(dataArray);
      let sum = 0;
      for (let i = 0; i < dataArray.length; i++) {
        const v = (dataArray[i] - 128) / 128;
        sum += v * v;
      }
      setVolume(Math.sqrt(sum / dataArray.length));
    };

    ws.onerror = (e) => {
      console.error('[Listen] WebSocket error', e);
    };

    ws.onclose = () => {
      console.log('[Listen] WebSocket closed');
      if (!ended) {
        setListening(false);
      }
    };

    // Start canvas animation
    drawWaveform();
  }, []);

  const stopListening = useCallback(() => {
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close();
      audioCtxRef.current = null;
    }
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    setListening(false);
    setSelectedSession(null);
    setVolume(0);
  }, []);

  const drawWaveform = useCallback(() => {
    const draw = () => {
      animFrameRef.current = requestAnimationFrame(draw);
      const canvas = canvasRef.current;
      const analyser = analyserRef.current;
      if (!canvas || !analyser) return;

      const ctx = canvas.getContext('2d');
      const width = canvas.width;
      const height = canvas.height;
      const dataArray = new Uint8Array(analyser.frequencyBinCount);
      analyser.getByteTimeDomainData(dataArray);

      ctx.fillStyle = '#f0f2f5';
      ctx.fillRect(0, 0, width, height);

      ctx.lineWidth = 2;
      ctx.strokeStyle = '#1890ff';
      ctx.beginPath();

      const sliceWidth = width / dataArray.length;
      let x = 0;
      for (let i = 0; i < dataArray.length; i++) {
        const v = dataArray[i] / 128.0;
        const y = (v * height) / 2;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
        x += sliceWidth;
      }
      ctx.lineTo(width, height / 2);
      ctx.stroke();
    };
    draw();
  }, []);

  const formatBytes = (bytes) => {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  };

  return (
    <div className="container">
      <div className="header">
        <h1>实时监听</h1>
        <p>监听硬件设备正在采集的音频</p>
      </div>

      <button className="back-button" onClick={() => navigate('/sessions')}>
        返回会话列表
      </button>

      <div className="live-layout">
        {/* 左侧：活跃设备列表 */}
        <div className="live-sidebar">
          <h3 className="live-section-title">活跃设备</h3>
          {loading ? (
            <div className="loading">加载中...</div>
          ) : activeSessions.length === 0 ? (
            <div className="live-empty">暂无设备在线录音</div>
          ) : (
            <div className="live-device-list">
              {activeSessions.map((s) => (
                <div
                  key={s.session_id}
                  className={`live-device-item ${selectedSession === s.session_id ? 'active' : ''}`}
                  onClick={() => !listening && startListening(s.session_id)}
                >
                  <div className="live-device-indicator" />
                  <div className="live-device-info">
                    <span className="live-device-id">{s.session_id.slice(0, 12)}...</span>
                    <span className="live-device-meta">
                      {s.chunks} 片 / {formatBytes(s.received_bytes)}
                    </span>
                    {s.listener_count > 0 && (
                      <span className="live-listener-count">{s.listener_count} 人在听</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 右侧：播放区 */}
        <div className="live-player">
          {!selectedSession && !ended && (
            <div className="live-placeholder">
              选择左侧活跃设备开始监听
            </div>
          )}

          {ended && (
            <div className="live-ended">
              <h3>会话已结束</h3>
              <p>共接收 {formatBytes(receivedBytes)} 音频数据</p>
              <button
                className="back-button"
                style={{ marginTop: 16 }}
                onClick={() => navigate(`/sessions/${selectedSession}`)}
              >
                查看会话详情
              </button>
              <button
                className="back-button"
                style={{ marginTop: 16, marginLeft: 12, backgroundColor: '#52c41a' }}
                onClick={() => { setEnded(false); setSelectedSession(null); }}
              >
                继续监听
              </button>
            </div>
          )}

          {selectedSession && !ended && (
            <div className="live-playing">
              <div className="live-status">
                <span className={`live-dot ${listening ? 'active' : ''}`} />
                <span>{listening ? '正在监听...' : '已断开'}</span>
              </div>

              <div className="live-session-info">
                <p>Session: {selectedSession}</p>
                <p>已接收: {formatBytes(receivedBytes)}</p>
              </div>

              {/* 波形图 */}
              <canvas
                ref={canvasRef}
                className="live-waveform"
                width={600}
                height={120}
              />

              {/* 音量条 */}
              <div className="live-volume-bar">
                <div
                  className="live-volume-fill"
                  style={{ width: `${Math.min(volume * 300, 100)}%` }}
                />
              </div>

              <button
                className="reset-button"
                onClick={stopListening}
                style={{ marginTop: 16 }}
              >
                停止监听
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default LiveListen;
