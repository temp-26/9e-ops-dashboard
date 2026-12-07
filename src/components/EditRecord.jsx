import { useState } from 'react';
import { ENTITIES, fieldsToPatch, rowToFields } from '../lib/overrides.js';
import { useEdit } from '../lib/editCtx.jsx';

/**
 * Add/edit/delete form for one record. `kindOptions` lets the caller offer a choice of
 * entity (e.g. a mixed Dubai+India list); `row`/`existingKey` are present only when editing.
 */
export default function EditRecord({ kindOptions, row, existingKey, onClose }) {
  const { saveRecord, deleteRecord } = useEdit();
  const [kind, setKind] = useState(kindOptions[0]);
  const ent = ENTITIES[kind];
  const [values, setValues] = useState(() => (row ? rowToFields(kind, row) : {}));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const set = (name, v) => setValues((s) => ({ ...s, [name]: v }));

  const missing = Object.entries(ent.fields).filter(([name, f]) => f.required && !String(values[name] ?? '').trim());

  const save = async (e) => {
    e.preventDefault();
    if (missing.length) { setErr(`Fill in: ${missing.map(([, f]) => f.label).join(', ')}`); return; }
    setBusy(true); setErr('');
    try {
      const patch = fieldsToPatch(kind, values, row);
      const key = existingKey || String(values[ent.keyField] || '').trim() || `NEW-${Date.now()}`;
      await saveRecord(kind, key, patch);
      onClose();
    } catch (e2) {
      setErr(e2?.message || 'Could not save.');
    } finally { setBusy(false); }
  };

  const remove = async () => {
    if (!existingKey) return;
    if (!window.confirm(`Remove ${row?.name ?? 'this record'} from ${ent.label}? This is undone by re-adding it.`)) return;
    setBusy(true); setErr('');
    try { await deleteRecord(kind, existingKey); onClose(); } catch (e2) { setErr(e2?.message || 'Could not delete.'); }
    finally { setBusy(false); }
  };

  return (
    <div className="edit-modal-back" onClick={onClose}>
      <form className="edit-modal" onClick={(e) => e.stopPropagation()} onSubmit={save}>
        <header>
          <h3>{existingKey ? `Edit – ${row?.name ?? ''}` : `Add – ${ent.label}`}</h3>
          <button type="button" className="close" onClick={onClose} aria-label="Close">✕</button>
        </header>
        {kindOptions.length > 1 && !existingKey && (
          <label className="field">
            <span>List</span>
            <select value={kind} onChange={(e) => setKind(e.target.value)}>
              {kindOptions.map((k) => <option key={k} value={k}>{ENTITIES[k].label}</option>)}
            </select>
          </label>
        )}
        <div className="edit-fields">
          {Object.entries(ent.fields).map(([name, f]) => (
            <label className="field" key={name}>
              <span>{f.label}{f.required ? ' *' : ''}</span>
              {f.type === 'select' ? (
                <select value={values[name] ?? ''} onChange={(e) => set(name, e.target.value)}>
                  <option value="">—</option>
                  {f.options.map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              ) : (
                <input type={f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : 'text'}
                  value={values[name] ?? ''} onChange={(e) => set(name, e.target.value)} />
              )}
            </label>
          ))}
        </div>
        {err && <p className="edit-error" role="alert">{err}</p>}
        <footer>
          {existingKey && <button type="button" className="edit-btn danger" onClick={remove} disabled={busy}>Delete</button>}
          <span style={{ flex: 1 }} />
          <button type="button" className="edit-btn" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="edit-btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        </footer>
      </form>
    </div>
  );
}
