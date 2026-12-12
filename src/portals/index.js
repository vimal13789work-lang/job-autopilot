'use strict';
// Portal registry. Naya portal (Naukri, Indeed...) jodne ke liye wahi functions wali ek file banao
// aur yahan register karo: search, fetchDetails, loginUrl, checkLogin, apply, jobUrl.
const linkedin = require('./linkedin');

const PORTALS = { [linkedin.id]: linkedin };

module.exports = { PORTALS, getPortal: (id) => PORTALS[id] };
