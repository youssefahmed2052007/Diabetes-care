import { useEffect, useState } from 'react';
import { Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import Patient from './Patient.jsx';
import Doctor from './Doctor.jsx';
import { api } from './api.js';

const DOCTOR_SESSION = 'diabetes-care-doctor-session';
const PATIENT_SESSION = 'diabetes-care-patient-session';
export const readSession = (key) => { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; } };
export const saveSession = (key, value, remember) => { localStorage.removeItem(key); sessionStorage.removeItem(key); (remember ? localStorage : sessionStorage).setItem(key, JSON.stringify(value)); };
export const clearSessions = () => { localStorage.removeItem(DOCTOR_SESSION); localStorage.removeItem(PATIENT_SESSION); sessionStorage.removeItem(DOCTOR_SESSION); sessionStorage.removeItem(PATIENT_SESSION); };
export const sessionToken = (key) => readSession(key)?.token || (() => { try { return JSON.parse(sessionStorage.getItem(key) || 'null')?.token; } catch { return null; } })();

function DoctorAccess() {
  const [mode, setMode] = useState('login'); const [form, setForm] = useState({ name: '', email: '', password: '', phone: '', whatsapp: '' }); const [error, setError] = useState(''); const [remember, setRemember] = useState(true); const nav = useNavigate();
  useEffect(() => { const t = sessionToken(DOCTOR_SESSION); if (t) nav(`/d/${t}`, { replace: true }); }, [nav]);
  const submit = async (e) => { e.preventDefault(); setError(''); try { const d = mode === 'register' ? await api.post('/doctors', form) : await api.post('/auth/doctor', { email: form.email, password: form.password }); saveSession(DOCTOR_SESSION, { token: d.token }, remember); nav(`/d/${d.token}`); } catch (x) { setError(x.message); } };
  return <div className="center col start-card"><h1>بوابة الدكتور</h1><p className="muted">التخصص ثابت: باطنة وسكري</p><div className="row"><button className={'chip ' + (mode === 'login' ? 'on' : '')} onClick={() => setMode('login')}>تسجيل الدخول</button><button className={'chip ' + (mode === 'register' ? 'on' : '')} onClick={() => setMode('register')}>إنشاء حساب</button></div><form className="col" onSubmit={submit}>{mode === 'register' && <><input required placeholder="اسم الدكتور" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /><input required inputMode="numeric" pattern="[0-9]{11}" minLength="11" maxLength="11" placeholder="رقم الهاتف - 11 رقمًا" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value.replace(/\D/g, '').slice(0, 11) })} /><input inputMode="numeric" pattern="[0-9]{11}" minLength="11" maxLength="11" placeholder="رقم واتساب - 11 رقمًا (اختياري)" value={form.whatsapp} onChange={e => setForm({ ...form, whatsapp: e.target.value.replace(/\D/g, '').slice(0, 11) })} /></>}<input required type="email" placeholder="الإيميل" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} /><input required type="password" placeholder="الباسورد" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} /><label className="remember"><input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} /> تذكر الجلسة على هذا الجهاز</label><button className="btn" type="submit">{mode === 'register' ? 'إنشاء حساب الدكتور' : 'دخول الدكتور'}</button></form>{error && <p className="bad">{error}</p>}</div>;
}

function PatientAccess() {
  const [code, setCode] = useState(''); const [error, setError] = useState(''); const [remember, setRemember] = useState(true); const nav = useNavigate();
  useEffect(() => { const t = sessionToken(PATIENT_SESSION); if (t) nav(`/p/${t}`, { replace: true }); }, [nav]);
  const submit = async (e) => { e.preventDefault(); setError(''); try { const p = await api.post('/auth/patient', { code }); saveSession(PATIENT_SESSION, { token: p.token }, remember); nav(`/p/${p.token}`); } catch (x) { setError(x.message); } };
  return <div className="center col start-card"><h1>بوابة المريض</h1><p className="muted">اكتب كود المريض الذي أعطاك إياه الدكتور</p><form className="col" onSubmit={submit}><input required value={code} onChange={e => setCode(e.target.value)} placeholder="كود المريض" /><label className="remember"><input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} /> تذكر الجلسة على هذا الجهاز</label><button className="btn" type="submit">دخول المريض</button></form>{error && <p className="bad">{error}</p>}</div>;
}

export default function App() { return <Routes><Route path="/" element={<Navigate to="/doctor" replace />} /><Route path="/doctor" element={<DoctorAccess />} /><Route path="/patient" element={<PatientAccess />} /><Route path="/p/:token/*" element={<Patient />} /><Route path="/d/:token/*" element={<Doctor />} /><Route path="*" element={<Navigate to="/doctor" replace />} /></Routes>; }
