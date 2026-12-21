'use strict';
const path = require('node:path');
const os = require('node:os');

// All user data lives in one folder on the user's own computer and is never committed (.gitignore).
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
  // The server listens on this computer only and cannot be reached from the network.
  HOST: '127.0.0.1',
  PORT: Number(process.env.PORT) || 4870,
  TIMEZONE: process.env.TZ_NAME || 'Asia/Kolkata',
  MAX_CV_BYTES: 5 * 1024 * 1024,
  // Tests only: point at a mock LinkedIn. Production always uses the real domain.
  LINKEDIN_BASE: process.env.LINKEDIN_BASE_URL || 'https://www.linkedin.com',
  NAUKRI_BASE: process.env.NAUKRI_BASE_URL || 'https://www.naukri.com',
  TICK_MS: Number(process.env.TICK_MS) || 15000,
};
