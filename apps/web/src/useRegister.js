import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';

/**
 * Equipment register, jobs list and profiles, loaded together (for Home and the Customers pages).
 * If they were loaded before, the page shows those at once and refreshes them in the background.
 */
const lastRegister = () => {
  const [equipment, jobs, profiles] = ['/equipment', '/jobs', '/profiles'].map((u) => api.last(u));
  return equipment && jobs && profiles ? { equipment, jobs, profiles } : null;
};

export function useRegister() {
  const [data, setData] = useState(lastRegister);
  const [error, setError] = useState('');
  const reload = useCallback(async () => {
    try {
      const [equipment, jobs, profiles] = await Promise.all([api.listEquipment(), api.listJobs(), api.profiles()]);
      setData({ equipment, jobs, profiles });
    } catch (e) {
      setError(e.message);
    }
  }, []);
  useEffect(() => { reload(); }, [reload]);
  return { data, error, reload };
}
