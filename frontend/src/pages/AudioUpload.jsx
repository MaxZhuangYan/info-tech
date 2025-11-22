import React, { useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';

function AudioUpload() {
  const [selectedFile, setSelectedFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState('');
  const [sessionId, setSessionId] = useState(null);
  const [error, setError] = useState(null);
  const fileInputRef = useRef(null);
  const navigate = useNavigate();

  const handleFileSelect = (event) => {
    const file = event.target.files[0];
    if (file) {
      // Validate file type
      if (!file.type.startsWith('audio/')) {
        setError('请选择音频文件 (WAV, MP3, 等)');
        return;
      }
      setSelectedFile(file);
      setError(null);
    }
  };

  const handleUpload = async () => {
    if (!selectedFile) {
      setError('请先选择文件');
      return;
    }

    setUploading(true);
    setProgress(0);
    setStatus('上传中...');
    setError(null);

    try {
      // Create form data
      const formData = new FormData();
      formData.append('file', selectedFile);
      formData.append('device_id', 'web_upload');

      // Get auth token from localStorage
      const token = localStorage.getItem('access_token');
      if (!token) {
        setError('请先登录');
        setUploading(false);
        return;
      }

      // Upload file
      const uploadResponse = await fetch('/api/audio/upload', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`
        },
        body: formData
      });

      if (!uploadResponse.ok) {
        throw new Error('上传失败');
      }

      const uploadData = await uploadResponse.json();
      const uploadedSessionId = uploadData.session_id;
      setSessionId(uploadedSessionId);
      setStatus('处理中...');
      setProgress(20);

      // Poll for progress
      const pollInterval = setInterval(async () => {
        try {
          const statusResponse = await fetch(`/api/audio/upload/status/${uploadedSessionId}`, {
            headers: {
              'Authorization': `Bearer ${token}`
            }
          });

          if (statusResponse.ok) {
            const statusData = await statusResponse.json();
            setProgress(statusData.progress || 0);
            setStatus(statusData.message || '处理中...');

            if (statusData.status === 'completed') {
              clearInterval(pollInterval);
              setUploading(false);
              setStatus(`完成！检测到 ${statusData.harmful_count} 条有害语句`);

              // Redirect to session detail after 2 seconds
              setTimeout(() => {
                navigate(`/sessions/${uploadedSessionId}`);
              }, 2000);
            } else if (statusData.status === 'error') {
              clearInterval(pollInterval);
              setUploading(false);
              setError(statusData.message);
            }
          }
        } catch (err) {
          console.error('Error polling status:', err);
        }
      }, 1000); // Poll every second

      // Stop polling after 5 minutes
      setTimeout(() => {
        clearInterval(pollInterval);
        if (uploading) {
          setError('处理超时');
          setUploading(false);
        }
      }, 5 * 60 * 1000);

    } catch (err) {
      setError(err.message || '上传失败');
      setUploading(false);
    }
  };

  const handleReset = () => {
    setSelectedFile(null);
    setUploading(false);
    setProgress(0);
    setStatus('');
    setSessionId(null);
    setError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  return (
    <div className="container">
      <div className="header">
        <h1>音频文件上传</h1>
        <p>上传音频文件进行语音识别和有害语检测</p>
      </div>

      <div className="upload-container">
        <div className="upload-section">
          <h2>选择音频文件</h2>

          <div className="file-input-wrapper">
            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*"
              onChange={handleFileSelect}
              disabled={uploading}
              className="file-input"
            />
          </div>

          {selectedFile && !uploading && (
            <div className="file-info">
              <p><strong>文件名：</strong>{selectedFile.name}</p>
              <p><strong>大小：</strong>{(selectedFile.size / 1024 / 1024).toFixed(2)} MB</p>
              <p><strong>类型：</strong>{selectedFile.type}</p>
            </div>
          )}

          {error && (
            <div className="error-message">
              {error}
            </div>
          )}

          <div className="button-group">
            <button
              onClick={handleUpload}
              disabled={!selectedFile || uploading}
              className="upload-button"
            >
              {uploading ? '处理中...' : '开始上传'}
            </button>

            {selectedFile && !uploading && (
              <button
                onClick={handleReset}
                className="reset-button"
              >
                重新选择
              </button>
            )}

            <button
              onClick={() => navigate('/sessions')}
              className="back-button"
            >
              返回列表
            </button>
          </div>
        </div>

        {uploading && (
          <div className="progress-section">
            <h3>处理进度</h3>
            <div className="progress-bar-container">
              <div
                className="progress-bar"
                style={{ width: `${progress}%` }}
              >
                {progress}%
              </div>
            </div>
            <p className="progress-status">{status}</p>
          </div>
        )}

        {sessionId && !uploading && (
          <div className="success-section">
            <h3>✅ 处理完成</h3>
            <p>{status}</p>
            <p>正在跳转到会话详情...</p>
          </div>
        )}

        <div className="upload-tips">
          <h3>📝 使用说明</h3>
          <ul>
            <li>支持的格式：WAV, MP3, M4A, AAC 等常见音频格式</li>
            <li>建议文件大小：小于 100MB</li>
            <li>音频要求：16kHz 采样率，单声道或立体声</li>
            <li>处理时间：根据文件大小，通常 1-3 分钟</li>
          </ul>
        </div>
      </div>
    </div>
  );
}

export default AudioUpload;
