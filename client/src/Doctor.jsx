import { useEffect, useState } from "react";
import {
  Routes,
  Route,
  useParams,
  useNavigate,
  Link,
  useLocation,
} from "react-router-dom";
import { Card, Stat, GlucoseChart, fmt, Shell } from "./ui.jsx";
import { api } from "./api.js";
import { clearSessions } from "./App.jsx";
const inLast = (rows, days) => {
  const c = new Date();
  c.setDate(c.getDate() - (days - 1));
  const since = c.toLocaleDateString("en-CA");
  return (rows || []).filter((x) => x.date >= since);
};

const TIMINGS = [
  "لا يوجد",
  "على الريق",
  "قبل الفطار",
  "بعد الفطار",
  "قبل الغداء",
  "بعد الغداء",
  "قبل العشاء",
  "بعد العشاء",
  "قبل النوم",
];
const GLUCOSE_TIMINGS = [
  "صائم",
  "قبل الفطار",
  "بعد الفطار",
  "قبل الغداء",
  "بعد الغداء",
  "قبل العشاء",
  "بعد العشاء",
];
const DOSE_UNITS = [
  "مليجرام (mg)",
  "قرص",
  "نصف قرص",
  "كبسولة",
  "ملليلتر (ml)",
  "ملعقة",
  "حقنة",
  "جرعة",
];
const displayDate = (v) =>
  v
    ? new Date(String(v).replace(" ", "T")).toLocaleString("ar-EG", {
        dateStyle: "short",
        timeStyle: "short",
      })
    : "-";

export default function Doctor() {
  const { token } = useParams();
  const b = `/d/${token}`;
  const items = [
    { to: b, end: true, label: "لوحة التحكم", icon: "▦" },
    { to: `${b}/patients`, label: "المرضى", icon: "👥" },
    { to: `${b}/reports`, label: "التقارير", icon: "📄" },
    { to: `${b}/settings`, label: "الإعدادات", icon: "⚙️" },
  ];
  return (
    <Shell items={items} footer="رعاية أفضل · حياة أكثر صحة">
      <Routes>
        <Route index element={<Dashboard token={token} />} />
        <Route path="patients" element={<Patients token={token} />} />
        <Route path="reports" element={<Reports token={token} />} />
        <Route path="settings" element={<Settings doctorToken={token} />} />
        <Route path="patient/:id" element={<PatientDetail token={token} />} />
      </Routes>
    </Shell>
  );
}
function useDoctorData(token) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const load = () =>
    api
      .get(`/d/${token}`)
      .then(setData)
      .catch((e) => setError(e.message));
  useEffect(() => {
    load();
  }, [token]);
  return { data, error, reload: load };
}
function Loading({ error, children }) {
  if (error) return <div className="center">{error}</div>;
  return children;
}
function Dashboard({ token }) {
  const { data, error } = useDoctorData(token);
  const location = useLocation();
  if (error) return <div className="center">{error}</div>;
  if (!data) return <div className="center">جاري التحميل...</div>;
  const review = data.patients.filter((p) => p.status !== "مستقر");
  return (
    <>
      <header className="head">
        <div>
          <h1>لوحة التحكم</h1>
          <p className="muted">ملخص سريع لحالة مرضاك</p>
        </div>
        <span className="pill">د. {data.doctor.name}</span>
      </header>
      <div className="stats3">
        <Stat
          label="متوسط الالتزام"
          value={`${data.avgAdherence}%`}
          icon="📶"
        />
        <Stat
          label="يحتاجون للمراجعة"
          value={data.needReview}
          tone="amber"
          icon="🔔"
        />
        <Stat label="إجمالي المرضى" value={data.total} tone="blue" icon="👥" />
      </div>
      <div className="grid2c">
        <Card title="يحتاجون للمراجعة">
          <div className="list">
            {review.length ? (
              review.map((p) => (
                <Link
                  className="row between item-link"
                  key={p.id}
                  to={`${location.pathname}/patient/${p.id}`}
                >
                  <b>{p.name}</b>
                  <span className="badge warn">{p.status}</span>
                </Link>
              ))
            ) : (
              <p className="muted">لا توجد حالات تحتاج مراجعة.</p>
            )}
          </div>
        </Card>
        <Card title="اختصارات">
          <div className="col">
            <Link className="btn" to={`${location.pathname}/patients`}>
              عرض قائمة المرضى
            </Link>
            <Link className="btn ghost" to={`${location.pathname}/reports`}>
              فتح التقارير
            </Link>
          </div>
        </Card>
      </div>
    </>
  );
}

function Patients({ token }) {
  const { data, error } = useDoctorData(token);
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const [nf, setNf] = useState({
    name: "",
    age: "",
    diabetesType: "النوع الثاني",
  });
  const [created, setCreated] = useState(null);
  const [msg, setMsg] = useState("");
  const nav = useNavigate();
  if (error) return <div className="center">{error}</div>;
  if (!data) return <div className="center">جاري التحميل...</div>;
  const rows = data.patients.filter(
    (p) => p.name.includes(q) || String(p.id).includes(q),
  );
  const add = async () => {
    try {
      const p = await api.post(`/d/${token}/patients`, nf);
      setCreated(p);
      setNf({ name: "", age: "", diabetesType: "النوع الثاني" });
      setAdding(false);
    } catch (e) {
      setMsg(e.message);
    }
  };
  const remove = async (id, name) => {
    if (!window.confirm(`هل أنت متأكد من نقل المريض «${name}» إلى المحذوفات؟`))
      return;
    try {
      await api.del(`/d/${token}/patients/${id}`);
      window.location.reload();
    } catch (e) {
      setMsg(e.message);
    }
  };
  return (
    <>
      <header className="head">
        <div>
          <h1>المرضى</h1>
          <p className="muted">قائمة المرضى المسجلين عندك</p>
        </div>
        <div className="row">
          <input
            className="search"
            placeholder="ابحث بالاسم أو ID"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <button className="btn" onClick={() => setAdding(!adding)}>
            + إضافة مريض
          </button>
        </div>
      </header>
      {adding && (
        <Card title="مريض جديد">
          <div className="row">
            <input
              className="grow"
              placeholder="الاسم "
              value={nf.name}
              onChange={(e) =>
                setNf({
                  ...nf,
                  name: e.target.value.replace(/[^\p{L}\p{M}\s]/gu, ""),
                })
              }
            />
            <input
              className="w120"
              type="number"
              min="1"
              placeholder="العمر"
              value={nf.age}
              onChange={(e) => setNf({ ...nf, age: e.target.value })}
            />
            <button className="btn" onClick={add}>
              حفظ
            </button>
          </div>
          {msg && <p className="bad">{msg}</p>}
        </Card>
      )}
      {created && (
        <div className="note">
          <b>تم إنشاء المريض: {created.name}</b>
          <span>
            ID: <strong>{created.id}</strong>
          </span>
          <span>كود الدخول:</span>
          <code>{created.patientCode}</code>
        </div>
      )}
      <Card title="قائمة المرضى">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>المريض</th>
                <th>آخر ظهور</th>
                <th>آخر قياس</th>
                <th>الالتزام</th>
                <th>الحالة</th>
                <th>إجراء</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id}>
                  <td>{p.id}</td>
                  <td onClick={() => nav(`/d/${token}/patient/${p.id}`)}>
                    <span className="av">{p.name.slice(0, 2)}</span>{" "}
                    <b>{p.name}</b>
                  </td>
                  <td>{displayDate(p.lastSeenAt)}</td>
                  <td>
                    {p.lastReading
                      ? `${p.lastReading.value} mg/dL · ${displayDate(p.lastReading.measuredAt)}`
                      : "-"}
                  </td>
                  <td className="teal">
                    <b>{p.adherence}%</b>
                  </td>
                  <td>
                    <span
                      className={
                        "badge " + (p.status === "مستقر" ? "ok" : "warn")
                      }
                    >
                      {p.status}
                    </span>
                  </td>
                  <td>
                    <button
                      className="btn ghost small"
                      onClick={() => nav(`/d/${token}/patient/${p.id}`)}
                    >
                      عرض
                    </button>
                    <button
                      className="btn danger small"
                      onClick={() => remove(p.id, p.name)}
                    >
                      حذف
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!rows.length && <p className="muted">لا توجد نتائج.</p>}
      </Card>
    </>
  );
}

function Reports({ token }) {
  const { data, error } = useDoctorData(token);
  if (error) return <div className="center">{error}</div>;
  if (!data) return <div className="center">جاري التحميل...</div>;
  return (
    <>
      <header className="head">
        <div>
          <h1>التقارير</h1>
          <p className="muted">ملخص أداء المرضى</p>
        </div>
      </header>
      <div className="stats3">
        <Stat label="إجمالي المرضى" value={data.total} icon="👥" />
        <Stat
          label="متوسط الالتزام"
          value={`${data.avgAdherence}%`}
          tone="blue"
          icon="📊"
        />
        <Stat
          label="يحتاجون للمراجعة"
          value={data.needReview}
          tone="amber"
          icon="🔔"
        />
      </div>
      <Card title="ملخص المرضى">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>المريض</th>
                <th>آخر ظهور</th>
                <th>آخر قياس</th>
                <th>الحالة</th>
              </tr>
            </thead>
            <tbody>
              {data.patients.map((p) => (
                <tr key={p.id}>
                  <td>{p.id}</td>
                  <td>{p.name}</td>
                  <td>{displayDate(p.lastSeenAt)}</td>
                  <td>
                    {p.lastReading
                      ? displayDate(p.lastReading.measuredAt)
                      : "-"}
                  </td>
                  <td>
                    <span
                      className={
                        "badge " + (p.status === "مستقر" ? "ok" : "warn")
                      }
                    >
                      {p.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}

function Settings({ doctorToken }) {
  const { data, error } = useDoctorData(doctorToken);
  const [contact, setContact] = useState({ phone: "", whatsapp: "" });
  const [passwords, setPasswords] = useState({
    currentPassword: "",
    newPassword: "",
  });
  const [deleted, setDeleted] = useState([]);
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState("");
  useEffect(() => {
    api
      .get(`/d/${doctorToken}/deleted-patients`)
      .then(setDeleted)
      .catch(() => {});
  }, [doctorToken]);
  if (error) return <div className="center">{error}</div>;
  if (!data) return <div className="center">جاري التحميل...</div>;
  const saveContact = async (e) => {
    e.preventDefault();
    try {
      await api.put(`/d/${doctorToken}/settings`, contact);
      setMsg("تم حفظ أرقام التواصل");
    } catch (x) {
      setMsg(x.message);
    }
  };
  const changePassword = async (e) => {
    e.preventDefault();
    try {
      await api.put(`/d/${doctorToken}/password`, passwords);
      setPasswords({ currentPassword: "", newPassword: "" });
      setMsg("تم تغيير كلمة المرور");
    } catch (x) {
      setMsg(x.message);
    }
  };
  const restore = async (id) => {
    try {
      await api.post(`/d/${doctorToken}/deleted-patients/${id}/restore`);
      setDeleted(deleted.filter((p) => p.id !== id));
      setMsg("تم استرجاع المريض");
    } catch (e) {
      setMsg(e.message);
    }
  };
  return (
    <>
      <header className="head">
        <div>
          <h1>الإعدادات</h1>
          <p className="muted">بيانات الدكتور والحساب والمحذوفات</p>
        </div>
      </header>
      <Card title="بيانات الحساب">
        <p>
          <b>{data.doctor.name}</b>
        </p>
        <p className="muted">{data.doctor.email} · التخصص: باطنة وسكري</p>
      </Card>
      <Card title="أرقام التواصل">
        <form className="row" onSubmit={saveContact}>
          <input
            required
            inputMode="numeric"
            pattern="[0-9]{11}"
            minLength="11"
            maxLength="11"
            placeholder="رقم الهاتف - 11 رقمًا"
            value={contact.phone || data.doctor.phone || ""}
            onChange={(e) =>
              setContact({
                ...contact,
                phone: e.target.value.replace(/\D/g, "").slice(0, 11),
              })
            }
          />
          <input
            inputMode="numeric"
            pattern="[0-9]{11}"
            minLength="11"
            maxLength="11"
            placeholder="واتساب - اختياري"
            value={contact.whatsapp || data.doctor.whatsapp || ""}
            onChange={(e) =>
              setContact({
                ...contact,
                whatsapp: e.target.value.replace(/\D/g, "").slice(0, 11),
              })
            }
          />
          <button className="btn">حفظ التواصل</button>
        </form>
      </Card>
      <Card title="تغيير كلمة المرور">
        <form className="row" onSubmit={changePassword}>
          <input
            required
            type="password"
            placeholder="الباسورد الحالي"
            value={passwords.currentPassword}
            onChange={(e) =>
              setPasswords({ ...passwords, currentPassword: e.target.value })
            }
          />
          <input
            required
            type="password"
            placeholder="الباسورد الجديد"
            value={passwords.newPassword}
            onChange={(e) =>
              setPasswords({ ...passwords, newPassword: e.target.value })
            }
          />
          <button className="btn">تغيير الباسورد</button>
        </form>
      </Card>
      <Card title="المحذوفات — يمكن الاسترجاع خلال شهر">
        <div className="row">
          <input
            className="search"
            placeholder="بحث بالاسم أو ID"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        {deleted
          .filter((p) => p.name.includes(q) || String(p.id).includes(q))
          .map((p) => (
            <div className="deleted-row" key={p.id}>
              <span>
                <b>{p.name}</b> · ID {p.id}
                <small>حُذف: {displayDate(p.deletedAt)}</small>
              </span>
              <button className="btn small" onClick={() => restore(p.id)}>
                استرجاع
              </button>
            </div>
          ))}
        {!deleted.length && <p className="muted">لا توجد مرضى في المحذوفات.</p>}
      </Card>
      <button
        className="btn danger"
        onClick={() => {
          clearSessions();
          window.location.href = "/doctor";
        }}
      >
        تسجيل الخروج
      </button>
      {msg && <div className="ok">{msg}</div>}
    </>
  );
}

function PatientDetail({ token }) {
  const { id } = useParams();
  const [p, setP] = useState(null);
  const [error, setError] = useState("");
  const [text, setText] = useState("");
  const [medications, setMedications] = useState([]);
  const [saving, setSaving] = useState(false);
  const [target, setTarget] = useState(1);
  const [timings, setTimings] = useState([]);
  const load = () =>
    api
      .get(`/d/${token}/patients/${id}`)
      .then((x) => {
        setP(x);
        setMedications(x.medications || []);
        setTarget(x.glucoseTargetPerDay || 1);
        setTimings(
          x.glucoseSchedule?.length
            ? x.glucoseSchedule
            : Array.from({ length: x.glucoseTargetPerDay || 1 }, () => ""),
        );
      })
      .catch((e) => setError(e.message));
  useEffect(() => {
    load();
  }, [token, id]);
  if (error) return <div className="center">{error}</div>;
  if (!p) return <div className="center">جاري التحميل...</div>;
  const s = p.stats7,
    last = p.readings.at(-1);
  const setTiming = (i, value) =>
    setTimings((x) => x.map((t, j) => (j === i ? value : t)));
  const changeTarget = (value) => {
    const n = Number(value);
    setTarget(n);
    setTimings((x) => Array.from({ length: n }, (_, i) => x[i] || ""));
  };
  const saveTarget = async (e) => {
    e.preventDefault();
    try {
      const x = await api.put(`/d/${token}/patients/${id}/target`, {
        count: target,
        timings,
      });
      setP(x);
      setTimings(x.glucoseSchedule || timings);
    } catch (e) {
      setError(e.message);
    }
  };
  const saveMeds = async () => {
    setSaving(true);
    try {
      const x = await api.put(`/d/${token}/patients/${id}/medications`, {
        medications,
      });
      setP(x);
      setMedications(x.medications || []);
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };
  const updateMed = (i, patch) =>
    setMedications(
      medications.map((m, j) => (j === i ? { ...m, ...patch } : m)),
    );
  const setFreq = (i, value) => {
    const n = Number(value);
    updateMed(i, {
      frequencyPerDay: n,
      doseTimings: Array.from(
        { length: n },
        (_, j) => medications[i].doseTimings?.[j] || "لا يوجد",
      ),
    });
  };
  const markFollowed = async () => {
    try {
      const x = await api.post(`/d/${token}/patients/${id}/followed`);
      setP(x);
    } catch (e) {
      setError(e.message);
    }
  };
  return (
    <>
      <header className="head">
        <div>
          <h1>تفاصيل المريض</h1>
          <p className="muted">بيانات المريض ومتابعته</p>
        </div>
        <Link className="btn ghost" to={`/d/${token}/patients`}>
          العودة لقائمة المرضى ←
        </Link>
      </header>
      <Card>
        <div className="row center-y between">
          <div className="row center-y">
            <span className="av lg">{p.name.slice(0, 2)}</span>
            <div>
              <h2>{p.name}</h2>
              <p className="muted">
                ID: {p.id} · كود الدخول: <code>{p.accessCode}</code>
              </p>
            </div>
            <span
              className={
                "badge " +
                (p.status === "مستقر"
                  ? "ok"
                  : p.status === "تمت المتابعة معه"
                    ? "followed"
                    : "warn")
              }
            >
              {p.status}
            </span>
          </div>
          <div className="info">
            <div>
              العمر: <b>{p.age} سنة</b>
            </div>
            <div>
              آخر ظهور: <b>{displayDate(p.lastSeenAt)}</b>
            </div>
            <div>
              آخر قياس: <b>{last ? displayDate(last.measuredAt) : "-"}</b>
            </div>
          </div>
        </div>
      </Card>
      <div className="stats4">
        <Stat
          label="آخر قراءة"
          value={last?.value ?? "-"}
          unit="mg/dL"
          tone="red"
          icon="🩸"
        />
        <Stat
          label="متوسط 7 أيام"
          value={s.avg}
          unit="mg/dL"
          tone="purple"
          icon="📊"
        />
        <Stat label="الرياضة" value={s.activityAvg} unit="دقيقة" icon="🚶" />
        <Stat
          label="انتظام الدواء"
          value={`${s.adherence}%`}
          tone="blue"
          icon="💊"
        />
      </div>
      {(p.status === "يحتاج متابعة" || p.status === "تمت المتابعة معه") && (
        <Card title="متابعة الحالة">
          <p className="muted">حالة المريض الحالية: {p.status}</p>
          {p.status === "يحتاج متابعة" && (
            <button className="btn" onClick={markFollowed}>
              تمت المتابعة
            </button>
          )}
        </Card>
      )}
      <Card title="مواعيد قياس السكر اليومية">
        <form className="row" onSubmit={saveTarget}>
          <label>
            عدد القياسات
            <select
              value={target}
              onChange={(e) => changeTarget(e.target.value)}
            >
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          <button className="btn">حفظ المواعيد</button>
        </form>
        <div className="schedule-grid">
          {timings.map((t, i) => (
            <label key={i}>
              القياس {i + 1}
              <select
                required
                value={t}
                onChange={(e) => setTiming(i, e.target.value)}
              >
                <option value="">اختر التوقيت</option>
                {GLUCOSE_TIMINGS.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
          ))}
        </div>
      </Card>
      <div className="grid2c">
        <Card title="اتجاه القراءات">
          <GlucoseChart data={inLast(p.readings, 14)} />
        </Card>
        <Card title="العادات اليومية">
          <ul className="tl">
            <li>
              <span>🍴</span>
              <div>
                <b>{last ? `${last.meal} - ${last.type}` : "لا توجد وجبة"}</b>
                <small>{last && fmt(last.date)}</small>
              </div>
            </li>
            <li>
              <span>🚶</span>
              <div>
                <b>رياضة {p.activityMinutes} دقيقة</b>
                <small>{p.activityLevel}</small>
              </div>
            </li>
          </ul>
        </Card>
      </div>
      <Card title="الأدوية">
        <p className="hint"></p>
        <div className="col">
          {medications.map((m, i) => {
            const doseTimings =
              m.doseTimings ||
              Array.from(
                { length: m.frequencyPerDay || 1 },
                () => m.mealTiming || "لا يوجد",
              );
            return (
              <div className="med-editor" key={i}>
                <div className="row">
                  <input
                    className="grow"
                    value={m.name}
                    onChange={(e) => updateMed(i, { name: e.target.value })}
                    placeholder="اسم الدواء"
                  />
                  <input
                    className="dose-amount"
                    type="number"
                    min="0"
                    step="0.5"
                    value={m.doseAmount ?? ""}
                    onChange={(e) =>
                      updateMed(i, { doseAmount: e.target.value })
                    }
                    placeholder="الكمية"
                  />
                  <select
                    value={m.doseUnit || "جرعة"}
                    onChange={(e) => updateMed(i, { doseUnit: e.target.value })}
                  >
                    {DOSE_UNITS.map((u) => (
                      <option key={u}>{u}</option>
                    ))}
                  </select>
                  <select
                    aria-label="عدد مرات الدواء في اليوم"
                    value={m.frequencyPerDay || 1}
                    onChange={(e) => setFreq(i, e.target.value)}
                  >
                    {[1, 2, 3, 4, 5].map((n) => (
                      <option key={n} value={n}>
                        {n === 1
                          ? "مرة واحدة في اليوم"
                          : n === 2
                            ? "مرتين في اليوم"
                            : `${n} مرات في اليوم`}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="x"
                    onClick={() =>
                      setMedications(medications.filter((_, j) => j !== i))
                    }
                  >
                    ✕
                  </button>
                </div>
                <div className="timing-row">
                  {doseTimings.map((t, j) => (
                    <label key={j}>
                      الجرعة {j + 1}
                      <select
                        value={t}
                        onChange={(e) =>
                          updateMed(i, {
                            doseTimings: doseTimings.map((x, k) =>
                              k === j ? e.target.value : x,
                            ),
                          })
                        }
                      >
                        {TIMINGS.filter(
                          (x) => x !== "على الريق" && x !== "لا يوجد",
                        ).map((x) => (
                          <option key={x}>{x}</option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
                <div className="med-logs">
                  {(p.medicationLogs || [])
                    .filter((x) => x.medicationId === m.id && x.meal)
                    .map((x) => (
                      <span key={`${x.date}-${x.doseIndex}`}>
                        جرعة {x.doseIndex} · {x.date}: {x.meal} (
                        {x.status === "taken" ? "أخذها" : "لم يأخذها"})
                      </span>
                    ))}
                </div>
              </div>
            );
          })}
          <div className="row">
            <button
              type="button"
              className="btn ghost"
              onClick={() =>
                setMedications([
                  ...medications,
                  {
                    name: "",
                    doseAmount: "",
                    doseUnit: "جرعة",
                    frequencyPerDay: 1,
                    doseTimings: ["قبل الفطار"],
                  },
                ])
              }
            >
              + إضافة دواء
            </button>
            <button
              type="button"
              className="btn"
              onClick={saveMeds}
              disabled={saving}
            >
              {saving ? "جاري الحفظ..." : "حفظ الأدوية"}
            </button>
          </div>
        </div>
      </Card>
      <Card title="ملاحظات الطبيب">
        <div className="row">
          <input
            className="grow"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="اكتب ملاحظة للمريض"
          />
          <button
            className="btn"
            onClick={async () => {
              if (!text.trim()) return;
              setP(
                await api.post(`/d/${token}/patients/${id}/notes`, { text }),
              );
              setText("");
            }}
          >
            إرسال الملاحظة
          </button>
        </div>
        {p.notes?.map((n, i) => (
          <div className="noteitem" key={i}>
            <small className="muted">{fmt(n.date)}</small>
            <div>{n.text}</div>
          </div>
        ))}
      </Card>
    </>
  );
}
