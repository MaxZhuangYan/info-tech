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
  const [recordingDeviceIds, setRecordingDeviceIds] = useState(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [newDeviceId, setNewDeviceId] = useState('');
  const [newDeviceName, setNewDeviceName] = useState('');
  const [adding, setAdding] = useState(false);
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

  // 轮询活跃会话，获取正在录音的设备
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

  // 合并轮询：同时刷新设备列表（is_online）+ 活跃会话（recording）
  const pollAll = async () => {
    await Promise.all([loadDevices(), pollActive()]);
  };

  useEffect(() => {
    pollAll();
    const timer = setInterval(pollAll, 5000);
    return () => clearInterval(timer);
  }, []);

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
      await loadDevices();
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
      await loadDevices();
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

      {/* 添加设备 */}
      <div className="device-add-card">
        <h3>绑定新设备</h3>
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

      {/* 设备列表 */}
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
