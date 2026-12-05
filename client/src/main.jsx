import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import './styles.css';

class AppErrorBoundary extends React.Component {
  constructor(props) { super(props); this.state = { error: null }; }
  static getDerivedStateFromError(error) { return { error }; }
  render() {
    if (this.state.error) return <div style={{ direction: 'rtl', padding: 32, fontFamily: 'Arial', color: '#7f1d1d' }}><h2>حصل خطأ في الصفحة</h2><p>لم تختفِ الصفحة. تفاصيل الخطأ:</p><pre style={{ whiteSpace: 'pre-wrap', background: '#fff1f2', padding: 16, borderRadius: 8 }}>{String(this.state.error?.message || this.state.error)}</pre><button onClick={() => window.location.reload()}>إعادة تحميل الصفحة</button></div>;
    return this.props.children;
  }
}

createRoot(document.getElementById('root')).render(<AppErrorBoundary><BrowserRouter><App /></BrowserRouter></AppErrorBoundary>);
