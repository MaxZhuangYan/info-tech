import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import SessionsList from './pages/SessionsList'
import SessionDetail from './pages/SessionDetail'
import AudioUpload from './pages/AudioUpload'
import LiveListen from './pages/LiveListen'
import DeviceManage from './pages/DeviceManage'
import ReviewFeed from './pages/ReviewFeed'
import Login from './pages/Login'
import Register from './pages/Register'
import './index.css'

// Check if user is logged in
function PrivateRoute({ children }) {
  const token = localStorage.getItem('access_token');
  return token ? children : <Navigate to="/login" replace />;
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/" element={<Navigate to="/sessions" replace />} />
        <Route path="/sessions" element={<PrivateRoute><SessionsList /></PrivateRoute>} />
        <Route path="/sessions/:id" element={<PrivateRoute><SessionDetail /></PrivateRoute>} />
        <Route path="/upload" element={<PrivateRoute><AudioUpload /></PrivateRoute>} />
        <Route path="/live" element={<PrivateRoute><LiveListen /></PrivateRoute>} />
        <Route path="/devices" element={<PrivateRoute><DeviceManage /></PrivateRoute>} />
        <Route path="/review" element={<PrivateRoute><ReviewFeed /></PrivateRoute>} />
      </Routes>
    </BrowserRouter>
  </React.StrictMode>,
)
