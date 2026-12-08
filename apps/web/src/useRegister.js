import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';

/** Equipment register, jobs list and profiles, loaded together (for Home and the Customers pages). */
export function useRegister() {
  const [data, setData] = useState(null);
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
