import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';

const pool = mysql.createPool({ host: process.env.DB_HOST || '127.0.0.1', port: Number(process.env.DB_PORT || 3306), database: process.env.DB_NAME || 'glucose_care', user: process.env.DB_USER || 'root', password: process.env.DB_PASSWORD || '', waitForConnections: true, connectionLimit: 10, dateStrings: true });
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const validName = (value) => /^[\p{L}\p{M}\s]+$/u.test(String(value || '').trim());
const validPhone = (value) => !value || /^\d{11}$/.test(String(value));
const clamp = (n, min, max) => Math.max(min, Math.min(max, Number(n) || min));
const avg = (a) => a.length ? Math.round(a.reduce((s, x) => s + Number(x), 0) / a.length) : 0;
export const GLUCOSE_LOW = 70, GLUCOSE_HIGH = 170; // أقل من 70 أو أكتر من 170 = يحتاج متابعة
const shiftDate = (base, offset) => { const x = new Date(`${base}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + offset); return x.toISOString().slice(0, 10); };
const nowCairo = () => new Date().toLocaleString('sv-SE', { timeZone: 'Africa/Cairo' });
const randomId = (bytes = 6) => crypto.randomBytes(bytes).toString('hex');
const escLike = (value) => `%${String(value || '').replace(/[\\%_]/g, '\\$&')}%`;

export async function ensureSchema() {
  const alters = [
    "ALTER TABLE patients ADD COLUMN access_code VARCHAR(40) DEFAULT NULL",
    "ALTER TABLE patients ADD COLUMN glucose_target_per_day TINYINT NOT NULL DEFAULT 1",
    "ALTER TABLE patients ADD COLUMN glucose_schedule TEXT NULL",
    "ALTER TABLE patients ADD COLUMN followup_status VARCHAR(20) NOT NULL DEFAULT 'open'",
    "ALTER TABLE patients ADD COLUMN last_reviewed_at DATETIME NULL",
    "ALTER TABLE glucose_readings ADD COLUMN scheduled_timing VARCHAR(40) DEFAULT NULL",
    "ALTER TABLE medications ADD COLUMN dose_amount DECIMAL(8,2) NULL",
    "ALTER TABLE medications ADD COLUMN dose_unit VARCHAR(30) DEFAULT 'جرعة'",
    "ALTER TABLE medications ADD COLUMN dose_timings TEXT NULL",
    "ALTER TABLE medication_logs ADD COLUMN meal_text VARCHAR(200) DEFAULT ''",
    "ALTER TABLE patients ADD COLUMN last_seen_at DATETIME NULL",
    "ALTER TABLE patients ADD COLUMN deleted_at DATETIME NULL",
    "ALTER TABLE glucose_readings ADD COLUMN reading_slot TINYINT NOT NULL DEFAULT 1",
    "ALTER TABLE medications ADD COLUMN meal_timing VARCHAR(40) NOT NULL DEFAULT 'لا يوجد'",
    "ALTER TABLE medications ADD COLUMN patient_start_time TIME NULL",
    "ALTER TABLE medication_logs ADD COLUMN dose_index TINYINT NOT NULL DEFAULT 1"
  ];
  for (const sql of alters) { try { await pool.query(sql); } catch (e) { if (!/duplicate column|already exists/i.test(e.message)) console.warn('Schema migration:', e.message); } }
  try { await pool.query(`CREATE TABLE IF NOT EXISTS doctor_notes (id INT AUTO_INCREMENT PRIMARY KEY, patient_id INT NOT NULL, note_text TEXT NOT NULL, created_at DATETIME NOT NULL, CONSTRAINT fk_notes_patient FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE) ENGINE=InnoDB`); } catch (e) { console.warn('Notes table migration:', e.message); }
  try { await pool.query('ALTER TABLE medication_logs DROP INDEX unique_medication_day'); } catch {}
  try { await pool.query('ALTER TABLE medication_logs ADD UNIQUE KEY unique_medication_dose_day (medication_id, logged_date, dose_index)'); } catch {}
  try { await pool.query('UPDATE patients SET access_code=CONCAT("OLD-", id) WHERE access_code IS NULL'); } catch {}
  try { await pool.query('DELETE FROM patients WHERE deleted_at IS NOT NULL AND deleted_at < DATE_SUB(NOW(), INTERVAL 1 MONTH)'); } catch {}
}

async function readings(id) { const [r] = await pool.query(`SELECT DATE_FORMAT(measured_at,'%Y-%m-%d') date, DATE_FORMAT(measured_at,'%Y-%m-%d %H:%i') measuredAt, value, meal, reading_type type, scheduled_timing scheduledTiming, reading_slot slot FROM glucose_readings WHERE patient_id=? ORDER BY measured_at`, [id]); return r.map(x => ({ ...x, value: Number(x.value), slot: Number(x.slot) })); }
async function activity(id) { const [r] = await pool.query(`SELECT activity_date date,minutes,activity_level activityLevel FROM exercise_logs WHERE patient_id=? ORDER BY activity_date`, [id]); return r.map(x => ({ ...x, minutes: Number(x.minutes) })); }
function parseJson(value, fallback = []) { try { return value ? JSON.parse(value) : fallback; } catch { return fallback; } }
function scheduleTimes(startTime, frequency) {
  if (!startTime) return [];
  const [h, m] = String(startTime).slice(0, 5).split(':').map(Number); const base = h * 60 + m; const gap = 1440 / clamp(frequency, 1, 5);
  return Array.from({ length: clamp(frequency, 1, 5) }, (_, i) => { const total = Math.round((base + i * gap) % 1440); return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`; });
}
async function medicationDefinitions(id) { const [r] = await pool.query(`SELECT id,medication_name name,dose,dose_amount doseAmount,dose_unit doseUnit,dose_timings doseTimings,frequency_per_day frequencyPerDay,meal_timing mealTiming, DATE_FORMAT(created_at,'%Y-%m-%d') createdDate, TIME_FORMAT(patient_start_time,'%H:%i') patientStartTime FROM medications WHERE patient_id=? AND active=1 ORDER BY id`, [id]); return r.map(x => ({ ...x, frequencyPerDay: clamp(x.frequencyPerDay, 1, 5), doseAmount: x.doseAmount == null ? '' : Number(x.doseAmount), doseTimings: parseJson(x.doseTimings, Array.from({ length: clamp(x.frequencyPerDay, 1, 5) }, () => x.mealTiming || 'لا يوجد')), scheduleTimes: scheduleTimes(x.patientStartTime, x.frequencyPerDay) })); }
async function medicationLogs(id) { const [r] = await pool.query(`SELECT medication_id medicationId,status,dose_index doseIndex,meal_text meal,DATE_FORMAT(logged_date,'%Y-%m-%d') date FROM medication_logs WHERE patient_id=? ORDER BY logged_date DESC,dose_index`, [id]); return r.map(x => ({ ...x, medicationId: Number(x.medicationId), doseIndex: Number(x.doseIndex) })); }
async function meds(id) { const [r] = await pool.query(`SELECT DATE_FORMAT(logged_date,'%Y-%m-%d') date,status='taken' taken FROM medication_logs WHERE patient_id=? ORDER BY logged_date`, [id]); return r.map(x => ({ ...x, taken: Boolean(x.taken) })); }
async function notes(id) { const [r] = await pool.query(`SELECT DATE_FORMAT(created_at,'%Y-%m-%d') date,note_text text FROM doctor_notes WHERE patient_id=? ORDER BY created_at DESC`, [id]); return r; }

export async function stats(p, days) {
  // الفترة بالأيام الفعلية (مش آخر N سجل)
  const since = shiftDate(today(), -(days - 1)), prevSince = shiftDate(since, -days);
  const all = p.readings || [];
  const r = all.filter(x => x.date >= since), prev = all.filter(x => x.date >= prevSince && x.date < since), vals = r.map(x => x.value);
  const m = (p.meds || []).filter(x => x.date >= since), taken = m.filter(x => x.taken).length;
  // الجرعات المطلوبة في الأيام اللي فاتت (من غير النهارده) بتتحسب فايتة لو ماتسجلتش
  const yesterday = shiftDate(today(), -1); let expectedPast = 0;
  for (const med of p.medications || []) { const from = med.createdDate && med.createdDate > since ? med.createdDate : since; if (from <= yesterday) expectedPast += clamp(med.frequencyPerDay, 1, 5) * (Math.round((new Date(`${yesterday}T12:00:00Z`) - new Date(`${from}T12:00:00Z`)) / 864e5) + 1); }
  const total = Math.max(m.length, expectedPast + m.filter(x => x.date === today()).length);
  const max = r.length ? r.reduce((a, b) => b.value > a.value ? b : a) : null, min = r.length ? r.reduce((a, b) => b.value < a.value ? b : a) : null;
  return { days, readingsCount: r.length, avg: avg(vals), prevAvg: avg(prev.map(x => x.value)), max, min, adherence: total ? Math.min(100, Math.round(taken / total * 100)) : 0, taken, total, activityAvg: avg((p.activity || []).filter(x => x.date >= since).map(x => x.minutes)) };
}
export async function statusOf(p) {
  if (!p.readings?.length) return 'بيانات غير كافية';
  // بنبص على آخر 7 أيام بس، عشان قراءة قديمة ماتفضلش تعلّم المريض للأبد
  const since = shiftDate(today(), -6), recent = p.readings.filter(x => x.date >= since);
  const abnormal = recent.filter(x => Number(x.value) < GLUCOSE_LOW || Number(x.value) > GLUCOSE_HIGH);
  if (abnormal.length) {
    const latest = abnormal.at(-1)?.measuredAt || '';
    if (p.followupStatus === 'followed' && p.lastReviewedAt && String(p.lastReviewedAt) >= String(latest)) return 'تمت المتابعة معه';
    return 'يحتاج متابعة';
  }
  const s = await stats(p, 7);
  if (!s.readingsCount) return 'بيانات غير كافية';
  return s.avg >= GLUCOSE_LOW && s.avg <= GLUCOSE_HIGH ? 'مستقر' : 'يحتاج متابعة';
}

export async function getDoctor(token) { const [r] = await pool.query('SELECT id,token,full_name name,email,phone,whatsapp,specialization FROM doctors WHERE token=?', [token]); return r[0] || null; }
export async function createDoctor({ name, email, password, phone, whatsapp }) { if (!name?.trim() || !/^\S+@\S+\.\S+$/.test(String(email || ''))) throw new Error('الاسم والإيميل الصحيح مطلوبان'); if (!password || String(password).length < 6) throw new Error('كلمة المرور يجب أن تكون 6 أحرف على الأقل'); if (!validPhone(phone) || !validPhone(whatsapp)) throw new Error('رقم الهاتف وواتساب يجب أن يكونا 11 رقمًا بالضبط'); const token = `dr-${randomId(12)}`; const hash = await bcrypt.hash(password, 10); const [r] = await pool.query('INSERT INTO doctors(token,full_name,email,password_hash,phone,whatsapp,specialization) VALUES(?,?,?,?,?,?,?)', [token, name, email, hash, phone || '', whatsapp || '', 'باطنة وسكري']); return { id: r.insertId, token, name, email, phone: phone || '', whatsapp: whatsapp || '', specialization: 'باطنة وسكري' }; }
export async function loginDoctor(email, password) { const [r] = await pool.query('SELECT id,token,full_name name,email,password_hash,phone,whatsapp,specialization FROM doctors WHERE email=?', [email]); if (!r[0] || !(await bcrypt.compare(password, r[0].password_hash))) return null; delete r[0].password_hash; return r[0]; }

export async function loginPatient(code) {
  const clean = String(code || '').trim(); if (!clean) return null;
  const done = async (p) => { await pool.query('UPDATE patients SET last_seen_at=NOW() WHERE id=?', [p.id]); delete p.password_hash; return p; };
  const [r] = await pool.query('SELECT id,token,full_name name,password_hash FROM patients WHERE access_code=? AND deleted_at IS NULL', [clean]);
  for (const p of r) if (await bcrypt.compare(clean, p.password_hash)) return done(p);
  // مرضى قدامى اتسجلوا قبل ما يتحفظ الكود
  const [old] = await pool.query("SELECT id,token,full_name name,password_hash FROM patients WHERE access_code LIKE 'OLD-%' AND deleted_at IS NULL");
  for (const p of old) if (await bcrypt.compare(clean, p.password_hash)) return done(p);
  return null;
}
export async function getPatientById(id) { const [r] = await pool.query(`SELECT p.id,p.token,p.access_code accessCode,p.full_name name,p.age,p.diabetes_type diabetesType,p.activity_level activityLevel,p.glucose_target_per_day glucoseTargetPerDay,p.glucose_schedule glucoseSchedule,p.followup_status followupStatus,p.last_reviewed_at lastReviewedAt,p.last_seen_at lastSeenAt,p.deleted_at deletedAt,d.full_name doctorName,d.email doctorEmail,d.phone doctorPhone,d.whatsapp doctorWhatsapp FROM patients p JOIN doctors d ON d.id=p.doctor_id WHERE p.id=?`, [id]); if (!r[0]) return null; const [medList, logList, readList, actList, medsList, noteList] = await Promise.all([medicationDefinitions(id), medicationLogs(id), readings(id), activity(id), meds(id), notes(id)]); const p = { ...r[0], id: Number(r[0].id), age: Number(r[0].age), glucoseTargetPerDay: clamp(r[0].glucoseTargetPerDay, 1, 5), glucoseSchedule: parseJson(r[0].glucoseSchedule, []), followupStatus: r[0].followupStatus || 'open', lastReviewedAt: r[0].lastReviewedAt, doctorContact: { name: r[0].doctorName, email: r[0].doctorEmail, phone: r[0].doctorPhone, whatsapp: r[0].doctorWhatsapp }, activityMinutes: 0, medications: medList, medicationLogs: logList, readings: readList, activity: actList, meds: medsList, notes: noteList }; p.activityMinutes = p.activity.at(-1)?.minutes || 0; return p; }
export async function getPatientByToken(token) { const [r] = await pool.query('SELECT id FROM patients WHERE token=? AND deleted_at IS NULL', [token]); if (!r[0]) return null; await pool.query('UPDATE patients SET last_seen_at=NOW() WHERE id=?', [r[0].id]); return getPatientById(r[0].id); }
export async function fullView(p) { return { ...p, stats7: await stats(p, 7), stats30: await stats(p, 30), status: await statusOf(p) }; }

function patientNameOrThrow(name) { if (!name?.trim() || !validName(name)) throw new Error('اسم المريض يجب أن يحتوي على حروف ومسافات فقط'); }
export async function createPatient({ name, age, diabetesType, doctorId, glucoseTargetPerDay }) { patientNameOrThrow(name); if (!age || Number(age) <= 0 || !diabetesType) throw new Error('بيانات المريض الأساسية مطلوبة'); const token = `p-${randomId(12)}`; const code = `PT-${randomId(4).toUpperCase()}`; const hash = await bcrypt.hash(code, 10); const target = clamp(glucoseTargetPerDay, 1, 5); const schedule = JSON.stringify(Array.from({ length: target }, () => '')); const [r] = await pool.query('INSERT INTO patients(doctor_id,token,password_hash,access_code,full_name,age,diabetes_type,glucose_target_per_day,glucose_schedule) VALUES(?,?,?,?,?,?,?,?,?)', [doctorId, token, hash, code, name.trim(), Number(age), diabetesType, target, schedule]); const p = await getPatientById(r.insertId); return { ...p, patientCode: code }; }
export async function saveForPatient(p, { profile = {}, reading, readings: incomingReadings = [] }) { patientNameOrThrow(profile.name); if (!profile.age || Number(profile.age) <= 0 || !profile.diabetesType || !profile.activityLevel || profile.activityMinutes === '' || profile.activityMinutes === undefined || !Array.isArray(incomingReadings) && !reading) throw new Error('يجب إدخال كل بيانات المريض والقراءات المطلوبة'); const rows = incomingReadings.length ? incomingReadings : (reading ? [reading] : []); if (rows.some(x => x.value === '' || x.value === undefined || !x.type || (x.type !== 'صائم' && !String(x.meal || '').trim()))) throw new Error('أكمل كل بيانات قراءات السكر'); const conn = await pool.getConnection(); try { await conn.beginTransaction(); await conn.query('UPDATE patients SET full_name=?,age=?,diabetes_type=?,activity_level=? WHERE id=?', [profile.name.trim(), Number(profile.age), profile.diabetesType, profile.activityLevel, p.id]); for (const item of rows) { const slot = clamp(item.slot, 1, 5), meal = item.type === 'صائم' ? 'بدون' : String(item.meal || '').trim(); const [old] = await conn.query('SELECT id FROM glucose_readings WHERE patient_id=? AND reading_slot=? AND DATE(measured_at)=?', [p.id, slot, today()]); if (old[0]) await conn.query('UPDATE glucose_readings SET value=?,reading_type=?,meal=?,scheduled_timing=?,measured_at=? WHERE id=?', [Number(item.value), item.type, meal, item.scheduledTiming || '', nowCairo(), old[0].id]); else await conn.query('INSERT INTO glucose_readings(patient_id,value,reading_type,meal,scheduled_timing,reading_slot,measured_at) VALUES(?,?,?,?,?,?,?)', [p.id, Number(item.value), item.type, meal, item.scheduledTiming || '', slot, nowCairo()]); } await conn.query('INSERT INTO exercise_logs(patient_id,activity_level,minutes,activity_date) VALUES(?,?,?,?) ON DUPLICATE KEY UPDATE minutes=VALUES(minutes),activity_level=VALUES(activity_level)', [p.id, profile.activityLevel, Number(profile.activityMinutes), today()]); await conn.commit(); } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); } return getPatientById(p.id); }
export async function logMedication(p, medicationId, doseIndex, status, meal = '') { const [r] = await pool.query('SELECT id,frequency_per_day f FROM medications WHERE id=? AND patient_id=? AND active=1', [medicationId, p.id]); if (!r[0]) throw new Error('الدواء غير موجود'); const idx = clamp(doseIndex, 1, 5); if (idx > clamp(r[0].f, 1, 5)) throw new Error('رقم الجرعة غير صحيح'); await pool.query(`INSERT INTO medication_logs(medication_id,patient_id,status,dose_index,meal_text,logged_date) VALUES(?,?,?,?,?,?) ON DUPLICATE KEY UPDATE status=VALUES(status),meal_text=VALUES(meal_text),logged_at=NOW()`, [medicationId, p.id, status === 'missed' ? 'missed' : 'taken', idx, String(meal || '').trim(), today()]); return getPatientById(p.id); }
export async function addNote(p, text) { if (!text?.trim()) throw new Error('الملاحظة مطلوبة'); await pool.query('INSERT INTO doctor_notes(patient_id,note_text,created_at) VALUES(?,?,NOW())', [p.id, text.trim()]); return getPatientById(p.id); }
export async function updateMedications(p, medications) {
  // تحديث الأدوية الموجودة بدل مسحها وإعادة إنشائها، عشان وقت المريض وسجل الجرعات مايضيعوش
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [existing] = await conn.query('SELECT id FROM medications WHERE patient_id=?', [p.id]);
    const owned = new Set(existing.map(x => Number(x.id))), keep = [];
    for (const m of medications || []) {
      if (!m.name?.trim()) continue;
      const freq = clamp(m.frequencyPerDay, 1, 5), n = Number(m.doseAmount), amount = m.doseAmount === '' || m.doseAmount == null || !Number.isFinite(n) ? null : n;
      const timings = JSON.stringify((m.doseTimings || []).slice(0, freq)), first = (m.doseTimings || [m.mealTiming || 'لا يوجد'])[0] || 'لا يوجد';
      const vals = [m.name.trim(), m.dose || '', amount, m.doseUnit || 'جرعة', timings, freq, first];
      if (m.id && owned.has(Number(m.id))) { await conn.query('UPDATE medications SET medication_name=?,dose=?,dose_amount=?,dose_unit=?,dose_timings=?,frequency_per_day=?,meal_timing=?,active=1 WHERE id=? AND patient_id=?', [...vals, m.id, p.id]); keep.push(Number(m.id)); }
      else { const [ins] = await conn.query('INSERT INTO medications(patient_id,medication_name,dose,dose_amount,dose_unit,dose_timings,frequency_per_day,meal_timing,active) VALUES(?,?,?,?,?,?,?,?,1)', [p.id, ...vals]); keep.push(ins.insertId); }
    }
    if (keep.length) await conn.query('UPDATE medications SET active=0 WHERE patient_id=? AND id NOT IN (?)', [p.id, keep]); else await conn.query('UPDATE medications SET active=0 WHERE patient_id=?', [p.id]);
    await conn.commit();
  } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
  return getPatientById(p.id);
}
export async function setPatientMedicationTime(patientId, medicationId, startTime) { const [r] = await pool.query('UPDATE medications SET patient_start_time=? WHERE id=? AND patient_id=? AND active=1', [startTime, medicationId, patientId]); if (!r.affectedRows) throw new Error('الدواء غير موجود'); }
export async function updateDoctor(token, { phone, whatsapp }) { if (!phone || !/^\d{11}$/.test(String(phone)) || (whatsapp && !/^\d{11}$/.test(String(whatsapp)))) throw new Error('رقم الهاتف يجب أن يكون 11 رقمًا وواتساب يجب أن يكون 11 رقمًا إذا تم إدخاله'); await pool.query('UPDATE doctors SET phone=?,whatsapp=? WHERE token=?', [phone, whatsapp || '', token]); return getDoctor(token); }
export async function changeDoctorPassword(token, currentPassword, newPassword) { const [r] = await pool.query('SELECT password_hash FROM doctors WHERE token=?', [token]); if (!r[0] || !(await bcrypt.compare(currentPassword, r[0].password_hash))) throw new Error('كلمة المرور الحالية غير صحيحة'); if (!newPassword || newPassword.length < 6) throw new Error('كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل'); await pool.query('UPDATE doctors SET password_hash=? WHERE token=?', [await bcrypt.hash(newPassword, 10), token]); return { ok: true }; }

function listProjection(p, s) { const last = p.readings.at(-1), act = p.activity.at(-1); return { id: p.id, name: p.name, accessCode: p.accessCode, age: p.age, lastSeenAt: p.lastSeenAt, lastReading: last ? { ...last, measuredAt: last.measuredAt } : null, lastActivity: act?.minutes ?? 0, adherence: s.adherence, status: p.status }; }
export async function listPatients(doctorId, search = '') {
  const [r] = await pool.query('SELECT id FROM patients WHERE doctor_id=? AND deleted_at IS NULL AND full_name LIKE ? ORDER BY full_name', [doctorId, escLike(search)]);
  return Promise.all(r.map(async (row) => { const p = await getPatientById(row.id), s = await stats(p, 7); p.status = await statusOf(p); return listProjection(p, s); }));
}
export async function listDeletedPatients(doctorId, search = '') { const [r] = await pool.query('SELECT id FROM patients WHERE doctor_id=? AND deleted_at IS NOT NULL AND deleted_at >= DATE_SUB(NOW(), INTERVAL 1 MONTH) AND full_name LIKE ? ORDER BY deleted_at DESC', [doctorId, escLike(search)]); const out = []; for (const row of r) { const p = await getPatientById(row.id); out.push({ id: p.id, name: p.name, accessCode: p.accessCode, deletedAt: p.deletedAt }); } return out; }
export async function setGlucoseTarget(doctorId, id, count, timings = []) { const n = clamp(count, 1, 5); const schedule = JSON.stringify(Array.from({ length: n }, (_, i) => timings[i] || '')); const [r] = await pool.query('UPDATE patients SET glucose_target_per_day=?,glucose_schedule=? WHERE id=? AND doctor_id=? AND deleted_at IS NULL', [n, schedule, id, doctorId]); if (!r.affectedRows) throw new Error('المريض غير موجود'); return getPatientById(id); }
export async function markFollowed(doctorId, id) { const p = await getPatientById(id); if (!p) throw new Error('المريض غير موجود'); await pool.query("UPDATE patients SET followup_status='followed',last_reviewed_at=? WHERE id=? AND doctor_id=?", [nowCairo(), id, doctorId]); return getPatientById(id); }
export async function softDeletePatient(doctorId, id) { const [r] = await pool.query('UPDATE patients SET deleted_at=NOW() WHERE id=? AND doctor_id=? AND deleted_at IS NULL', [id, doctorId]); if (!r.affectedRows) throw new Error('المريض غير موجود'); return { ok: true }; }
export async function restorePatient(doctorId, id) { const [r] = await pool.query('UPDATE patients SET deleted_at=NULL WHERE id=? AND doctor_id=? AND deleted_at IS NOT NULL AND deleted_at >= DATE_SUB(NOW(), INTERVAL 1 MONTH)', [id, doctorId]); if (!r.affectedRows) throw new Error('المريض غير موجود أو انتهت مدة الاسترجاع'); return { ok: true }; }
