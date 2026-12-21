'use strict';
// Portal registry. To add a portal (Naukri, Indeed, ...), create a file exporting the same functions
// (search, fetchDetails, loginUrl, checkLogin, apply, jobUrl) and register it here.
const linkedin = require('./linkedin');
const naukri = require('./naukri');

const PORTALS = { [linkedin.id]: linkedin, [naukri.id]: naukri };

module.exports = { PORTALS, getPortal: (id) => PORTALS[id] };
