'use strict';
// Skill detection is shared with the web app: the single source is web/js/core/skills.js
// (taxonomy in web/js/core/skills-data.js). Loaded with require() of an ES module (Node 22.12+).
const { SKILLS, findSkills, aliasesIn } = require('../web/js/core/skills.js');

module.exports = { SKILLS, findSkills, aliasesIn };
