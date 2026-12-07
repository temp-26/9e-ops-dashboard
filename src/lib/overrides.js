// Edit/Add/Delete support for the Claude-hosted preview of the dashboard.
// This layer does NOT exist in the real GitHub-Pages site (it has no backend) -- it only
// works here, where the `db` capability gives every viewer of this one link a shared,
// persistent store. Edits are kept as small overrides, applied on top of the sheet data
// read from the Excel, so the Excel stays the source of truth and nothing here is lost
// the next time the Excel is re-imported.
//
// Each FIELD map describes, for one entity, which 0-based column index in its sheet's raw
// row array holds each editable field (matching the real Excel's own column layout exactly).
// `key` is the field used to identify a row across sessions (Payroll No. where one exists).

export const ENTITIES = {
  dubai: {
    sheet: 'Dubai Details',
    label: 'Dubai staff',
    keyField: 'payroll',
    fields: {
      payroll: { col: 4, label: 'Payroll No.', type: 'text' },
      name: { col: 8, label: 'Employee Name', type: 'text', required: true },
      dept: { col: 3, label: 'Department', type: 'text', required: true },
      title: { col: 9, label: 'Job Title', type: 'text' },
      role: { col: 5, label: 'Role', type: 'text' },
      deptRole: { col: 6, label: 'Dept Role', type: 'text' },
      grading: { col: 7, label: 'Grading', type: 'number' },
      start: { col: 10, label: 'Start Date', type: 'date' },
      age: { col: 16, label: 'Age', type: 'number' },
      gender: { col: 17, label: 'Gender', type: 'select', options: ['Male', 'Female'] },
      nationality: { col: 18, label: 'Nationality', type: 'text' },
      manager: { col: 29, label: 'Line Manager (L1)', type: 'text' },
      exp: { col: 67, label: 'Total Years of Experience', type: 'number' },
      salary: { col: 38, label: 'Current Salary (AED)', type: 'number', mirrorCol: 70, required: true },
    },
    rowLen: 71,
  },
  india: {
    sheet: 'India Details',
    label: 'India staff',
    keyField: 'payroll',
    fields: {
      payroll: { col: 5, label: 'Payroll No.', type: 'text' },
      name: { col: 8, label: 'Employee Name', type: 'text', required: true },
      dept: { col: 4, label: 'Department', type: 'text', required: true },
      title: { col: 10, label: 'Job Title', type: 'text' },
      role: { col: 6, label: 'Role', type: 'text' },
      deptRole: { col: 11, label: 'Dept Role', type: 'text' },
      start: { col: 12, label: 'Start Date', type: 'date' },
      age: { col: 16, label: 'Age', type: 'number' },
      gender: { col: 17, label: 'Gender', type: 'select', options: ['Male', 'Female'] },
      manager: { col: 20, label: 'Line Manager', type: 'text' },
      exp: { col: 39, label: 'Total Years of Experience', type: 'number' },
      // Salary (col 23, 0-based) drives Access margin (col 24, at the standard 35% rate), the
      // salary+margin total (col 25), and — preserving whatever amortised-software figure (col
      // 26) the employee already has — the AB "billing cost" total HR uses everywhere (col 27).
      // Kept in step on save; see fieldsToPatch below.
      salary: { col: 23, label: 'Monthly Salary in AED', type: 'number', required: true },
    },
    rowLen: 28,
  },
  temp: {
    sheet: 'Temp Staff',
    label: 'Temp staff',
    keyField: 'name',
    fields: {
      name: { col: 7, label: 'Name', type: 'text', required: true },
      dept: { col: 5, label: 'Department', type: 'text', required: true },
      title: { col: 8, label: 'Designation', type: 'text' },
      company: { col: 4, label: 'Company', type: 'text' },
      location: { col: 6, label: 'Location', type: 'text' },
      contract: { col: 1, label: 'Contract', type: 'text' },
      start: { col: 2, label: 'Start Date', type: 'date' },
      end: { col: 3, label: 'End Date', type: 'date' },
      cost: { col: 9, label: 'Monthly Cost (AED)', type: 'number', required: true },
      status: { col: 11, label: 'Status', type: 'select', options: ['Active', 'Inactive'] },
    },
    rowLen: 12,
  },
  resigned: {
    sheet: 'Resigned & Terminated',
    label: 'Resigned / terminated',
    keyField: 'payroll',
    fields: {
      payroll: { col: 3, label: 'Payroll No.', type: 'text' },
      name: { col: 4, label: 'Employee Name', type: 'text', required: true },
      entity: { col: 0, label: 'Entity', type: 'select', options: ['Dubai', 'India'] },
      location: { col: 1, label: 'Location', type: 'text' },
      dept: { col: 2, label: 'Department', type: 'text', required: true },
      title: { col: 5, label: 'Job Title', type: 'text' },
      start: { col: 6, label: 'Start Date', type: 'date' },
      lwd: { col: 7, label: 'Last Working Day', type: 'date' },
      age: { col: 9, label: 'Age', type: 'number' },
      gender: { col: 10, label: 'Gender', type: 'select', options: ['Male', 'Female'] },
      nationality: { col: 11, label: 'Nationality', type: 'text' },
      salary: { col: 12, label: 'Monthly Salary (AED)', type: 'number' },
      type: { col: 19, label: 'Resigned / Terminated', type: 'select', options: ['Resigned', 'Terminated'] },
    },
    rowLen: 20,
  },
};

const dateToSerial = (iso) => {
  if (!iso) return null;
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(+d)) return null;
  return Math.round((d.getTime() - Date.UTC(1899, 11, 30)) / 86400000);
};

/**
 * Turns a form's { fieldName: value } map into a sparse { colIndex: rawCellValue } patch.
 * `currentRow` is the employee's existing computed record (as model.js builds it), when editing
 * an existing person — used only to preserve their amortised-software figure (see below).
 */
export function fieldsToPatch(kind, values, currentRow) {
  const ent = ENTITIES[kind];
  const patch = {};
  for (const [name, v] of Object.entries(values)) {
    const f = ent.fields[name];
    if (!f) continue;
    if (v === '' || v === null || v === undefined) { patch[f.col] = null; continue; }
    if (f.type === 'number') patch[f.col] = Number(v);
    else if (f.type === 'date') patch[f.col] = dateToSerial(v);
    else patch[f.col] = v;
    if (f.mirrorCol !== undefined) patch[f.mirrorCol] = patch[f.col];
  }
  // India: keep Access margin (col 24, the standard 35% rate), the salary+margin total
  // (col 25), and the AB "billing cost" total (col 27, = salary + margin + amortised software)
  // in step with salary. The amortised-software figure (col 26) is Finance's own line item —
  // this quick form doesn't ask for it, so it carries forward whatever the employee already had
  // (0 for a brand-new record) rather than guessing or discarding it.
  if (kind === 'india' && patch[23] !== undefined && patch[23] !== null) {
    const sal = patch[23];
    const margin = Math.round(sal * 0.35 * 100) / 100;
    const software = (currentRow && currentRow.salaryAed != null && currentRow.accessMargin != null && currentRow.salaryAccess != null)
      ? Math.max(0, currentRow.salaryAccess - currentRow.salaryAed - currentRow.accessMargin) : 0;
    patch[24] = margin;
    patch[25] = Math.round((sal + margin) * 100) / 100;
    patch[27] = Math.round((sal + margin + software) * 100) / 100;
  }
  return patch;
}

/** Reads a row's current field values back out, for pre-filling the edit form. */
export function rowToFields(kind, row) {
  const ent = ENTITIES[kind];
  const out = {};
  for (const [name, f] of Object.entries(ent.fields)) {
    let v = row?.[f.col] ?? null;
    if (f.type === 'date' && typeof v === 'string') v = v.slice(0, 10);
    out[name] = v ?? '';
  }
  return out;
}

function findRowIndex(cells, ent, key) {
  const kf = ent.fields[ent.keyField];
  return cells.findIndex((r, i) => i > 0 && String(r?.[kf.col] ?? '').trim() === String(key).trim());
}

/**
 * Applies a list of override docs (from the `overrides` db collection) onto a deep-cloned
 * copy of the raw sheets data (the shape data.js's loadRaw() expects). Returns a new object;
 * never mutates the input.
 */
export function applyOverrides(sheets, overrideDocs) {
  const out = {};
  for (const [name, s] of Object.entries(sheets)) out[name] = { cells: s.cells.map((r) => [...r]) };
  for (const doc of overrideDocs) {
    const ent = ENTITIES[doc.kind];
    if (!ent || !out[ent.sheet]) continue;
    const cells = out[ent.sheet].cells;
    const idx = findRowIndex(cells, ent, doc.key);
    if (doc.action === 'delete') {
      if (idx >= 0) cells.splice(idx, 1);
      continue;
    }
    if (idx >= 0) {
      const row = cells[idx];
      for (const [col, v] of Object.entries(doc.patch ?? {})) row[Number(col)] = v;
    } else {
      // New record: start from a blank row of the right width, apply the patch.
      const row = new Array(ent.rowLen).fill(null);
      for (const [col, v] of Object.entries(doc.patch ?? {})) row[Number(col)] = v;
      cells.push(row);
    }
  }
  return out;
}
