import { createApp } from './app.js';
import { config } from './config.js';
import { createStore } from './store.js';
import { createPool } from './db/pool.js';
import { seedEquipmentIfEmpty } from './seed/msd-drying-ovens.js';

let pool;
try {
  pool = createPool(config.databaseUrl);
  await pool.query('SELECT 1 FROM osc_migrations LIMIT 1');
} catch (err) {
  console.error(err.code === '42P01' ? 'The database is not set up yet. Run: npm run db:migrate' : `Cannot reach the database: ${err.message}`);
  process.exit(1);
}

const store = createStore(pool);
const added = await seedEquipmentIfEmpty(store);
if (added) console.log(`Added ${added} MSD unit${added === 1 ? '' : 's'} to the equipment register.`);

const app = createApp({ store, maxUploadBytes: config.maxUploadBytes });

app.listen(config.port, () => {
  console.log(`Calibration API running at http://localhost:${config.port}/api`);
  console.log(`Database: ${new URL(config.databaseUrl).host}`);
});
