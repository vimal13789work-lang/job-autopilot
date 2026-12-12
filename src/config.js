'use strict';
const path = require('node:path');
const os = require('node:os');

// Sab data user ke apne computer par, ek hi folder me. Git me kabhi nahi jaata (.gitignore).
const DATA_DIR = path.resolve(process.env.JOB_AUTOPILOT_DATA_DIR || path.join(os.homedir(), '.job-autopilot'));

module.exports = {
  DATA_DIR,
  PATHS: {
    store: path.join(DATA_DIR, 'store.json'),
    secret: path.join(DATA_DIR, 'secret.json'),
    uploads: path.join(DATA_DIR, 'uploads'),
    browserProfile: path.join(DATA_DIR, 'browser-profile'),
    screenshots: path.join(DATA_DIR, 'screenshots'),
  },
  // Server sirf isi computer par sunta hai. Bahar ke network se koi nahi khol sakta.
  HOST: '127.0.0.1',
  PORT: Number(process.env.PORT) || 4870,
  TIMEZONE: process.env.TZ_NAME || 'Asia/Kolkata',
  MAX_CV_BYTES: 5 * 1024 * 1024,
  // Sirf tests ke liye: mock LinkedIn. Production me hamesha asli domain.
  LINKEDIN_BASE: process.env.LINKEDIN_BASE_URL || 'https://www.linkedin.com',
  TICK_MS: Number(process.env.TICK_MS) || 15000,
};
