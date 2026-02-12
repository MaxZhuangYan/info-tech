import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { formatDateTime } from '../api/fetch';

const API = '/api/devices';

function getAuthHeaders() {
  const token = localStorage.getItem('access_token');
  return {
    'Content-Type': 'application/json',
    ...(token && { Authorization: `Bearer ${token}` }),
  };
}

function DeviceManage() {
  const [devices, setDevices] = useState([]);
  const [unclaimed, setUnclaimed] = useState([]);
  const [recordingDeviceIds, setRecordingDeviceIds] = useState(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [newDeviceId, setNewDeviceId] = useState('');
  const [newDeviceName, setNewDeviceName] = useState('');
  const [adding, setAdding] = useState(false);
  const [claiming, setClaiming] = useState(null); // device_id being claimed
  const [claimToken, setClaimToken] = useState(''); // shared token for claiming
  const [editingId, setEditingId] = useState(null);
  const [editName, setEditName] = useState('');
  const navigate = useNavigate();

  const loadDevices = async () => {
    try {
      const res = await fetch(API, { headers: getAuthHeaders() });
      if (!res.ok) throw new Error('获取设备列表失败');
      const data = await res.json();
      setDevices(data);
      setError(null);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const loadUnclaimed = async () => {
    try {
      const res = await fetch(`${API}/unclaimed`, { headers: getAuthHeaders() });
      if (res.ok) {
        const data = await res.json();
        // Only show devices not already in my list
        const myIds = new Set(devices.map(d => d.device_id));
        setUnclaimed(data.filter(d => !myIds.has(d.device_id)));
      }
    } catch (e) {}
  };

  const pollActive = async () => {
    try {
      const res = await fetch('/ws/ingest/active');
      if (res.ok) {
        const data = await res.json();
        const ids = new Set((data.active || []).map(s => s.device_id).filter(Boolean));
        setRecordingDeviceIds(ids);
      }
    } catch (e) {}
  };

  const pollAll = async () => {
    await Promise.all([loadDevices(), pollActive()]);
    // loadUnclaimed depends on devices state, call separately
    await loadUnclaimed();
  };

  useEffect(() => {
    pollAll();
    const timer = setInterval(pollAll, 5000);
    return () => clearInterval(timer);
  }, []);

  const handleClaim = async (deviceId) => {
    if (!claimToken.trim()) {
      setError('请先输入设备 Token（烧录时配置的 DEVICE_INGEST_TOKEN）');
      return;
    }
    setClaiming(deviceId);
    setError(null);
    try {
      const res = await fetch(API, {
        method: 'POST',
        headers: { ...getAuthHeaders(), 'X-Device-Token': claimToken.trim() },
        body: JSON.stringify({ device_id: deviceId, name: '' }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.detail || '认领失败');
      }
      await pollAll();
    } catch (e) {
      setError(e.message);
    } finally {
      setClaiming(null);
    }
  };

  const handleAdd = async (e) => {
    e.preventDefault();
    if (!newDeviceId.trim()) return;
    setAdding(true);
    setError(null);
    try {
      const res = await fetch(API, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ device_id: newDeviceId.trim(), name: newDeviceName.trim() }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.detail || '绑定失败');
      }
      setNewDeviceId('');
      setNewDeviceName('');
      await pollAll();
    } catch (e) {
      setError(e.message);
    } finally {
      setAdding(false);
    }
  };

  const handleDelete = async (deviceId) => {
    if (!window.confirm(`确定解绑设备 ${deviceId}？`)) return;
    try {
      const res = await fetch(`${API}/${deviceId}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });
      if (!res.ok) throw new Error('解绑失败');
      await pollAll();
    } catch (e) {
      setError(e.message);
    }
  };

  const handleEdit = async (deviceId) => {
    try {
      const res = await fetch(`${API}/${deviceId}`, {
        method: 'PATCH',
        headers: getAuthHeaders(),
        body: JSON.stringify({ name: editName }),
      });
      if (!res.ok) throw new Error('更新失败');
      setEditingId(null);
      await loadDevices();
    } catch (e) {
      setError(e.message);
    }
  };

  return (
    <div className="container">
      <div className="header">
        <h1>设备管理</h1>
        <p>绑定和管理你的 ESP32 设备</p>
      </div>

      <button className="back-button" onClick={() => navigate('/sessions')}>
        返回会话列表
      </button>

      {error && <div className="error-message">{error}</div>}

      {/* 待认领设备 */}
      {unclaimed.length > 0 && (
        <div className="device-unclaimed-card">
          <h3>
            <span className="device-unclaimed-badge">{unclaimed.length}</span>
            发现新设备
          </h3>
          <p className="device-unclaimed-hint">
            以下设备已自动接入，尚未归属任何用户。输入设备 Token 后点击「认领」绑定到你的账号。
          </p>
          <div className="device-claim-token-row">
            <input
              type="password"
              className="device-claim-token-input"
              placeholder="设备 Token（DEVICE_INGEST_TOKEN）"
              value={claimToken}
              onChange={(e) => setClaimToken(e.target.value)}
            />
          </div>
          <div className="device-list">
            {unclaimed.map((d) => (
              <div key={d.device_id} className="device-item device-item-unclaimed">
                <div className="device-status-dot-wrap">
                  <span className="device-status-dot online" />
                </div>
                <div className="device-main">
                  <div className="device-row-top">
                    <span className="device-name">{d.device_id}</span>
                  </div>
                  <div className="device-row-bottom">
                    <span className="device-online-text online">在线</span>
                    {d.last_seen && (
                      <span className="device-last-seen">发现于: {formatDateTime(d.last_seen)}</span>
                    )}
                  </div>
                </div>
                <div className="device-actions">
                  <button
                    className="device-claim-btn"
                    onClick={() => handleClaim(d.device_id)}
                    disabled={claiming === d.device_id}
                  >
                    {claiming === d.device_id ? '认领中...' : '认领'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 添加设备 */}
      <div className="device-add-card">
        <h3>手动绑定设备</h3>
        <form className="device-add-form" onSubmit={handleAdd}>
          <input
            type="text"
            placeholder="设备 ID（与硬件配置一致）"
            value={newDeviceId}
            onChange={(e) => setNewDeviceId(e.target.value)}
            required
          />
          <input
            type="text"
            placeholder='设备名称（可选，如"客厅设备"）'
            value={newDeviceName}
            onChange={(e) => setNewDeviceName(e.target.value)}
          />
          <button type="submit" className="upload-button" disabled={adding || !newDeviceId.trim()}>
            {adding ? '绑定中...' : '绑定设备'}
          </button>
        </form>
      </div>

      {/* 我的设备列表 */}
      <div className="device-list-card">
        <h3>已绑定设备</h3>
        {loading ? (
          <div className="loading">加载中...</div>
        ) : devices.length === 0 ? (
          <div className="empty">暂未绑定任何设备</div>
        ) : (
          <div className="device-list">
            {devices.map((d) => (
              <div key={d.device_id} className="device-item">
                <div className="device-status-dot-wrap">
                  <span className={`device-status-dot ${recordingDeviceIds.has(d.device_id) ? 'recording' : d.is_online ? 'online' : 'offline'}`} />
                </div>
                <div className="device-main">
                  <div className="device-row-top">
                    {editingId === d.device_id ? (
                      <div className="device-edit-row">
                        <input
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          autoFocus
                        />
                        <button className="device-save-btn" onClick={() => handleEdit(d.device_id)}>保存</button>
                        <button className="device-cancel-btn" onClick={() => setEditingId(null)}>取消</button>
                      </div>
                    ) : (
                      <>
                        <span className="device-name">{d.name || d.device_id}</span>
                        <span className="device-id-tag">{d.device_id}</span>
                      </>
                    )}
                  </div>
                  <div className="device-row-bottom">
                    <span className={`device-online-text ${recordingDeviceIds.has(d.device_id) ? 'recording' : d.is_online ? 'online' : ''}`}>
                      {recordingDeviceIds.has(d.device_id) ? '录音中' : d.is_online ? '在线' : '离线'}
                    </span>
                    {d.last_seen && (
                      <span className="device-last-seen">最后在线: {formatDateTime(d.last_seen)}</span>
                    )}
                    <span className="device-created">绑定于: {formatDateTime(d.created_at)}</span>
                  </div>
                </div>
                <div className="device-actions">
                  {editingId !== d.device_id && (
                    <button
                      className="device-edit-btn"
                      onClick={() => { setEditingId(d.device_id); setEditName(d.name); }}
                    >
                      编辑
                    </button>
                  )}
                  <button className="device-delete-btn" onClick={() => handleDelete(d.device_id)}>
                    解绑
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default DeviceManage;
