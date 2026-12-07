import { useEffect, useState } from 'react';
import JobsPage from './pages/JobsPage.jsx';
import JobPage from './pages/JobPage.jsx';
import ReferencesPage from './pages/ReferencesPage.jsx';
import EquipmentPage from './pages/EquipmentPage.jsx';

/**
 * Page switching by the part of the address after "#":
 *   #/                jobs list
 *   #/jobs/new        new job
 *   #/jobs/<id>/<n>   one job, at step n (1 Details, 2 Set points, 3 Readings, 4 Report)
 *   #/equipment       equipment register
 *   #/references      reference instruments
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

export default function App() {
  const path = useHashPath();
  const jobMatch = path.match(/^\/jobs\/([\w-]+)(?:\/(\d))?$/);

  let page;
  if (path === '/references') page = <ReferencesPage />;
  else if (path === '/equipment') page = <EquipmentPage />;
  else if (jobMatch) page = <JobPage key={jobMatch[1]} jobId={jobMatch[1] === 'new' ? null : jobMatch[1]} step={jobMatch[2] ? Number(jobMatch[2]) : 1} />;
  else page = <JobsPage />;

  return (
    <>
      <header className="topbar">
        <img src="/api/assets/agmp-logo.png" alt="Asia GMP" className="topbar-logo" />
        <span className="topbar-title">On-site Calibration (prototype)</span>
        <nav>
          <a href="#/" className={path === '/' || jobMatch ? 'active' : ''}>Jobs</a>
          <a href="#/equipment" className={path === '/equipment' ? 'active' : ''}>Equipment</a>
          <a href="#/references" className={path === '/references' ? 'active' : ''}>Reference instruments</a>
        </nav>
      </header>
      <main className="page">{page}</main>
    </>
  );
}
