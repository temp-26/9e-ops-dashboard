import { useState } from 'react';
import { REDUCTION, REDUCTION_DATE, sameDeptCost } from '../lib/model.js';
import { fmtDate } from '../lib/data.js';
import { Card, Kpi, DataTable, Toggle, fmtNum } from '../components/ui.jsx';
import { Bars, SAL } from '../components/charts.jsx';
import { useDrill, asMixed } from '../components/drill.jsx';
import { useSalary } from '../lib/auth.jsx';

/** Departmental cost projection, Jan–Dec, shown at the bottom of the Salaries tab. */
export default function CostProjection({ m, basis }) {
  const cp = m.costProjection(basis);
  const open = useDrill();
  const { money } = useSalary();
  const ent = ['Dubai', 'India', null];
  const [sec, setSec] = useState(2);
  const s = cp.sections[sec];
  const totals = cp.sections.map((x) => x.rows[x.rows.length - 1]);
  const first = cp.months[0];
  const last = cp.months[cp.months.length - 1];
  const cur = m.months[m.months.length - 1]; // the as-of month
  // The 01-Jun-26 Dubai salary cut was a temporary measure, in effect for Jun-Aug 2026 only,
  // reversed company-wide from Sep-2026 — it is not an ongoing reduction. Show the actual
  // historical amount saved during those 3 months (not a forward projection of a cut that no
  // longer applies).
  const historicalCutSaving = REDUCTION.reduce(
    (s, r) => s + (r.reducedAmount ?? Math.max(0, (r.current ?? 0) - (r.reduced ?? r.current ?? 0))), 0,
  ) * 3;
  const chart = cp.months.map((mo, i) => ({
    name: mo.label, projected: mo.projected, partial: mo.partial,
    Dubai: totals[0].byMonth[i], India: totals[1].byMonth[i],
    Other: (() => { const v = totals[2].byMonth[i] - totals[0].byMonth[i] - totals[1].byMonth[i]; return v >= 1 ? v : 0; })(),
  }));
  const hasOther = chart.some((r) => r.Other > 0.5);
  const monthHead = (mo) => `${mo.label}${mo.projected ? ' *' : ''}`;
  // Staff actually on board in a given month (mirrors Salaries.jsx's own staffOf), so clicking a
  // bar opens the people behind THAT month's figure, not just today's -- and like every other
  // chart in the dashboard, the list it opens supports Add/Edit/Delete (see drill.jsx).
  const staffOf = (mo) => (mo.projected
    ? [...m.active, ...m.joiningLater.filter((p) => p.start && p.start <= mo.end)]
    : m.peopleAt(mo.end));
  const onBarClick = (row, key) => {
    const mo = cp.months.find((x) => x.label === row.name);
    if (!mo) return;
    const tag = `${mo.label}${mo.projected ? ' (projected)' : ''}`;
    if (key === 'Other') {
      open(`Other-location temp staff · ${tag}`, m.activeTemps.filter((t) => t.country !== 'UAE' && t.country !== 'India'), 'temps');
      return;
    }
    const entity = key === 'Dubai' ? 'Dubai' : 'India';
    const ppl = staffOf(mo).filter((p) => p.entity === entity).map((p) => ({ ...p, amount: m.salary(p, mo.start, basis) }));
    const tmp = m.activeTemps.filter((t) => t.country === (entity === 'Dubai' ? 'UAE' : 'India'));
    open(`${entity} – staff & temps · ${tag}`, asMixed(ppl, tmp), 'mixed', { eyebrow: `Cost Projection · ${tag}` });
  };
  const cols = [
    { key: 'dept', label: 'Department', render: (r) => {
      const e = ent[sec];
      const same = (d) => r.isTotal || sameDeptCost(d, r.dept);
      const ppl = m.active.filter((p) => (!e || p.entity === e) && same(p.dept)).map((p) => ({ ...p, amount: m.salary(p, m.asOf, basis) }));
      const tmp = m.activeTemps.filter((t) => (!e || (e === 'Dubai' ? t.country === 'UAE' : t.country === 'India')) && same(t.dept));
      return <button className="name-link" onClick={() => open(`${r.dept} – staff and temps`, asMixed(ppl, tmp), 'mixed', { eyebrow: `${s.title} · as of ${fmtDate(m.asOf)}` })}>{r.dept}</button>;
    } },
    { key: 'perm', label: 'Permanent (AED)', num: true, render: (r) => money(r.perm) },
    { key: 'temp', label: 'Temp (AED)', num: true, render: (r) => money(r.temp) },
    { key: 'base', label: 'Monthly Base (AED)', num: true, render: (r) => money(r.base) },
    ...cp.months.map((mo, i) => ({ key: `m${i}`, label: monthHead(mo), num: true, render: (r) => money(r.byMonth[i]) })),
    { key: 'total', label: `Total Jan–Dec ${m.year}`, num: true, render: (r) => money(r.total) },
  ];

  return (
    <>
      <div className="section-head sub">
        <div className="eyebrow">{`${first.label.slice(0, 3)} to ${last.label} · AED`}</div>
        <h2>Cost Projection</h2>
        {cp.fromExcel && (
          <p className="hint cost-projection-source">
            Finance&rsquo;s own month-by-month forecast, exactly as entered in the Excel&rsquo;s &ldquo;Cost
            Projection&rdquo; sheet — edit a month&rsquo;s cell there to update both this section and the
            Monthly salaries chart above, which now mirrors it too.
          </p>
        )}
      </div>
      <div className="kpis">
        <Kpi accent label={`Combined total Jan–Dec ${m.year}`} value={`AED ${money(totals[2].total)}`} />
        <Kpi label={`Combined monthly base · ${cur.label}`} value={`AED ${money(totals[2].base)}`} sub="Permanent + temp, as of today" />
        <Kpi label={`Dubai salary cut (eff ${fmtDate(REDUCTION_DATE)}) — total saved, Jun–Aug 2026`} value={`AED ${money(historicalCutSaving, (v) => fmtNum(v, 2))}`} sub="Temporary measure, reversed company-wide from Sep-2026" />
        <Kpi label={`Ongoing saving today · ${cur.label}`} value={`AED ${money(cp.saving, (v) => fmtNum(v, 2))}`} sub="AED 0 — the cut is no longer in effect" />
      </div>
      <Card title="Projected monthly cost" eyebrow={`AED · stacked by entity · ${first.label} to ${last.label} · click a bar to see or edit who's in it`}>
        <Bars data={chart} cat="name" stacked money height={300} onBarClick={onBarClick} series={[
          { key: 'Dubai', label: 'Dubai (UAE)', color: SAL.uae }, { key: 'India', label: 'India', color: SAL.india },
          ...(hasOther ? [{ key: 'Other', label: 'Other-location temp (UK)', color: SAL.other }] : []),
        ]} />
      </Card>
      <Card title={s.title} aside={<Toggle label="Entity" value={sec} onChange={setSec} options={cp.sections.map((x, i) => ({ value: i, label: x.title.split(' (')[0] }))} />}>
        <DataTable dense columns={cols} rows={s.rows.map((r) => ({ ...r, _total: r.isTotal }))} />
        <p className="hint">* Projected month. Permanent, Temp and Monthly Base are as of {fmtDate(m.asOf)}. Click a department to see the people.</p>
      </Card>
    </>
  );
}
