'use strict';
// Skill taxonomy across fields (not only IT): canonical name -> aliases (lowercase).
// To support a new skill, add one line here.
const SKILLS = {
  // Software
  '.NET': ['.net', 'dotnet', 'asp.net', '.net core', 'net core', 'asp.net core'],
  'C#': ['c#', 'csharp'],
  'Java': ['java', 'spring boot', 'spring framework', 'j2ee'],
  'Python': ['python', 'django', 'flask', 'fastapi'],
  'JavaScript': ['javascript', 'ecmascript'],
  'TypeScript': ['typescript'],
  'Node.js': ['node.js', 'nodejs', 'node js', 'express.js', 'expressjs', 'nestjs'],
  'React': ['react', 'reactjs', 'react.js', 'next.js', 'nextjs'],
  'Angular': ['angular', 'angularjs'],
  'Vue': ['vue', 'vue.js', 'vuejs'],
  'PHP': ['php', 'laravel', 'codeigniter'],
  'Go': ['golang'],
  'Android': ['android', 'kotlin'],
  'iOS': ['ios', 'swift', 'swiftui'],
  'Flutter': ['flutter', 'dart'],
  'SQL': ['sql', 't-sql', 'pl/sql', 'mysql', 'postgresql', 'postgres', 'sql server', 'mssql', 'oracle db'],
  'MongoDB': ['mongodb', 'mongo'],
  'Azure': ['azure', 'microsoft azure', 'aks', 'azure devops', 'azure functions'],
  'AWS': ['aws', 'amazon web services', 'ec2', 'lambda', 's3'],
  'GCP': ['gcp', 'google cloud'],
  'Kubernetes': ['kubernetes', 'k8s', 'aks', 'eks', 'gke'],
  'Docker': ['docker', 'containers'],
  'DevOps': ['devops', 'ci/cd', 'jenkins', 'github actions', 'gitlab ci', 'terraform', 'ansible'],
  'Microservices': ['microservices', 'microservice'],
  'REST API': ['rest api', 'restful', 'web api', 'webapi'],
  'BizTalk': ['biztalk'],
  'Integration': ['mulesoft', 'logic apps', 'service bus', 'kafka', 'rabbitmq'],
  'Security': ['sonarqube', 'fortify', 'checkmarx', 'veracode', 'owasp', 'snyk', 'appsec', 'cyber security', 'cybersecurity'],
  'Testing': ['selenium', 'cypress', 'playwright', 'manual testing', 'automation testing', 'qa', 'jmeter', 'appium'],
  'Data Analysis': ['data analysis', 'data analyst', 'power bi', 'tableau', 'excel dashboards', 'looker'],
  'Machine Learning': ['machine learning', 'deep learning', 'tensorflow', 'pytorch', 'scikit-learn', 'nlp', 'computer vision'],
  'Generative AI': ['generative ai', 'genai', 'llm', 'llms', 'rag', 'langchain', 'prompt engineering', 'openai', 'azure openai'],
  'Data Engineering': ['spark', 'databricks', 'airflow', 'etl', 'snowflake', 'data factory', 'hadoop'],
  'SAP': ['sap', 'sap fico', 'sap mm', 'sap sd', 'abap', 's/4hana'],
  'Salesforce': ['salesforce', 'apex', 'lightning'],
  'UI/UX Design': ['ui/ux', 'ux design', 'ui design', 'figma', 'adobe xd', 'wireframing'],
  'Graphic Design': ['photoshop', 'illustrator', 'coreldraw', 'graphic design', 'canva'],
  // Business
  'Accounting': ['accounting', 'tally', 'gst', 'tds', 'bookkeeping', 'accounts payable', 'accounts receivable', 'reconciliation'],
  'Finance': ['financial analysis', 'fp&a', 'budgeting', 'forecasting', 'financial modelling', 'financial modeling'],
  'Audit': ['audit', 'internal audit', 'statutory audit'],
  'Sales': ['sales', 'business development', 'b2b sales', 'lead generation', 'inside sales', 'field sales'],
  'Marketing': ['digital marketing', 'seo', 'sem', 'google ads', 'social media marketing', 'content marketing', 'email marketing'],
  'HR': ['recruitment', 'talent acquisition', 'payroll', 'hrms', 'onboarding', 'employee relations', 'hr operations'],
  'Customer Support': ['customer support', 'customer service', 'bpo', 'call center', 'voice process', 'chat process'],
  'Project Management': ['project management', 'pmp', 'scrum master', 'agile', 'jira', 'prince2'],
  'Operations': ['operations', 'supply chain', 'logistics', 'procurement', 'inventory', 'warehouse'],
  'Banking': ['banking', 'loans', 'kyc', 'credit analysis', 'aml'],
  // Engineering / other
  'AutoCAD': ['autocad', 'solidworks', 'catia', 'creo', 'revit'],
  'Mechanical': ['mechanical engineering', 'production', 'quality control', 'manufacturing', 'cnc', 'six sigma'],
  'Civil': ['civil engineering', 'site engineer', 'construction', 'estimation', 'quantity surveying'],
  'Electrical': ['electrical engineering', 'plc', 'scada', 'electrical maintenance'],
  'Teaching': ['teaching', 'teacher', 'lesson planning', 'curriculum'],
  'Healthcare': ['nursing', 'patient care', 'pharmacy', 'medical coding', 'clinical'],
  'Communication': ['english communication', 'communication skills', 'presentation skills'],
  'MS Office': ['ms office', 'microsoft office', 'ms excel', 'advanced excel', 'powerpoint'],
};

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const compiled = Object.entries(SKILLS).map(([name, aliases]) => ({
  name,
  // Match on word boundaries so "java" does not match "javascript", while "c#" and ".net" still work
  res: aliases.map((a) => new RegExp(`(^|[^a-z0-9+#.])${escapeRe(a)}(?=$|[^a-z0-9+#])`, 'i')),
}));

function findSkills(text) {
  const t = String(text || '').toLowerCase();
  return compiled.filter((s) => s.res.some((re) => re.test(t))).map((s) => s.name);
}

module.exports = { SKILLS, findSkills };
