// Skill Hub learning paths: ordered steps towards a role. Each step teaches one skill (a key of SKILLS)
// and lists course ids from data/courses.js; the first course is the suggested one.
// roles: job titles the path leads to (paths matching the CV's titles rank higher).
export const PATHS = [
  {
    id: 'devops',
    roles: ['DevOps Engineer', 'Site Reliability Engineer', 'Cloud Engineer'],
    title: 'DevOps engineer',
    steps: [
      { title: 'DevOps basics and CI/CD', skill: 'DevOps', courses: ['devops-roadmap', 'github-actions', 'trainwithshubham-hi'] },
      { title: 'Containers with Docker', skill: 'Docker', courses: ['docker-get-started'] },
      { title: 'Kubernetes basics', skill: 'Kubernetes', courses: ['k8s-basics', 'lfs158'] },
      { title: 'Kubernetes in the cloud', skill: 'Kubernetes', courses: ['aks-docs'] },
      { title: 'Kubernetes certification', skill: 'Kubernetes', courses: ['cka', 'ckad'] },
    ],
  },
  {
    id: 'dotnet-azure',
    roles: ['.NET Developer', 'Azure Developer', 'Backend Developer'],
    title: '.NET developer on Azure',
    steps: [
      { title: 'C# and .NET basics', skill: 'C#', courses: ['fcc-csharp', 'ms-learn-dotnet'] },
      { title: 'Azure Fundamentals certification', skill: 'Azure', courses: ['az-900'] },
      { title: 'Containers', skill: 'Docker', courses: ['docker-get-started'] },
      { title: 'Build and host .NET apps on Azure', skill: 'Azure', courses: ['azure-dotnet'] },
      { title: 'Azure Developer certification', skill: 'Azure', courses: ['az-204'] },
    ],
  },
  {
    id: 'full-stack-js',
    roles: ['Full Stack Developer', 'Frontend Developer', 'Node.js Developer'],
    title: 'Full-stack JavaScript developer',
    steps: [
      { title: 'JavaScript', skill: 'JavaScript', courses: ['mdn-js', 'codewithharry-hi'] },
      { title: 'TypeScript', skill: 'TypeScript', courses: ['ts-handbook'] },
      { title: 'Back end with Node.js', skill: 'Node.js', courses: ['node-learn'] },
      { title: 'Front end with React or Angular', skill: 'React', courses: ['react-learn', 'angular-tutorials'] },
      { title: 'Databases and SQL', skill: 'SQL', courses: ['sqlbolt'] },
    ],
  },
  {
    id: 'aws-cloud',
    roles: ['Cloud Engineer', 'AWS Engineer', 'Solutions Architect'],
    title: 'AWS cloud engineer',
    steps: [
      { title: 'Cloud basics on AWS', skill: 'AWS', courses: ['aws-skill-builder', 'technical-guftgu-hi'] },
      { title: 'AWS Cloud Practitioner certification', skill: 'AWS', courses: ['aws-cloud-practitioner'] },
      { title: 'AWS Solutions Architect certification', skill: 'AWS', courses: ['aws-saa'] },
    ],
  },
  {
    id: 'data-analyst',
    roles: ['Data Analyst', 'Business Analyst', 'BI Developer'],
    title: 'Data analyst',
    steps: [
      { title: 'SQL', skill: 'SQL', courses: ['sqlbolt', 'tsql-tutorial'] },
      { title: 'Python', skill: 'Python', courses: ['python-tutorial', 'cs50p'] },
      { title: 'Data analysis', skill: 'Data Analysis', courses: ['kaggle-learn', 'google-data-analytics'] },
      { title: 'Power BI certification', skill: 'Data Analysis', courses: ['pl-300'] },
    ],
  },
  {
    id: 'genai',
    roles: ['AI Engineer', 'Machine Learning Engineer', 'Data Scientist'],
    title: 'AI and generative AI engineer',
    steps: [
      { title: 'Python', skill: 'Python', courses: ['cs50p', 'python-tutorial'] },
      { title: 'Machine learning basics', skill: 'Machine Learning', courses: ['ml-crash-course', 'ml-specialization'] },
      { title: 'Generative AI and LLMs', skill: 'Generative AI', courses: ['dlai-short-courses', 'hf-llm-course'] },
    ],
  },
  {
    id: 'app-security',
    roles: ['Security Engineer', 'Application Security Engineer'],
    title: 'Application security',
    steps: [
      { title: 'Common web risks', skill: 'Security', courses: ['owasp-top10'] },
      { title: 'Hands-on web security', skill: 'Security', courses: ['portswigger-academy'] },
      { title: 'Security fundamentals certification', skill: 'Security', courses: ['sc-900'] },
    ],
  },
  {
    id: 'qa',
    roles: ['QA Engineer', 'Test Engineer', 'SDET'],
    title: 'Software tester (QA)',
    steps: [
      { title: 'Testing fundamentals', skill: 'Testing', courses: ['istqb-fl'] },
      { title: 'Test automation', skill: 'Testing', courses: ['playwright-docs'] },
      { title: 'JavaScript for automation', skill: 'JavaScript', courses: ['mdn-js'] },
    ],
  },
];
