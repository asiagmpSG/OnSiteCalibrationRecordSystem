import { useEffect, useState } from 'react';
import JobsPage from './pages/JobsPage.jsx';
import JobPage from './pages/JobPage.jsx';
import ReferencesPage from './pages/ReferencesPage.jsx';
import HomePage from './pages/HomePage.jsx';
import CustomersPage from './pages/CustomersPage.jsx';
import UnitPage from './pages/UnitPage.jsx';
import EmployeesPage from './pages/EmployeesPage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import ServiceReportPage from './pages/ServiceReportPage.jsx';
import { api } from './api.js';
import { HomeIcon, BuildingIcon, JobsIcon, ThermometerIcon, PeopleIcon, MenuIcon, ClearIcon, LogoutIcon } from './components/icons.jsx';
import BrandLogo from './components/BrandLogo.jsx';

/**
 * Page switching by the part of the address after "#":
 *   #/                          home
 *   #/customers                 customers ("#/customers/new" adds one)
 *   #/customers/<name>          one customer: equipment types
 *   #/customers/<name>/<type>   the units of one type (e.g. drying ovens)
 *   #/equipment/<id>            one unit: details, status, history
 *   #/jobs                      jobs list
 *   #/jobs/new                  new job ("?equipment=<id>" chooses the unit)
 *   #/jobs/<id>/<n>             one job, at step n (1 Details, 2 Set points, 3 Readings, 4 Report)
 *   #/jobs/<id>/service-report  the job's service report, edited on the page
 *   #/references                reference instruments
 *   #/employees                 employees (engineers, approving officers) and their signatures
 * No routing library needed for a few pages.
 */
function useHashPath() {
  const read = () => window.location.hash.replace(/^#/, '') || '/';
  const [path, setPath] = useState(read);
  useEffect(() => {
    const onChange = () => setPath(read());
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return path;
}

/** Everything needs a login: check who is logged in first, show the login page if nobody. */
export default function App() {
  const [user, setUser] = useState(undefined); // undefined = checking, null = logged out
  useEffect(() => {
    api.me().then(setUser).catch(() => setUser(null));
    const onLoggedOut = () => setUser(null);
    window.addEventListener('agmp:logged-out', onLoggedOut);
    return () => window.removeEventListener('agmp:logged-out', onLoggedOut);
  }, []);

  if (user === undefined) return null;
  if (user === null) return <LoginPage onLogin={setUser} />;
  return <Shell user={user} onLogout={async () => { await api.logout().catch(() => {}); setUser(null); }} />;
}

function Shell({ user, onLogout }) {
  const fullPath = useHashPath();
  const [path, query = ''] = fullPath.split('?');
  const params = new URLSearchParams(query);
  const jobMatch = path.match(/^\/jobs\/([\w-]+)(?:\/(\d|report))?$/);
  const customerMatch = path.match(/^\/customers\/([^/]+)(?:\/([^/]+))?$/);
  const unitMatch = path.match(/^\/equipment\/([\w-]+)$/);
  const serviceMatch = path.match(/^\/jobs\/([\w-]+)\/service-report$/);

  let page;
  if (path === '/references') page = <ReferencesPage />;
  else if (path === '/employees') page = <EmployeesPage />;
  else if (path === '/jobs') page = <JobsPage />;
  else if (serviceMatch) page = <ServiceReportPage key={serviceMatch[1]} jobId={serviceMatch[1]} />;
  else if (path === '/customers' || path === '/equipment') page = <CustomersPage key="all" />;
  else if (path === '/customers/new') page = <CustomersPage key="new" adding />;
  else if (customerMatch) {
    const customer = decodeURIComponent(customerMatch[1]);
    const type = customerMatch[2] ? decodeURIComponent(customerMatch[2]) : null;
    page = <CustomersPage key={`${customer}/${type}`} customer={customer} type={type} />;
  } else if (unitMatch) page = <UnitPage key={unitMatch[1]} id={unitMatch[1]} />;
  else if (jobMatch) {
    // Keyed by job (not by step): moving between steps keeps the page and its data instead of loading it all again.
    page = <JobPage key={`job-${jobMatch[1]}-${params.get('equipment') ?? ''}`} jobId={jobMatch[1] === 'new' ? null : jobMatch[1]} step={jobMatch[2] === 'report' ? 'report' : jobMatch[2] ? Number(jobMatch[2]) : 1} presetEquipmentId={params.get('equipment')} />;
  } else page = <HomePage />;

  const customersActive = path.startsWith('/customers') || path.startsWith('/equipment');
  const jobsActive = path === '/jobs' || Boolean(jobMatch) || Boolean(serviceMatch);

  // Phones: the menu is a drawer from the right (design board S). It closes on navigation,
  // on Escape, and when the dimmed page behind it is tapped.
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => { setMenuOpen(false); }, [fullPath]);
  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setMenuOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  return (
    <div className={`shell${menuOpen ? ' menu-open' : ''}`}>
      <header className="mobile-bar">
        <a href="#/" className="mobile-brand"><BrandLogo height={26} tone="light" oneLine /></a>
        <button type="button" className="menu-button" aria-label="Open menu" aria-expanded={menuOpen} aria-controls="main-menu" onClick={() => setMenuOpen(true)}>
          <MenuIcon />
        </button>
      </header>
      <div className="drawer-overlay" aria-hidden="true" onClick={() => setMenuOpen(false)} />
      <nav className="sidebar" id="main-menu" aria-label="Main">
        <button type="button" className="drawer-close" aria-label="Close menu" onClick={() => setMenuOpen(false)}><ClearIcon /></button>
        <a href="#/" className="sidebar-brand">
          <BrandLogo height={40} tone="light" />
        </a>
        <div className="side-group">Work</div>
        <a href="#/" className={`side-link ${path === '/' ? 'active' : ''}`}><HomeIcon /> Home</a>
        <a href="#/customers" className={`side-link ${customersActive ? 'active' : ''}`}><BuildingIcon /> Customers</a>
        <a href="#/jobs" className={`side-link ${jobsActive ? 'active' : ''}`}><JobsIcon /> Jobs</a>
        <div className="side-group">Setup</div>
        <a href="#/references" className={`side-link ${path === '/references' ? 'active' : ''}`}><ThermometerIcon /> Reference instruments</a>
        <a href="#/employees" className={`side-link ${path === '/employees' ? 'active' : ''}`}><PeopleIcon /> Employees</a>
        <div className="sidebar-user">
          <span className="avatar" aria-hidden="true">{(user.name || '?').trim().charAt(0).toUpperCase()}</span>
          <div className="who"><b>{user.name}</b><span>{user.roleLabel}</span></div>
          <button type="button" className="logout" onClick={onLogout} aria-label="Log out" title="Log out">
            <LogoutIcon />
          </button>
        </div>
        <div className="sidebar-foot">Prototype · data saved in the database</div>
      </nav>
      <main className="page">{page}</main>
    </div>
  );
}
