import dns from 'node:dns';
import net from 'node:net';
dns.setDefaultResultOrder('ipv4first');
net.setDefaultAutoSelectFamily(false);
import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import * as db from './data.js';
import { askAI } from './ai.js';

const app = express();
app.use(cors(), express.json());
// حماية بسيطة ضد تخمين الأكواد: 10 محاولات فاشلة كل 15 دقيقة
const fails = new Map();
const failKey = (req) => `${req.ip}:${req.path}`;
const blocked = (req) => { const r = fails.get(failKey(req)); return !!r && Date.now() < r.reset && r.n >= 10; };
const addFail = (req) => { const k = failKey(req), now = Date.now(), r = fails.get(k); fails.set(k, !r || now > r.reset ? { n: 1, reset: now + 15 * 60000 } : { n: r.n + 1, reset: r.reset }); };
const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const patient = asyncRoute(async (req, res, next) => { const p = await db.getPatientByToken(req.params.token); if (!p) return res.status(404).json({ error: 'كود أو جلسة المريض غير صحيحة' }); req.p = p; next(); });
const doctor = asyncRoute(async (req, res, next) => { const d = await db.getDoctor(req.params.token); if (!d) return res.status(404).json({ error: 'جلسة الدكتور غير صحيحة' }); req.d = d; next(); });
const doctorPatient = asyncRoute(async (req, res, next) => { const p = await db.getPatientById(req.params.id); if (!p || p.deletedAt || p.doctorContact?.email !== req.d.email) return res.status(404).json({ error: 'المريض غير موجود' }); req.dp = p; next(); });

app.get('/api/health', (req, res) => res.json({ ok: true }));
app.post('/api/doctors', asyncRoute(async (req, res) => { if (process.env.ALLOW_DOCTOR_SIGNUP === 'false') return res.status(403).json({ error: 'تسجيل الأطباء الجدد مغلق' }); res.status(201).json(await db.createDoctor(req.body)); }));
app.post('/api/auth/doctor', asyncRoute(async (req, res) => { if (blocked(req)) return res.status(429).json({ error: 'محاولات كثيرة، حاول بعد قليل' }); const d = await db.loginDoctor(req.body.email, req.body.password); if (!d) addFail(req); d ? res.json(d) : res.status(401).json({ error: 'الإيميل أو الباسورد غير صحيح' }); }));
app.post('/api/auth/patient', asyncRoute(async (req, res) => { if (blocked(req)) return res.status(429).json({ error: 'محاولات كثيرة، حاول بعد قليل' }); const p = await db.loginPatient(req.body.code); if (!p) addFail(req); p ? res.json(p) : res.status(401).json({ error: 'كود المريض غير صحيح' }); }));
app.get('/api/p/:token', patient, asyncRoute(async (req, res) => res.json(await db.fullView(req.p))));
app.put('/api/p/:token/save', patient, asyncRoute(async (req, res) => res.json(await db.fullView(await db.saveForPatient(req.p, req.body)))));
app.post('/api/p/:token/medications/:id/log', patient, asyncRoute(async (req, res) => res.json(await db.fullView(await db.logMedication(req.p, req.params.id, req.body.doseIndex, req.body.status, req.body.meal)))));
app.post('/api/p/:token/medications/:id/start-time', patient, asyncRoute(async (req, res) => { const value = /^\d{2}:\d{2}$/.test(req.body.startTime || '') ? req.body.startTime : null; if (!value) throw new Error('اختر وقتًا صحيحًا'); await db.setPatientMedicationTime(req.p.id, req.params.id, value); res.json(await db.fullView(await db.getPatientById(req.p.id))); }));
app.post('/api/p/:token/chat', patient, asyncRoute(async (req, res) => res.json({ reply: await askAI(req.body.message || '', req.p, req.body.history) })));

app.get('/api/d/:token', doctor, asyncRoute(async (req, res) => { const patients = await db.listPatients(req.d.id); const avgAdherence = patients.length ? Math.round(patients.reduce((s, x) => s + x.adherence, 0) / patients.length) : 0; res.json({ doctor: req.d, total: patients.length, needReview: patients.filter((x) => x.status !== 'مستقر').length, avgAdherence, patients }); }));
app.get('/api/d/:token/patients', doctor, asyncRoute(async (req, res) => res.json(await db.listPatients(req.d.id, req.query.search || ''))));
app.get('/api/d/:token/deleted-patients', doctor, asyncRoute(async (req, res) => res.json(await db.listDeletedPatients(req.d.id, req.query.search || ''))));
app.put('/api/d/:token/settings', doctor, asyncRoute(async (req, res) => res.json(await db.updateDoctor(req.params.token, req.body))));
app.put('/api/d/:token/password', doctor, asyncRoute(async (req, res) => res.json(await db.changeDoctorPassword(req.params.token, req.body.currentPassword, req.body.newPassword))));
app.get('/api/d/:token/patients/:id', doctor, doctorPatient, asyncRoute(async (req, res) => res.json(await db.fullView(req.dp))));
app.put('/api/d/:token/patients/:id/medications', doctor, doctorPatient, asyncRoute(async (req, res) => res.json(await db.fullView(await db.updateMedications(req.dp, req.body.medications || [])))));
app.put('/api/d/:token/patients/:id/target', doctor, doctorPatient, asyncRoute(async (req, res) => res.json(await db.fullView(await db.setGlucoseTarget(req.d.id, req.params.id, req.body.count, req.body.timings || [])))));
app.post('/api/d/:token/patients/:id/followed', doctor, doctorPatient, asyncRoute(async (req, res) => res.json(await db.fullView(await db.markFollowed(req.d.id, req.params.id)))));
app.post('/api/d/:token/patients/:id/notes', doctor, doctorPatient, asyncRoute(async (req, res) => res.json(await db.fullView(await db.addNote(req.dp, req.body.text)))));
app.post('/api/d/:token/patients', doctor, asyncRoute(async (req, res) => res.json(await db.createPatient({ ...req.body, doctorId: req.d.id }))));
app.delete('/api/d/:token/patients/:id', doctor, asyncRoute(async (req, res) => res.json(await db.softDeletePatient(req.d.id, req.params.id))));
app.post('/api/d/:token/deleted-patients/:id/restore', doctor, asyncRoute(async (req, res) => res.json(await db.restorePatient(req.d.id, req.params.id))));

app.use((err, req, res, next) => { console.error(err); const internal = err.sqlMessage || err.errno || (typeof err.code === 'string' && err.code.startsWith('ER_')); res.status(internal ? 500 : (err.status || 400)).json({ error: internal ? 'حدث خطأ في الخادم' : (err.message || 'حدث خطأ في الخادم') }); });
const port = process.env.PORT || 3001;
db.ensureSchema().then(() => app.listen(port, () => console.log(`API running at http://localhost:${port} | AI: ${process.env.AI_PROVIDER || ((process.env.GEMINI_API_KEY || process.env.AI_API_KEY) ? 'gemini' : 'mock')} | key: ${(process.env.GEMINI_API_KEY || process.env.AI_API_KEY) ? 'found' : 'MISSING'}`))).catch((err) => { console.error('Database initialization failed:', err); process.exit(1); });
