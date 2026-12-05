import { useEffect, useMemo, useRef, useState } from "react";
import { Routes, Route, useParams, useNavigate } from "react-router-dom";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  LabelList,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import { api } from "./api.js";
import { Shell, Card, GlucoseChart, fmt } from "./ui.jsx";
import { clearSessions } from "./App.jsx";
const inLast = (rows, days) => {
  const c = new Date();
  c.setDate(c.getDate() - (days - 1));
  const since = c.toLocaleDateString("en-CA");
  return (rows || []).filter((x) => x.date >= since);
};
const firstTime = (key) => {
  const s = (window.__medNotified ||= new Set());
  if (s.has(key)) return false;
  s.add(key);
  return true;
};

const TYPES = ["النوع الأول", "النوع الثاني", "النوع الثالث", "الحمل السكري"];
const RTYPES = ["صائم", "قبل الأكل", "بعد الأكل", "قبل النوم"];
const LEVELS = ["نشاط بدني خفيف", "نشاط بدني متوسط", "نشاط بدني عالي"];
const cairoParts = (options) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Cairo", ...options })
    .formatToParts(new Date())
    .reduce((o, x) => ({ ...o, [x.type]: x.value }), {});
const today = () => {
  const p = cairoParts({ year: "numeric", month: "2-digit", day: "2-digit" });
  return `${p.year}-${p.month}-${p.day}`;
};
const timeNow = () => {
  const p = cairoParts({
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  return `${p.hour}:${p.minute}`;
};

export default function Patient() {
  const { token } = useParams();
  const [p, setP] = useState(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    api
      .get(`/p/${token}`)
      .then(setP)
      .catch((e) => setErr(e.message));
  }, [token]);
  if (err) return <div className="center">{err}</div>;
  if (!p) return <div className="center">جاري التحميل...</div>;
  const b = `/p/${token}`;
  const items = [
    { to: b, end: true, label: "الرئيسية", icon: "🏠" },
    { to: b + "/charts", label: "الرسومات البيانية", icon: "📊" },
    { to: b + "/ai", label: "مساعد AI", icon: "🤖" },
    { to: b + "/settings", label: "الإعدادات", icon: "⚙️" },
  ];
  return (
    <Shell items={items} footer="بياناتك محفوظة عند طبيبك">
      <Routes>
        <Route index element={<Home p={p} token={token} onSaved={setP} />} />
        <Route path="charts" element={<Charts p={p} />} />
        <Route path="ai" element={<Chat token={token} />} />
        <Route path="settings" element={<PatientSettings patient={p} />} />
      </Routes>
    </Shell>
  );
}

function scheduleLabel(p, index, old) {
  return old?.scheduledTiming || p.glucoseSchedule?.[index] || "توقيت القياس";
}
function makeReadings(p) {
  const count = Math.max(1, Math.min(5, Number(p.glucoseTargetPerDay) || 1));
  const existing = new Map(
    (p.readings || [])
      .filter((r) => r.date === today())
      .map((r) => [Number(r.slot) || 1, r]),
  );
  return Array.from({ length: count }, (_, i) => {
    const old = existing.get(i + 1),
      scheduledTiming = scheduleLabel(p, i, old);
    return {
      slot: i + 1,
      value: old?.value ?? "",
      scheduledTiming,
      type: scheduledTiming === "صائم" ? "صائم" : old?.type || "بعد الأكل",
      meal:
        scheduledTiming === "صائم"
          ? ""
          : old?.meal === "بدون"
            ? ""
            : old?.meal || "",
    };
  });
}
function Home({ p, token, onSaved }) {
  const nav = useNavigate();
  const [f, setF] = useState({
    name: p.name,
    age: p.age || "",
    diabetesType: p.diabetesType || "",
    activityLevel: p.activityLevel || "",
    activityMinutes: p.activityMinutes ?? "",
  });
  const [readings, setReadings] = useState(() => makeReadings(p));
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [medMsg, setMedMsg] = useState("");
  const [now, setNow] = useState(timeNow());
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const setReading = (i, k, v) =>
    setReadings((x) => x.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  useEffect(() => {
    const timer = setInterval(() => setNow(timeNow()), 30000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!p.medications.length) return undefined;
    if ("Notification" in window && Notification.permission === "default")
      Notification.requestPermission();
    const check = () => {
      const t = timeNow();
      p.medications.forEach((m) =>
        (m.scheduleTimes || []).forEach((scheduled, i) => {
          if (
            scheduled === t &&
            firstTime(`${m.id}-${i}-${t}-${new Date().toDateString()}`)
          ) {
            setMedMsg(
              `حان الآن موعد الجرعة ${i + 1} من دواء ${m.name}${m.doseAmount ? ` — ${m.doseAmount} ${m.doseUnit}` : ""}`,
            );
            if (
              "Notification" in window &&
              Notification.permission === "granted"
            )
              new Notification("موعد الدواء", {
                body: `حان موعد الجرعة ${i + 1} من ${m.name}`,
              });
          }
        }),
      );
    };
    check();
    const timer = setInterval(check, 30000);
    return () => clearInterval(timer);
  }, [p.medications]);
  const logMedication = async (id, doseIndex, status, meal) => {
    try {
      onSaved(
        await api.post(`/p/${token}/medications/${id}/log`, {
          doseIndex,
          status,
          meal,
        }),
      );
      setMedMsg("تم تسجيل حالة الجرعة بنجاح");
      setTimeout(() => setMedMsg(""), 2500);
    } catch (e) {
      setErr(e.message);
    }
  };
  const save = async (e) => {
    e.preventDefault();
    setErr("");
    if (
      !f.name.trim() ||
      !f.age ||
      !f.diabetesType ||
      !f.activityLevel ||
      f.activityMinutes === "" ||
      readings.some(
        (r) =>
          r.value === "" ||
          !r.scheduledTiming ||
          (r.scheduledTiming !== "صائم" && !r.meal.trim()),
      )
    ) {
      setErr("لازم تكمل كل البيانات وكل قياسات اليوم المطلوبة");
      return;
    }
    try {
      const res = await api.put(`/p/${token}/save`, {
        profile: { ...f, age: Number(f.age) },
        readings,
      });
      onSaved(res);
      setReadings(makeReadings(res));
      setMsg("تم حفظ كل البيانات والقياسات ✓");
      setTimeout(() => setMsg(""), 2500);
    } catch (x) {
      setErr(x.message);
    }
  };
  const completed = readings.filter((r) => r.value !== "").length;
  return (
    <form onSubmit={save}>
      <header className="head">
        <div>
          <h1>بيانات المريض</h1>
          <p className="muted">أكمل كل البيانات المطلوبة لمتابعة حالتك</p>
        </div>
        <span className="pill">ID: {p.id}</span>
      </header>
      <div className="grid2">
        <div className="col">
          <Card>
            <div className="row">
              <label className="grow">
                الاسم الكامل — حروف فقط
                <input
                  required
                  value={f.name}
                  onChange={(e) =>
                    set("name", e.target.value.replace(/[^\p{L}\p{M}\s]/gu, ""))
                  }
                />
              </label>
              <label className="w120">
                العمر
                <input
                  required
                  type="number"
                  min="1"
                  value={f.age}
                  onChange={(e) => set("age", e.target.value)}
                />
              </label>
            </div>
          </Card>
          <Card title="نوع السكري">
            <div className="chips">
              {TYPES.map((t) => (
                <button
                  type="button"
                  key={t}
                  className={"chip" + (f.diabetesType === t ? " on" : "")}
                  onClick={() => set("diabetesType", t)}
                >
                  {f.diabetesType === t ? "✓ " : ""}
                  {t}
                </button>
              ))}
            </div>
          </Card>
          <Card
            title={`قياسات السكر اليوم — ${completed} من ${readings.length} مكتملة`}
          >
            <div className="readings-grid">
              {readings.map((r, i) => (
                <div className="reading-box" key={r.slot}>
                  <b>القياس {r.slot}</b>
                  <span className="schedule-chip">
                    {r.scheduledTiming || "لم يحدد الطبيب التوقيت"}
                  </span>
                  <input
                    required
                    type="number"
                    min="1"
                    value={r.value}
                    onChange={(e) => setReading(i, "value", e.target.value)}
                    placeholder="القيمة mg/dL"
                  />
                  {r.scheduledTiming === "صائم" ? (
                    <small className="muted">قياس صائم — لا توجد وجبة</small>
                  ) : (
                    <input
                      required
                      value={r.meal}
                      onChange={(e) => setReading(i, "meal", e.target.value)}
                      placeholder="ماذا أكلت؟ اكتب الوجبة"
                    />
                  )}
                </div>
              ))}
            </div>
          </Card>
        </div>
        <div className="col">
          <Card title="الرياضة">
            <select
              required
              value={f.activityLevel}
              onChange={(e) => set("activityLevel", e.target.value)}
            >
              <option value="">اختر مستوى النشاط</option>
              {LEVELS.map((l) => (
                <option key={l}>{l}</option>
              ))}
            </select>
            <label>
              المدة بالدقائق
              <input
                required
                type="number"
                min="0"
                value={f.activityMinutes}
                onChange={(e) => set("activityMinutes", e.target.value)}
              />
            </label>
          </Card>
          <Card title="الأدوية">
            <p className="muted">
              
            </p>
            {!p.medications.length && (
              <p className="muted">لا توجد أدوية مضافة من الطبيب حتى الآن.</p>
            )}
            {p.medications.map((m) => (
              <MedicationRow
                key={m.id}
                m={m}
                p={p}
                token={token}
                now={now}
                onSaved={onSaved}
                onLog={logMedication}
              />
            ))}
            {medMsg && <div className="ok reminder">🔔 {medMsg}</div>}
          </Card>
        </div>
      </div>
      <Card title="ملاحظات الطبيب">
        <p className="muted">هذه الملاحظات أرسلها لك الطبيب المتابع.</p>
        {p.notes?.length ? (
          p.notes.map((n, i) => (
            <div className="noteitem" key={`${n.date}-${i}`}>
              <small className="muted">{fmt(n.date)}</small>
              <div>{n.text}</div>
            </div>
          ))
        ) : (
          <p className="muted">لا توجد ملاحظات من الطبيب حتى الآن.</p>
        )}
      </Card>
      {err && <div className="bad form-error">{err}</div>}
      <Card className="actions">
        <div className="row center-y between">
          <button className="btn round" type="submit">
            ✓ حفظ كل البيانات
          </button>
          {msg && <span className="ok">{msg}</span>}
          <button
            type="button"
            className="btn dark"
            onClick={() => nav(`/p/${token}/ai`)}
          >
            ✨ اسأل مساعد AI
          </button>
        </div>
      </Card>
    </form>
  );
}
function format12(value) {
  if (!value) return "";
  const [hh, mm] = value.slice(0, 5).split(":").map(Number);
  const period = hh >= 12 ? "PM" : "AM";
  const h = hh % 12 || 12;
  return `${h}:${String(mm).padStart(2, "0")} ${period}`;
}
function to24(hour, minute, period) {
  let h = Number(hour) % 12;
  if (period === "PM") h += 12;
  return `${String(h).padStart(2, "0")}:${minute}`;
}
function TimePicker({ value, onChange }) {
  const [hh = "12", mm = "00"] = (value || "").split(":");
  const period = Number(hh) >= 12 ? "PM" : "AM";
  const hour = String(Number(hh) % 12 || 12);
  return (
    <div className="time-picker">
      <select
        value={hour}
        onChange={(e) => onChange(to24(e.target.value, mm, period))}
      >
        {Array.from({ length: 12 }, (_, i) => (
          <option key={i + 1}>{i + 1}</option>
        ))}
      </select>
      <span>:</span>
      <select
        value={mm}
        onChange={(e) => onChange(to24(hour, e.target.value, period))}
      >
        {["00", "15", "30", "45"].map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
      <select
        value={period}
        onChange={(e) => onChange(to24(hour, mm, e.target.value))}
      >
        <option>AM</option>
        <option>PM</option>
      </select>
    </div>
  );
}
function MedicationRow({ m, p, token, now, onSaved, onLog }) {
  const [start, setStart] = useState(m.patientStartTime || "");
  const [meals, setMeals] = useState({});
  const setTime = async (value) => {
    setStart(value);
    if (value)
      onSaved(
        await api.post(`/p/${token}/medications/${m.id}/start-time`, {
          startTime: value,
        }),
      );
  };
  const logs = p.medicationLogs || [];
  return (
    <div className="med-card">
      <div className="row between">
        <div>
          <b>{m.name}</b>
          <div className="muted">
            {m.doseAmount
              ? `${m.doseAmount} ${m.doseUnit}`
              : m.dose || "بدون جرعة"}{" "}
            · {m.frequencyPerDay} مرة يوميًا
          </div>
        </div>
        <label>
          وقت أول جرعة
          <TimePicker value={start} onChange={setTime} />
        </label>
      </div>
      {m.scheduleTimes?.length ? (
        <div className="dose-list">
          {m.scheduleTimes.map((time, i) => {
            const log = logs.find(
              (x) =>
                x.medicationId === m.id &&
                x.date === today() &&
                x.doseIndex === i + 1,
            );
            const meal = meals[i] ?? log?.meal ?? "";
            const timing = m.doseTimings?.[i] || "";
            return (
              <div
                className={"dose-row " + (time === now ? "due" : "")}
                key={i}
              >
                <span>
                  الجرعة {i + 1}: <b>{format12(time)}</b> · {timing}
                  {time === now && " 🔔 حان الموعد"}
                </span>
                {timing && (
                  <input
                    className="dose-meal"
                    value={meal}
                    onChange={(e) =>
                      setMeals((x) => ({ ...x, [i]: e.target.value }))
                    }
                    placeholder="ماذا أكلت؟"
                  />
                )}
                {log && (
                  <span className="muted">
                    {log.status === "taken" ? "تم أخذها" : "لم تؤخذ"}
                  </span>
                )}
                <button
                  type="button"
                  className="btn small"
                  onClick={() => onLog(m.id, i + 1, "taken", meal)}
                >
                  أخذتها
                </button>
                <button
                  type="button"
                  className="btn ghost small"
                  onClick={() => onLog(m.id, i + 1, "missed", meal)}
                >
                  لم آخذها
                </button>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="hint">اختر وقت أول جرعة لعرض المواعيد تلقائيًا.</p>
      )}
    </div>
  );
}

export function Charts({ p }) {
  const [days, setDays] = useState(7);
  const s = days === 7 ? p.stats7 : p.stats30;
  const act = inLast(p.activity, days).map((a) => ({
    ...a,
    label: fmt(a.date, days === 7 ? { weekday: "long" } : undefined),
  }));
  const pie = [{ v: s.adherence }, { v: 100 - s.adherence }];
  const note =
    s.activityAvg < 30
      ? "متوسط نشاطك أقل من 30 دقيقة يوميًا."
      : s.adherence < 80
        ? "حاول الالتزام بمواعيد الدواء."
        : "أداؤك جيد، استمر.";
  return (
    <>
      <header className="head">
        <div>
          <h1>الرسومات البيانية</h1>
          <p className="muted">نظرة سريعة على قراءات السكر والعادات اليومية</p>
        </div>
        <div className="row">
          {[7, 30].map((d) => (
            <button
              type="button"
              key={d}
              className={"chip" + (days === d ? " on dark" : "")}
              onClick={() => setDays(d)}
            >
              {d === 7 ? "7 أيام" : "30 يومًا"}
            </button>
          ))}
        </div>
      </header>
      <Card title={`قراءات السكر خلال آخر ${days} يومًا`}>
        <div className="chart-row">
          <div className="grow">
            <GlucoseChart
              data={inLast(p.readings, days)}
              labelDays={days === 7}
            />
          </div>
          <div className="mini">
            <div className="muted">متوسط السكر</div>
            <div className="big">
              {s.avg} <small>mg/dL</small>
            </div>
            <hr />
            <div className="muted">أعلى قراءة</div>
            <b>{s.max?.value ?? "-"}</b>
            <hr />
            <div className="muted">أقل قراءة</div>
            <b>{s.min?.value ?? "-"}</b>
          </div>
        </div>
      </Card>
      <div className="grid2b">
        <Card title="النشاط الرياضي">
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={act}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="label" reversed />
              <YAxis orientation="right" />
              <Tooltip formatter={(v) => [`${v} دقيقة`, "المدة"]} />
              <Bar dataKey="minutes" fill="#2fa3a0" radius={[6, 6, 0, 0]}>
                <LabelList dataKey="minutes" position="top" />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </Card>
        <Card title="انتظام الدواء">
          <div className="donut">
            <PieChart width={180} height={180}>
              <Pie
                data={pie}
                dataKey="v"
                innerRadius={62}
                outerRadius={80}
                startAngle={90}
                endAngle={-270}
                stroke="none"
              >
                <Cell fill="#2fa3a0" />
                <Cell fill="#dbe4ea" />
              </Pie>
            </PieChart>
            <div className="pct">{s.adherence}%</div>
          </div>
          <p className="center-t muted">
            من أصل <b>{s.total}</b> تسجيل
          </p>
        </Card>
      </div>
      <div className="note">
        <b>ملاحظات سريعة</b>
        <span>{note}</span>
      </div>
    </>
  );
}
function Chat({ token }) {
  const [msgs, setMsgs] = useState([
    {
      from: "ai",
      text: "أهلًا! أنا مساعدك الصحي. أجيب من بياناتك المسجلة فقط.",
    },
  ]);
  const [t, setT] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef();
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth" });
  }, [msgs]);
  const send = async () => {
    if (!t.trim() || busy) return;
    const text = t;
    setT("");
    setBusy(true);
    setMsgs((m) => [...m, { from: "me", text }]);
    try {
      const result = await api.post(`/p/${token}/chat`, {
        message: text,
        history: msgs.slice(-10),
      });
      setMsgs((m) => [
        ...m,
        {
          from: "ai",
          text: typeof result?.reply === "string" ? result.reply : "لم يصل رد.",
        },
      ]);
    } catch (e) {
      setMsgs((m) => [...m, { from: "ai", text: `حصل خطأ: ${e.message}` }]);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <header className="head">
        <div>
          <h1>مساعد AI</h1>
          <p className="muted">تلخيص بياناتك فقط، ولا يغني عن الطبيب</p>
        </div>
      </header>
      <Card className="chat">
        <div className="msgs">
          {msgs.map((m, i) => (
            <div
              key={i}
              className={"bubble " + (m.from === "me" ? "me" : "ai")}
            >
              {String(m.text)}
            </div>
          ))}
          {busy && <div className="bubble ai">...</div>}
          <div ref={end} />
        </div>
        <div className="row">
          <input
            className="grow"
            value={t}
            onChange={(e) => setT(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && send()}
            placeholder="اكتب سؤالك..."
          />
          <button type="button" className="btn" onClick={send}>
            إرسال
          </button>
        </div>
      </Card>
    </>
  );
}
function PatientSettings({ patient }) {
  const d = patient.doctorContact;
  return (
    <>
      <header className="head">
        <div>
          <h1>الإعدادات</h1>
          <p className="muted">تواصل مع الطبيب المتابع</p>
        </div>
      </header>
      <Card title="التواصل مع الطبيب">
        <p>
          <b>{d?.name || "الطبيب المتابع"}</b>
        </p>
        {d?.phone && (
          <a className="btn" href={`tel:${d.phone}`}>
            اتصال: {d.phone}
          </a>
        )}
        {d?.whatsapp && (
          <a
            className="btn"
            href={`https://wa.me/${d.whatsapp.replace(/\D/g, "")}`}
            target="_blank"
            rel="noreferrer"
          >
            مراسلة واتساب
          </a>
        )}
        {d?.email && (
          <a className="btn ghost" href={`mailto:${d.email}`}>
            إرسال إيميل
          </a>
        )}
      </Card>
      <button
        className="btn danger"
        onClick={() => {
          clearSessions();
          window.location.href = "/patient";
        }}
      >
        تسجيل الخروج
      </button>
    </>
  );
}
