import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';

function LiveListen() {
  const [devices, setDevices] = useState([]);
  const [activeDeviceIds, setActiveDeviceIds] = useState(new Set());
  const [selectedDevice, setSelectedDevice] = useState(null);
  const [listening, setListening] = useState(false);
  const [receivedBytes, setReceivedBytes] = useState(0);
  const [volume, setVolume] = useState(0);
  const [status, setStatus] = useState('idle'); // idle | connecting | live | waiting
  const navigate = useNavigate();

  const wsRef = useRef(null);
  const audioCtxRef = useRef(null);
  const nextPlayTimeRef = useRef(0);
  const analyserRef = useRef(null);
  const animFrameRef = useRef(null);
  const canvasRef = useRef(null);
  const selectedDeviceRef = useRef(null);

  // Fetch user's bound devices
  const loadDevices = useCallback(async () => {
    try {
      const token = localStorage.getItem('access_token');
      const res = await fetch('/api/devices', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setDevices(data);
      }
    } catch (e) {
      console.error('Failed to load devices', e);
    }
  }, []);

  // Poll active sessions to know which devices are currently streaming
  const pollActive = useCallback(async () => {
    try {
      const res = await fetch('/ws/ingest/active');
      if (res.ok) {
        const data = await res.json();
        const ids = new Set((data.active || []).map(s => s.device_id).filter(Boolean));
        setActiveDeviceIds(ids);
      }
    } catch (e) {
      console.error('Failed to poll active', e);
    }
  }, []);

  useEffect(() => {
    loadDevices();
    pollActive();
    const timer = setInterval(pollActive, 3000);
    return () => clearInterval(timer);
  }, [loadDevices, pollActive]);

  // Cleanup on unmount
  useEffect(() => {
    return () => stopListening();
  }, []);

  const connectToDevice = useCallback((deviceId) => {
    // Close existing connection
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close();
      audioCtxRef.current = null;
    }

    selectedDeviceRef.current = deviceId;
    setSelectedDevice(deviceId);
    setReceivedBytes(0);
    setListening(true);
    setStatus('connecting');

    // Create AudioContext
    const audioCtx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 16000 });
    audioCtxRef.current = audioCtx;
    nextPlayTimeRef.current = audioCtx.currentTime;

    // Analyser for waveform
    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 256;
    analyser.connect(audioCtx.destination);
    analyserRef.current = analyser;

    // Connect device-level WebSocket
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws/ingest/device-listen?device_id=${deviceId}`);
    ws.binaryType = 'arraybuffer';
    wsRef.current = ws;

    ws.onopen = () => {
      setStatus('waiting');
    };

    ws.onmessage = (event) => {
      if (typeof event.data === 'string') {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'boundary') {
            // Session ended but device connection stays - reset playback state
            nextPlayTimeRef.current = audioCtxRef.current ? audioCtxRef.current.currentTime : 0;
            setStatus('waiting');
          }
        } catch (e) {}
        return;
      }

      // Binary PCM data
      const arrayBuffer = event.data;
      setReceivedBytes(prev => prev + arrayBuffer.byteLength);
      setStatus('live');

      const int16 = new Int16Array(arrayBuffer);
      const float32 = new Float32Array(int16.length);
      for (let i = 0; i < int16.length; i++) {
        float32[i] = int16[i] / 32768;
      }

      const ctx = audioCtxRef.current;
      if (!ctx) return;

      const buffer = ctx.createBuffer(1, float32.length, 16000);
      buffer.getChannelData(0).set(float32);

      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(analyserRef.current);

      const now = ctx.currentTime;
      const startTime = Math.max(nextPlayTimeRef.current, now);
      source.start(startTime);
      nextPlayTimeRef.current = startTime + buffer.duration;

      // Volume
      const dataArray = new Uint8Array(analyserRef.current.frequencyBinCount);
      analyserRef.current.getByteTimeDomainData(dataArray);
      let sum = 0;
      for (let i = 0; i < dataArray.length; i++) {
        const v = (dataArray[i] - 128) / 128;
        sum += v * v;
      }
      setVolume(Math.sqrt(sum / dataArray.length));
    };

    ws.onerror = () => setStatus('waiting');

    ws.onclose = () => {
      setListening(false);
      setStatus('idle');
    };

    // Start waveform animation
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
    setSelectedDevice(null);
    setVolume(0);
    setStatus('idle');
  }, []);

  const drawWaveform = useCallback(() => {
    if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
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

      ctx.fillStyle = '#0a0a0a';
      ctx.fillRect(0, 0, width, height);

      ctx.lineWidth = 2;
      ctx.strokeStyle = status === 'live' ? '#00ff88' : '#334';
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
  }, [status]);

  const formatBytes = (bytes) => {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  };

  const statusLabel = {
    idle: '',
    connecting: '连接中...',
    waiting: '等待设备录音...',
    live: '正在收音',
  };

  return (
    <div className="container">
      <div className="header">
        <h1>实时监听</h1>
        <p>持续接收设备采集的音频</p>
      </div>

      <button className="back-button" onClick={() => navigate('/sessions')}>
        返回会话列表
      </button>

      <div className="live-layout">
        {/* 左侧：设备列表 */}
        <div className="live-sidebar">
          <h3 className="live-section-title">我的设备</h3>
          {devices.length === 0 ? (
            <div className="live-empty">
              暂无绑定设备<br />
              <button
                className="back-button"
                style={{ marginTop: 12, fontSize: 13 }}
                onClick={() => navigate('/devices')}
              >
                去绑定设备
              </button>
            </div>
          ) : (
            <div className="live-device-list">
              {devices.map((d) => {
                const isActive = activeDeviceIds.has(d.device_id);
                const isSelected = selectedDevice === d.device_id;
                return (
                  <div
                    key={d.device_id}
                    className={`live-device-item ${isSelected ? 'active' : ''}`}
                    onClick={() => {
                      if (isSelected && listening) {
                        stopListening();
                      } else {
                        connectToDevice(d.device_id);
                      }
                    }}
                  >
                    <div
                      className="live-device-indicator"
                      style={{ backgroundColor: isActive ? '#00ff88' : (d.is_online ? '#faad14' : '#555') }}
                    />
                    <div className="live-device-info">
                      <span className="live-device-id">{d.name || d.device_id}</span>
                      <span className="live-device-meta">
                        {isActive ? '录音中' : (d.is_online ? '在线' : '离线')}
                      </span>
                    </div>
                    {isSelected && listening && (
                      <span style={{ fontSize: 11, color: '#aaa', marginLeft: 'auto' }}>点击停止</span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* 右侧：播放区 */}
        <div className="live-player">
          {!selectedDevice ? (
            <div className="live-placeholder">
              选择左侧设备开始持续监听<br />
              <span style={{ fontSize: 13, color: '#888', marginTop: 8, display: 'block' }}>
                设备录音时自动收音，不录音时等待
              </span>
            </div>
          ) : (
            <div className="live-playing">
              <div className="live-status">
                <span className={`live-dot ${status === 'live' ? 'active' : ''}`}
                  style={{ backgroundColor: status === 'live' ? '#00ff88' : status === 'waiting' ? '#faad14' : '#555' }}
                />
                <span style={{ color: status === 'live' ? '#00ff88' : '#aaa' }}>
                  {statusLabel[status]}
                </span>
              </div>

              <div className="live-session-info">
                <p>设备: {devices.find(d => d.device_id === selectedDevice)?.name || selectedDevice}</p>
                <p>已接收: {formatBytes(receivedBytes)}</p>
              </div>

              <canvas
                ref={canvasRef}
                className="live-waveform"
                width={600}
                height={120}
              />

              <div className="live-volume-bar">
                <div
                  className="live-volume-fill"
                  style={{
                    width: `${Math.min(volume * 300, 100)}%`,
                    backgroundColor: status === 'live' ? '#00ff88' : '#334'
                  }}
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
