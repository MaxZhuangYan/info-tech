import React, { Suspense, lazy } from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import './index.css'

const SessionsList = lazy(() => import('./pages/SessionsList'))
const SessionDetail = lazy(() => import('./pages/SessionDetail'))
const AudioUpload = lazy(() => import('./pages/AudioUpload'))
const LiveListen = lazy(() => import('./pages/LiveListen'))
const DeviceManage = lazy(() => import('./pages/DeviceManage'))
const ReviewFeed = lazy(() => import('./pages/ReviewFeed'))
const Login = lazy(() => import('./pages/Login'))
const Register = lazy(() => import('./pages/Register'))

// Check if user is logged in
function PrivateRoute({ children }) {
  const token = localStorage.getItem('access_token');
  return token ? children : <Navigate to="/login" replace />;
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <Suspense fallback={<div className="container"><div className="loading">加载中...</div></div>}>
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
      </Suspense>
    </BrowserRouter>
  </React.StrictMode>,
)
