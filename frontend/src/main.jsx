import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import SessionsList from './pages/SessionsList'
import SessionDetail from './pages/SessionDetail'
import AudioUpload from './pages/AudioUpload'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Navigate to="/sessions" replace />} />
        <Route path="/sessions" element={<SessionsList />} />
        <Route path="/sessions/:id" element={<SessionDetail />} />
        <Route path="/upload" element={<AudioUpload />} />
      </Routes>
    </BrowserRouter>
  </React.StrictMode>,
)
