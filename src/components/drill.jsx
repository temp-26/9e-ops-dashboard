import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { fmtDate } from '../lib/data.js';
import { DetailTable, Pill, fmtInt, tenure } from './ui.jsx';
import { useSalary, MASK } from '../lib/auth.jsx';
import { useEdit } from '../lib/editCtx.jsx';
import { ENTITIES } from '../lib/overrides.js';
import EditRecord from './EditRecord.jsx';

// Which entity (ENTITIES key in overrides.js) a drill list's rows edit as, and which
// entity/entities "+ Add" on that list offers.
const KIND_OPTIONS = { temps: ['temp'], leavers: ['resigned'], people: ['dubai', 'india'], mixed: ['dubai', 'india', 'temp'], salary: ['dubai', 'india'], salaryAccess: ['india'] };
const rowEntityKind = (viewKind, row) => {
  if (viewKind === 'temps') return 'temp';
  if (viewKind === 'leavers') return 'resigned';
  if (viewKind === 'salaryAccess') return 'india'; // the 35% Access list is India-only
  if (viewKind === 'mixed') return row.kind === 'Temp' ? 'temp' : (row.entity === 'India' ? 'india' : 'dubai');
  return row.entity === 'India' ? 'india' : 'dubai'; // people, salary
};

// ---- Click-through lists ("who are these people?") ------------------------
const DrillCtx = createContext(() => {});
export const useDrill = () => useContext(DrillCtx);

const d = (v) => (v ? fmtDate(v) : '—');
const startCell = (p) => (p.start ? fmtDate(p.start) : String(p.startRaw ?? 'TBC'));

// Column presets. `kind` decides which one a list uses.
const COLS = {
  people: [
    { key: 'payroll', label: 'Payroll No.' }, { key: 'name', label: 'Employee Name' },
    { key: 'entity', label: 'Entity' }, { key: 'location', label: 'Location' }, { key: 'dept', label: 'Department' },
    { key: 'title', label: 'Job Title' }, { key: 'gender', label: 'Gender', render: (p) => p.gender ?? '—' },
    { key: 'start', label: 'Start Date', render: startCell, text: startCell },
  ],
  leavers: [
    { key: 'payroll', label: 'Payroll No.' }, { key: 'name', label: 'Employee Name' },
    { key: 'entity', label: 'Entity' }, { key: 'dept', label: 'Department' }, { key: 'title', label: 'Job Title' },
    { key: 'start', label: 'Start Date', render: (p) => d(p.start), text: (p) => d(p.start) },
    { key: 'lwd', label: 'Last Working Day', render: (p) => (p.lwd ? fmtDate(p.lwd) : String(p.lwdRaw ?? '—')), text: (p) => d(p.lwd) },
    { key: 'tenure', label: 'Tenure', render: (p) => tenure(p.start, p.lwd), text: (p) => tenure(p.start, p.lwd) },
    { key: 'type', label: 'Type', render: (p) => <Pill tone={p.type === 'Termination' ? 'red' : 'muted'}>{p.type}</Pill>, text: (p) => p.type },
  ],
  temps: [
    { key: 'name', label: 'Name' }, { key: 'location', label: 'Location' }, { key: 'dept', label: 'Department' },
    { key: 'title', label: 'Designation' }, { key: 'company', label: 'Company' }, { key: 'contract', label: 'Contract' },
    { key: 'start', label: 'Start', render: startCell, text: startCell },
    { key: 'cost', label: 'Monthly Cost (AED)', num: true, money: true, render: (t) => (t.costMissing ? '—' : fmtInt(t.cost)) },
  ],
  mixed: [
    { key: 'kind', label: 'Type', render: (p) => <Pill tone={p.kind === 'Temp' ? 'muted' : 'good'}>{p.kind}</Pill>, text: (p) => p.kind },
    { key: 'name', label: 'Name' }, { key: 'location', label: 'Location' }, { key: 'dept', label: 'Department' },
    { key: 'title', label: 'Job Title' }, { key: 'start', label: 'Start Date', render: startCell, text: startCell },
  ],
  salary: [
    { key: 'payroll', label: 'Payroll No.' }, { key: 'name', label: 'Employee Name' }, { key: 'entity', label: 'Entity' },
    { key: 'dept', label: 'Department' }, { key: 'title', label: 'Job Title' },
    { key: 'amount', label: 'Monthly Salary (AED)', num: true, money: true, render: (p) => (p.amount === null || p.amount === undefined ? '—' : fmtInt(p.amount)) },
  ],
  // India's Access cost (column AB in the Excel — Salary + Access margin + amortised software,
  // confirmed by HR as the figure to use), segregated from the base salary it's calculated on
  // (and the combined total), rather than one ambiguous "amount" column.
  salaryAccess: [
    { key: 'payroll', label: 'Payroll No.' }, { key: 'name', label: 'Employee Name' }, { key: 'dept', label: 'Department' }, { key: 'title', label: 'Job Title' },
    { key: 'salaryOnly', label: 'Salary (AED)', num: true, money: true, render: (p) => fmtInt(p.salaryOnly) },
    { key: 'amount', label: 'Access cost (AED)', num: true, money: true, render: (p) => fmtInt(p.amount) },
    { key: 'total', label: 'Total incl. Access (AED)', num: true, money: true, render: (p) => fmtInt(p.total) },
  ],
};

/** Mark FTE/temp for the "mixed" list. */
export const asMixed = (people = [], temps = []) => [
  ...people.map((p) => ({ ...p, kind: 'FTE' })),
  ...temps.map((t) => ({ ...t, kind: 'Temp', entity: t.country, payroll: '' })),
];

const PROFILE = [
  ['Payroll No.', 'payroll'], ['Entity', 'entity'], ['Location', 'location'], ['Department', 'dept'],
  ['Job Title', 'title'], ['Role', 'role'], ['Grade', 'grading'], ['Gender', 'gender'], ['Nationality', 'nationality'],
  ['Age', 'age'], ['Total experience (yrs)', 'exp'], ['Line manager', 'manager'], ['Company', 'company'], ['Contract', 'contract'],
];

function Profile({ p, onBack }) {
  const { visible } = useSalary();
  const pay = (v) => (visible ? v : MASK);
  const rows = PROFILE.filter(([, k]) => p[k] !== undefined && p[k] !== null && p[k] !== '');
  return (
    <div className="profile">
      <button className="link" onClick={onBack}>← Back to list</button>
      <h3>{p.name}</h3>
      <dl>
        {rows.map(([label, k]) => (
          <div key={k}><dt>{label}</dt><dd>{typeof p[k] === 'number' && k === 'exp' ? p[k].toFixed(1) : String(p[k])}</dd></div>
        ))}
        <div><dt>Start date</dt><dd>{startCell(p)}</dd></div>
        {p.lwd !== undefined && <div><dt>Last working day</dt><dd>{p.lwd ? fmtDate(p.lwd) : String(p.lwdRaw ?? '—')}</dd></div>}
        {p.type && <div><dt>Leaving type</dt><dd>{p.type}</dd></div>}
        {p.amount !== undefined && <div><dt>Monthly salary (AED)</dt><dd>{pay(p.amount === null ? '—' : fmtInt(p.amount))}</dd></div>}
        {p.cost !== undefined && p.kind !== 'FTE' && p.entity !== 'Dubai' && p.entity !== 'India' && <div><dt>Monthly cost (AED)</dt><dd>{pay(p.costMissing ? '—' : fmtInt(p.cost))}</dd></div>}
      </dl>
    </div>
  );
}

function Drawer({ view, onClose }) {
  const { visible } = useSalary();
  const { editMode, ready: editReady } = useEdit();
  const [person, setPerson] = useState(null);
  const [editing, setEditing] = useState(null); // null | 'new' | a row being edited
  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  if (!view) return null;
  // The "Name" column linkifies to open a person's profile. It sits at a different index
  // per list: the "temps" preset lists Name first (index 0); every other preset (people,
  // leavers, mixed, salary) lists Name second (index 1, after Payroll No. or Type). This was
  // previously `i === 1 || (view.kind === 'temps' && i === 0)`, which ALSO matched index 1 for
  // "temps" -- that index is the Location column there, so Location was being overwritten with
  // the same name-link renderer and showing the person's name instead of their location.
  const nameIdx = view.kind === 'temps' ? 0 : 1;
  const canEdit = editMode && editReady && KIND_OPTIONS[view.kind];
  let cols = (COLS[view.kind] ?? COLS.people).map((c) => (c.money && !visible ? { ...c, render: () => MASK, text: () => MASK } : c)).map((c, i) => (i === nameIdx
    ? { ...c, render: (r) => <button className="name-link" onClick={() => setPerson(r)}>{r.name}</button>, text: (r) => r.name }
    : c));
  if (canEdit) {
    cols = [...cols, { key: '_edit', label: '', render: (r) => <button type="button" className="edit-row-btn" onClick={() => setEditing(r)} title="Edit this record">Edit</button> }];
  }
  return (
    <div className="drawer-back" onClick={onClose}>
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={view.title} onClick={(e) => e.stopPropagation()}>
        <header className="drawer-head">
          <div>
            {view.eyebrow && <div className="eyebrow">{view.eyebrow}</div>}
            <h2>{view.title}</h2>
            <p className="muted">{view.rows.length} {view.rows.length === 1 ? 'record' : 'records'}{view.note ? ` · ${view.note}` : ''}</p>
          </div>
          <div className="drawer-head-actions">
            {canEdit && <button type="button" className="edit-btn primary" onClick={() => setEditing('new')}>+ Add</button>}
            <button className="close" onClick={onClose} aria-label="Close">✕</button>
          </div>
        </header>
        <div className="drawer-body">
          {person ? <Profile p={person} onBack={() => setPerson(null)} />
            : <DetailTable columns={cols} rows={view.rows} maxHeight="none" empty="Nobody in this group." />}
        </div>
      </aside>
      {editing === 'new' && <EditRecord kindOptions={KIND_OPTIONS[view.kind] ?? ['dubai']} onClose={() => setEditing(null)} />}
      {editing && editing !== 'new' && (() => {
        const kind = rowEntityKind(view.kind, editing);
        const existingKey = editing[ENTITIES[kind].keyField];
        return <EditRecord kindOptions={[kind]} row={editing} existingKey={existingKey} onClose={() => setEditing(null)} />;
      })()}
    </div>
  );
}

export function DrillProvider({ children }) {
  const [view, setView] = useState(null);
  const open = useCallback((title, rows, kind = 'people', extra = {}) => setView({ title, rows, kind, ...extra, id: Date.now() }), []);
  const close = useCallback(() => setView(null), []);
  return (
    <DrillCtx.Provider value={open}>
      {children}
      <Drawer key={view?.id ?? 0} view={view} onClose={close} />
    </DrillCtx.Provider>
  );
}

/** A number that opens a list when clicked. */
export function Num({ rows, title, kind, extra, children, className = '' }) {
  const open = useDrill();
  if (!rows || !rows.length) return <span className={className}>{children}</span>;
  return <button className={`num-link ${className}`} onClick={() => open(title, rows, kind, extra)}>{children}</button>;
}
