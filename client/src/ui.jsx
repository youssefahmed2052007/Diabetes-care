import { NavLink } from 'react-router-dom';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';

export const fmt = (d, o = { day: 'numeric', month: 'short' }) => new Date(d).toLocaleDateString('ar-EG', o);

export function Shell({ items, footer, children }) {
  return (
    <div className="shell">
      <main className="main">{children}</main>
      <aside className="side">
        <div className="logo">🩺</div>
        <nav>
          {items.map((i) => i.to
            ? <NavLink key={i.label} to={i.to} end={i.end} className={({ isActive }) => 'nav' + (isActive || i.active ? ' on' : '')}><span>{i.icon}</span>{i.label}</NavLink>
            : i.action ? <button key={i.label} type="button" className="nav nav-action" onClick={i.action}><span>{i.icon}</span>{i.label}</button>
            : <span key={i.label} className="nav dim" title="قريبًا"><span>{i.icon}</span>{i.label}</span>)}
        </nav>
        <div className="foot">{footer}</div>
      </aside>
    </div>
  );
}

export const Card = ({ title, action, children, className = '' }) => (
  <section className={'card ' + className}>
    {(title || action) && <div className="card-h"><h3>{title}</h3>{action}</div>}
    {children}
  </section>
);

export const Stat = ({ label, value, unit, tone = 'teal', icon }) => (
  <div className={'card stat ' + tone}>
    <div className="ico">{icon}</div>
    <div><div className="muted">{label}</div><div className="big">{value}{unit && <small> {unit}</small>}</div></div>
  </div>
);

export function GlucoseChart({ data, height = 280, labelDays = false }) {
  const rows = data.map((r) => ({ ...r, label: fmt(r.date, labelDays ? { weekday: 'long' } : undefined) }));
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={rows} margin={{ top: 20, right: 10, left: 0, bottom: 0 }}>
        <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#1f9d9a" stopOpacity={0.25} /><stop offset="100%" stopColor="#1f9d9a" stopOpacity={0} /></linearGradient></defs>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e3e8ec" />
        <XAxis dataKey="label" reversed tick={{ fontSize: 12 }} interval="preserveStartEnd" />
        <YAxis orientation="right" domain={[60, 200]} tick={{ fontSize: 12 }} />
        <Tooltip formatter={(v) => [`${v} mg/dL`, 'السكر']} />
        <Area type="monotone" dataKey="value" stroke="#1f9d9a" strokeWidth={2.5} fill="url(#g)" dot={{ r: 4, fill: '#1f9d9a' }} label={labelDays ? { position: 'top', fontSize: 12, fontWeight: 700 } : false} />
      </AreaChart>
    </ResponsiveContainer>
  );
}
