import { createApp } from './app.js';
import { config } from './config.js';
import { createStore } from './store.js';
import { seedEquipmentIfEmpty } from './seed/msd-drying-ovens.js';

const added = await seedEquipmentIfEmpty(createStore(config.dataDir));
if (added) console.log(`Added ${added} MSD drying ovens to the equipment register.`);

const app = createApp(config);

app.listen(config.port, () => {
  console.log(`Calibration API running at http://localhost:${config.port}/api`);
  console.log(`Data folder: ${config.dataDir}`);
});
