# Asia GMP On-Site Calibration System

Prototype for MSD drying ovens, Performance Check of MSD WI-4930 (5.5.4): enter a job, upload or type the
reference readings, choose the recording window, see the results, and print the calibration report to PDF
from the browser. The Accuracy Calibration (WI-4930 5.5.3) is done on MSD's own form and is not part of this app.

## Requirements

- Node.js 22.12 or later. Nothing else: data is saved as files on your computer.
- Chrome or Edge (Firefox also works).

## Setup (once, and again after new packages are added)

```bash
npm install
npm test
```

## Use the app

Open two terminals in this folder:

```bash
# Terminal 1: the server (port 4000)
npm run dev:api

# Terminal 2: the screens (port 5173)
npm run dev:web
```

Then open **http://localhost:5173** in Chrome. Stop either with Ctrl+C.
Both restart by themselves when you save a code file.

Typical order for a new job:

1. **Equipment** (once): the 8 MSD drying ovens are added the first time the server starts.
   Fill in missing manufacturer / serial numbers, or add more equipment.
2. **Reference instruments** (once): name, serial, certificate no., due date, which file type it produces,
   and how the method text names it (e.g. "Reference RTD", "thermocouple sensor").
   Upload its certificate pages as JPEG/PNG.
2b. **Employees** (once): each calibration engineer / approving officer with their name, the name printed on
   reports and certificates, and a signature image (PNG or JPEG). In step 1 of a job they are chosen from a list.
3. **Jobs → New job**. The job goes in four steps (Back / Next, or click a step at the top):
   - **1 Details**: choose the equipment type (Drying Oven), then its ID (e.g. DOK55);
     the customer and equipment details fill in. Type the report and job numbers, the calibration date
     (the recalibration date follows: + 1 year − 1 day), engineer and approver.
   - **2 Set points**: choose **3 h** or **4 h** recording per set point (10-minute interval).
     Click "Performance Check (50 ± 2, 105 ± 2, 300 ± 6 °C)", or add them one by one.
     The pencil changes a set point's reference instrument (until data is added).
   - **3 Readings**, one set point at a time (tabs at the top). Choose **Upload instrument file**
     or **Enter readings manually** (a spreadsheet-style grid: Enter adds a row 10 minutes on,
     paste time + reading from Excel, **Seconds** shows hh:mm:ss). Once data is in, it shows as a
     summary card; **Replace data** starts again.
     The recording window is set by the app and can't be changed by hand: it is the most stable
     3 (or 4) hours of all the readings: the smallest spread (highest − lowest reading); windows with
     every reading within tolerance come first; on a tie, the earliest. It ends at the reading closest to 3 (or 4) hours
     after its start. Fake test recordings for this are in test-data/auto-start (see EXPECTED.md there). It shows as **START → END**;
     **Show all readings** lists the readings with the window shaded and START / END marked.
     If the app can't find a stable 3 (or 4) hours, the set point has no window and no results.
   - **4 Report**: the results of all set points and anything to check. The method and results text
     in the report are always generated in the issued wording; "within ± … °C" only when every reading is within tolerance.
4. **Sign**: on the report page, click the dashed **Click to sign** box above a name; the employee's signature
   image appears there (and prints). The boxes and **Remove signature** only show on screen, never in print.
   Choosing a different engineer or approving officer in step 1 removes their signature.
5. **Open report** → **Print / Save as PDF**: Destination "Save as PDF", untick "Headers and footers",
   tick "Background graphics".

### One address instead of two (like it will be on the web)

```bash
npm run build      # builds the screens into apps/web/dist
npm start          # server on http://localhost:4000 serves the screens and the API
```

Run `npm run build` again after changing the screens.

## Demo data

```bash
npm run demo
```

Rebuilds job DOK55 from the engineer's original files and prints the results.
The job then appears in the app.

## Where data is saved

```text
apps/api/data/
  equipment.json               customer equipment register
  references.json              reference instruments
  references/<id>/             their calibration certificate images
  jobs/<jobId>/job.json        one job: report info, set points, windows
  jobs/<jobId>/files/          original uploaded data files, never changed
```

Results are not saved. They are recalculated from the original files each time.
To start fresh, stop the server and delete the `data` folder.

## API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | /api | List of all routes |
| GET | /api/profiles | Drying oven settings (set points, tolerances, 3 h, 10 min) |
| GET | /api/import-formats | File formats the system can read |
| GET, POST | /api/equipment | List / add equipment |
| GET, PUT | /api/equipment/:id | View / edit one |
| GET, POST | /api/references | List / add reference instruments |
| GET, PUT | /api/references/:id | View / edit one |
| POST | /api/references/:id/images | Upload a certificate page (form field `image`, JPEG/PNG) |
| GET, DELETE | /api/references/:id/images/:file | View / remove a certificate page |
| GET, POST | /api/jobs | List / create jobs |
| GET, PUT | /api/jobs/:id | View / edit a job |
| POST | /api/jobs/:id/set-points | Add a set point (setpoint, tolerance, referenceId) |
| PUT, DELETE | /api/jobs/:id/set-points/:spId | Edit / remove a set point |
| POST | /api/jobs/:id/set-points/:spId/file | Upload a data file (form field `file`, optional `recordingDate`) |
| PUT | /api/jobs/:id/set-points/:spId/manual | Enter readings by hand |
| GET | /api/jobs/:id/set-points/:spId/readings | All readings, issues, suggested window |
| PUT | /api/jobs/:id/set-points/:spId/window | Set the window start; the end follows from the job's 3 or 4 hours |
| GET | /api/jobs/:id/set-points/:spId/results | Max, min, average, deviations, warnings |
| GET | /api/jobs/:id/results | Results for every set point |
| GET | /api/jobs/:id/report | Printable report page |
| GET | /api/jobs/:id/report-text | Method / results text the report will print, and its warnings |

## Layout

```text
packages/calc-engine/        Pure calculation functions. No storage, no HTTP.
apps/api/                    Server
  src/server.js              Starts the server
  src/app.js                 Routes are connected here
  src/store.js               The only code that reads/writes the data folder
  src/profiles/drying-oven.js  Drying oven settings
  src/modules/import/adapters/ File readers: AccuMac .txt, testo 440 .csv, manual
  src/modules/equipment/     Equipment register routes
  src/seed/                  MSD drying ovens added on first start
  src/modules/references/    Reference instrument routes
  src/modules/jobs/          Job, set point, upload, window and results routes
  src/modules/reports/       Report page: data, layout (A4 sheets), styles, company details
  assets/agmp-logo.png       Logo
  scripts/demo-dok55.js      Demo
  test/fixtures/dok55/       Original DOK55 files and certificate images
apps/web/                    Screens (React + Vite)
  src/App.jsx                Page switching (#/, #/jobs/<id>, #/references)
  src/api.js                 All calls to the server
  src/pages/                 Jobs, Job, Equipment, Reference instruments
  public/fonts/              IBM Plex Sans (SIL Open Font License)
  src/components/            Job form, set point card, readings table, data input, messages
  src/styles.css             All styles
```

## Rules the code follows

- Original readings and files are never changed. Problems are reported as issues, not fixed silently.
- All calibration values use exact decimal arithmetic (decimal.js), never JavaScript floats.
- Rounding happens only for display and reports; ROUND_HALF_UP, like Excel's ROUND().
- Limits, durations, intervals and decimals come from configuration, not from code.
- The screens never calculate: every number shown comes from the server.
- No pass/fail verdict and no reference correction until the approved rules are confirmed.
- Every value shown in the report is escaped, so text typed into a job cannot break the page.

## Progress

| Step | Content | Status |
| --- | --- | --- |
| 1 | File readers + calculation engine, checked against DOK55 | Done |
| 2 | Local file storage + API: references, jobs, set points, upload, window, results | Done |
| 3 | Printable report page (browser print to PDF) | Done |
| 4 | Screens: jobs, job + set points, reference instruments | Done |
| 5 | Equipment register + autofill, generated method/results text, typed window, °C, font | Done |
| 6 | Job in four steps, 3 h / 4 h recording, window chosen by its start | Done |
| 7 | Report layout as issued (cover sign-offs at bottom, full-width data tables); automatic start at the stable point | Done |
