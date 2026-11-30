import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { SecurityGate } from './components/SecurityGate';
import { AuthProvider } from './context/AuthContext';
import { App } from './App';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <BrowserRouter>
    <SecurityGate>
      <AuthProvider>
        <App />
      </AuthProvider>
    </SecurityGate>
  </BrowserRouter>
);
