import { useRegister } from '../useRegister.js';
import { jobState, unitStatus, customersFrom, customerHref } from '../status.js';
import ErrorBox from '../components/ErrorBox.jsx';
import { BuildingIcon, ChevronIcon, PlusIcon, ArrowRightIcon } from '../components/icons.jsx';

const today = () => new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

/** Start page: jobs still open, and the customers to go to. */
export default function HomePage() {
  const { data, error } = useRegister();
  const open = data?.jobs.map((job) => ({ job, state: jobState(job) })).filter(({ state }) => state.key !== 'done').slice(0, 6) ?? [];
  const customers = data ? customersFrom(data.equipment) : [];

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Home</h1>
          <p className="muted">{today()}</p>
        </div>
        <span className="spacer" />
        <a className="button with-icon desktop-only" href="#/customers"><BuildingIcon /> Customers</a>
        <a className="button primary with-icon" href="#/jobs/new"><PlusIcon /> New job</a>
      </div>
      <ErrorBox message={error} />
      {!data && !error && <p className="muted">Loading…</p>}
      {data && (
        <div className="two-col">
          <section className="card">
            <h2>Continue where you left off</h2>
            {open.length === 0 && <p className="muted">No open jobs.</p>}
            {open.map(({ job, state }) => (
              <a key={job.id} className="row-link" href={`#/jobs/${job.id}/${state.step}`}>
                <div className="grow">
                  <b>{job.equipment.name}{job.equipment.tag ? ` ${job.equipment.tag}` : ''}</b>
                  <div className="muted small">{job.customer}{job.reportNo ? ` · Report ${job.reportNo}` : ''}</div>
                </div>
                <span className={`status ${state.key === 'signature' ? 'waiting' : 'progress'}`}>{state.label}</span>
                <span className="row-chevron"><ChevronIcon /></span>
              </a>
            ))}
            <a className="button with-icon more-button" href="#/jobs">All jobs <ArrowRightIcon /></a>
          </section>
          <section className="card">
            <h2>Customers</h2>
            {customers.length === 0 && <p className="muted">No customers yet.</p>}
            {customers.map((c) => {
              const calibrated = c.units.filter((u) => unitStatus(u, data.jobs).key === 'calibrated').length;
              return (
                <a key={c.name} className="tile-link" href={customerHref(c.name)}>
                  <span className="tile-icon"><BuildingIcon /></span>
                  <div className="grow">
                    <b>{c.name}</b>
                    <div className="muted small">{c.units.length} unit{c.units.length === 1 ? '' : 's'} · {calibrated} calibrated</div>
                  </div>
                  <ChevronIcon />
                </a>
              );
            })}
            <a className="button add with-icon more-button" href="#/customers/new"><PlusIcon /> Add customer</a>
          </section>
        </div>
      )}
    </>
  );
}
