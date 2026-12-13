// Skill Hub course catalogue. Static data, shipped with the app (no tracking, no affiliate links).
// Fields: id, title, provider, url (https), level, cost (free|paid), price, credential
// (certificate|credly|badge|exam|none), credentialNote, skills (keys of SKILLS), hours (approx.),
// format (course|docs|video|exam), lang (['en'], ['hi'], ...), popular.
// Prices and certificate rules change: the app tells users to confirm on the provider's site.
export const REVIEWED = '2026-12-13';

const FREE = 'Free';
const EXAM_FEE = 'Study material is free; the exam has a fee set by the provider (check the current fee in INR on their site)';
const NOTE = {
  none: 'No certificate. Learn the skill and show it in projects.',
  docs: 'Official documentation tutorial. No certificate.',
  badge: 'Free badge or trophy on your provider profile.',
  msExam: 'Pass the exam to earn a Microsoft certification, verifiable through Microsoft Learn and Credly.',
  awsExam: 'Pass the exam to earn an AWS certification with a Credly badge.',
  lfExam: 'Pass the hands-on exam to earn the certification with a Credly badge.',
  coursera: 'Certificate after you finish the graded work on a paid plan. You can audit many courses for free.',
  video: 'Free videos. No certificate.',
};

const c = (id, title, provider, url, level, skills, more = {}) => ({
  id, title, provider, url, level, skills,
  cost: 'free', price: FREE, credential: 'none', credentialNote: NOTE.none, format: 'course', lang: ['en'], popular: false,
  ...more,
});
const docs = (more = {}) => ({ format: 'docs', credentialNote: NOTE.docs, ...more });
const exam = (note, more = {}) => ({ cost: 'paid', price: EXAM_FEE, credential: 'exam', credentialNote: note, format: 'exam', ...more });
const video = (more = {}) => ({ format: 'video', credentialNote: NOTE.video, ...more });

export const COURSES = [
  // .NET and C#
  c('fcc-csharp', 'Foundational C# with Microsoft', 'freeCodeCamp + Microsoft', 'https://www.freecodecamp.org/learn/foundational-c-sharp-with-microsoft/', 'beginner', ['C#', '.NET'],
    { credential: 'certificate', credentialNote: 'Free certificate from freeCodeCamp and Microsoft after the final exam.', hours: 35, popular: true }),
  c('ms-learn-dotnet', 'Build .NET applications with C#', 'Microsoft Learn', 'https://learn.microsoft.com/en-us/training/paths/build-dotnet-applications-csharp/', 'beginner', ['.NET', 'C#'],
    { credential: 'badge', credentialNote: NOTE.badge, hours: 6 }),
  c('aspnet-core-api', 'ASP.NET Core: create a web API', 'Microsoft Learn', 'https://learn.microsoft.com/en-us/aspnet/core/tutorials/first-web-api', 'intermediate', ['.NET', 'C#', 'REST API'], docs({ hours: 3 })),
  c('dotnet-microservices', '.NET Microservices: Architecture for Containerized .NET Applications', 'Microsoft', 'https://learn.microsoft.com/en-us/dotnet/architecture/microservices/', 'advanced', ['Microservices', '.NET', 'Docker'], docs({ hours: 15 })),

  // Azure
  c('az-900', 'Microsoft Certified: Azure Fundamentals (AZ-900)', 'Microsoft', 'https://learn.microsoft.com/en-us/credentials/certifications/azure-fundamentals/', 'beginner', ['Azure'],
    exam(NOTE.msExam, { hours: 10, popular: true })),
  c('azure-dotnet', 'Azure for .NET developers', 'Microsoft Learn', 'https://learn.microsoft.com/en-us/dotnet/azure/', 'intermediate', ['Azure', '.NET'], docs({ hours: 8 })),
  c('az-204', 'Microsoft Certified: Azure Developer Associate (AZ-204)', 'Microsoft', 'https://learn.microsoft.com/en-us/credentials/certifications/azure-developer/', 'intermediate', ['Azure'],
    exam(NOTE.msExam, { hours: 40, popular: true })),
  c('az-400', 'Microsoft Certified: DevOps Engineer Expert (AZ-400)', 'Microsoft', 'https://learn.microsoft.com/en-us/credentials/certifications/devops-engineer/', 'advanced', ['DevOps', 'Azure'],
    exam(NOTE.msExam, { hours: 50 })),
  c('aks-docs', 'Azure Kubernetes Service (AKS) documentation and quickstarts', 'Microsoft Learn', 'https://learn.microsoft.com/en-us/azure/aks/', 'intermediate', ['Kubernetes', 'Azure'], docs({ hours: 8 })),
  c('logic-apps', 'Azure Logic Apps documentation', 'Microsoft Learn', 'https://learn.microsoft.com/en-us/azure/logic-apps/', 'intermediate', ['Integration', 'Azure'], docs({ hours: 6 })),
  c('biztalk-docs', 'BizTalk Server documentation', 'Microsoft Learn', 'https://learn.microsoft.com/en-us/biztalk/', 'advanced', ['BizTalk', 'Integration'], docs({ hours: 10 })),
  c('sc-900', 'Microsoft Certified: Security, Compliance, and Identity Fundamentals (SC-900)', 'Microsoft', 'https://learn.microsoft.com/en-us/credentials/certifications/security-compliance-and-identity-fundamentals/', 'beginner', ['Security', 'Azure'],
    exam(NOTE.msExam, { hours: 10 })),
  c('pl-300', 'Microsoft Certified: Power BI Data Analyst Associate (PL-300)', 'Microsoft', 'https://learn.microsoft.com/en-us/credentials/certifications/data-analyst-associate/', 'intermediate', ['Data Analysis'],
    exam(NOTE.msExam, { hours: 35 })),

  // Containers, Kubernetes, DevOps
  c('docker-get-started', 'Docker: Get started', 'Docker', 'https://docs.docker.com/get-started/', 'beginner', ['Docker'], docs({ hours: 4, popular: true })),
  c('k8s-basics', 'Learn Kubernetes Basics', 'Kubernetes.io', 'https://kubernetes.io/docs/tutorials/kubernetes-basics/', 'beginner', ['Kubernetes'], docs({ hours: 4 })),
  c('lfs158', 'Introduction to Kubernetes (LFS158)', 'The Linux Foundation', 'https://training.linuxfoundation.org/training/introduction-to-kubernetes/', 'beginner', ['Kubernetes', 'Docker'],
    { credential: 'certificate', credentialNote: 'Free course. The Linux Foundation gives a completion record; check the course page for current terms.', hours: 15, popular: true }),
  c('ckad', 'Certified Kubernetes Application Developer (CKAD)', 'The Linux Foundation / CNCF', 'https://training.linuxfoundation.org/certification/certified-kubernetes-application-developer-ckad/', 'intermediate', ['Kubernetes'],
    exam(NOTE.lfExam, { credential: 'credly', price: 'Paid exam (fee in USD; the Linux Foundation often runs discounts)', hours: 40 })),
  c('cka', 'Certified Kubernetes Administrator (CKA)', 'The Linux Foundation / CNCF', 'https://training.linuxfoundation.org/certification/certified-kubernetes-administrator-cka/', 'advanced', ['Kubernetes', 'DevOps'],
    exam(NOTE.lfExam, { credential: 'credly', price: 'Paid exam (fee in USD; the Linux Foundation often runs discounts)', hours: 50, popular: true })),
  c('devops-roadmap', 'DevOps Roadmap: step-by-step guide', 'roadmap.sh', 'https://roadmap.sh/devops', 'beginner', ['DevOps'], { hours: 10, popular: true }),
  c('github-actions', 'GitHub Actions documentation (CI/CD)', 'GitHub', 'https://docs.github.com/en/actions', 'intermediate', ['DevOps'], docs({ hours: 5 })),

  // AWS and Google Cloud
  c('aws-skill-builder', 'AWS Cloud Practitioner Essentials', 'AWS Skill Builder', 'https://skillbuilder.aws/', 'beginner', ['AWS'], { hours: 6, credentialNote: 'Free digital course. No certificate by itself; prepares you for the Cloud Practitioner exam.' }),
  c('aws-cloud-practitioner', 'AWS Certified Cloud Practitioner', 'Amazon Web Services', 'https://aws.amazon.com/certification/certified-cloud-practitioner/', 'beginner', ['AWS'],
    exam(NOTE.awsExam, { credential: 'credly', hours: 15, popular: true })),
  c('aws-saa', 'AWS Certified Solutions Architect – Associate', 'Amazon Web Services', 'https://aws.amazon.com/certification/certified-solutions-architect-associate/', 'intermediate', ['AWS'],
    exam(NOTE.awsExam, { credential: 'credly', hours: 45, popular: true })),
  c('gcp-skills-boost', 'Google Cloud Skills Boost', 'Google Cloud', 'https://www.cloudskillsboost.google/', 'beginner', ['GCP'], { credential: 'badge', credentialNote: 'Skill badges on your Google Cloud Skills Boost profile.', hours: 10 }),
  c('gcp-cdl', 'Google Cloud Certified: Cloud Digital Leader', 'Google Cloud', 'https://cloud.google.com/learn/certification/cloud-digital-leader', 'beginner', ['GCP'],
    exam('Pass the exam to earn a Google Cloud certification with a digital badge.', { hours: 15 })),

  // Web and programming languages
  c('mdn-js', 'JavaScript Guide', 'MDN Web Docs', 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide', 'beginner', ['JavaScript'], docs({ hours: 12, popular: true })),
  c('ts-handbook', 'The TypeScript Handbook', 'TypeScript', 'https://www.typescriptlang.org/docs/handbook/intro.html', 'intermediate', ['TypeScript', 'JavaScript'], docs({ hours: 8 })),
  c('node-learn', 'Learn Node.js', 'Node.js', 'https://nodejs.org/en/learn', 'beginner', ['Node.js', 'JavaScript'], docs({ hours: 8 })),
  c('react-learn', 'Learn React', 'React', 'https://react.dev/learn', 'beginner', ['React', 'JavaScript'], docs({ hours: 10, popular: true })),
  c('angular-tutorials', 'Angular tutorials', 'Angular', 'https://angular.dev/tutorials', 'beginner', ['Angular', 'TypeScript'], docs({ hours: 8 })),
  c('vue-tutorial', 'Vue.js tutorial', 'Vue.js', 'https://vuejs.org/tutorial/', 'beginner', ['Vue', 'JavaScript'], docs({ hours: 5 })),
  c('mdn-http', 'An overview of HTTP', 'MDN Web Docs', 'https://developer.mozilla.org/en-US/docs/Web/HTTP/Overview', 'beginner', ['REST API'], docs({ hours: 2 })),
  c('python-tutorial', 'The Python Tutorial', 'Python.org', 'https://docs.python.org/3/tutorial/', 'beginner', ['Python'], docs({ hours: 12 })),
  c('cs50p', "CS50's Introduction to Programming with Python", 'Harvard (CS50)', 'https://cs50.harvard.edu/python/', 'beginner', ['Python'],
    { credential: 'certificate', credentialNote: 'Free CS50 certificate after you finish all problem sets.', hours: 60, popular: true }),
  c('cs50x', "CS50's Introduction to Computer Science", 'Harvard (CS50)', 'https://cs50.harvard.edu/x/', 'beginner', ['Python', 'SQL', 'JavaScript'],
    { credential: 'certificate', credentialNote: 'Free CS50 certificate after you finish all problem sets and the final project.', hours: 100, popular: true }),
  c('dev-java', 'Learn Java', 'Dev.java (Oracle)', 'https://dev.java/learn/', 'beginner', ['Java'], docs({ hours: 15 })),
  c('go-tour', 'A Tour of Go', 'Go', 'https://go.dev/tour/', 'beginner', ['Go'], docs({ hours: 4 })),
  c('android-compose', 'Android Basics with Compose', 'Google (Android Developers)', 'https://developer.android.com/courses/android-basics-compose/course', 'beginner', ['Android'],
    { credential: 'badge', credentialNote: 'Free badges on your Google Developer profile.', hours: 40 }),
  c('flutter-start', 'Get started with Flutter', 'Flutter', 'https://docs.flutter.dev/get-started', 'beginner', ['Flutter'], docs({ hours: 6 })),

  // Databases
  c('sqlbolt', 'SQLBolt: interactive SQL lessons', 'SQLBolt', 'https://sqlbolt.com/', 'beginner', ['SQL'], { hours: 3, popular: true }),
  c('tsql-tutorial', 'Writing Transact-SQL statements', 'Microsoft Learn', 'https://learn.microsoft.com/en-us/sql/t-sql/tutorial-writing-transact-sql-statements', 'beginner', ['SQL'], docs({ hours: 2 })),
  c('mongodb-university', 'MongoDB University', 'MongoDB', 'https://learn.mongodb.com/', 'beginner', ['MongoDB'], { credential: 'badge', credentialNote: 'Free skill badges from MongoDB.', hours: 8 }),

  // Security and testing
  c('owasp-top10', 'OWASP Top 10', 'OWASP', 'https://owasp.org/www-project-top-ten/', 'beginner', ['Security'], docs({ hours: 3 })),
  c('portswigger-academy', 'Web Security Academy', 'PortSwigger', 'https://portswigger.net/web-security', 'intermediate', ['Security'], { hours: 40, popular: true }),
  c('istqb-fl', 'ISTQB Certified Tester Foundation Level', 'ISTQB', 'https://www.istqb.org/certifications/certified-tester-foundation-level', 'beginner', ['Testing'],
    exam('Pass the exam to earn the ISTQB Foundation certificate.', { price: 'Paid exam (fee set by the exam provider in your country)', hours: 30 })),
  c('playwright-docs', 'Playwright: getting started', 'Playwright', 'https://playwright.dev/docs/intro', 'intermediate', ['Testing', 'JavaScript'], docs({ hours: 5 })),

  // Data, ML and AI
  c('ml-crash-course', 'Machine Learning Crash Course', 'Google', 'https://developers.google.com/machine-learning/crash-course', 'beginner', ['Machine Learning', 'Python'], { hours: 15, popular: true }),
  c('ml-specialization', 'Machine Learning Specialization', 'DeepLearning.AI + Stanford (Coursera)', 'https://www.coursera.org/specializations/machine-learning-introduction', 'intermediate', ['Machine Learning', 'Python'],
    { cost: 'paid', price: 'Coursera subscription; free audit and financial aid available', credential: 'certificate', credentialNote: NOTE.coursera, hours: 90, popular: true }),
  c('kaggle-learn', 'Kaggle Learn', 'Kaggle', 'https://www.kaggle.com/learn', 'beginner', ['Python', 'Data Analysis', 'Machine Learning'],
    { credential: 'certificate', credentialNote: 'Free Kaggle certificate for each finished course.', hours: 20 }),
  c('google-data-analytics', 'Google Data Analytics Professional Certificate', 'Google (Coursera)', 'https://www.coursera.org/professional-certificates/google-data-analytics', 'beginner', ['Data Analysis', 'SQL'],
    { cost: 'paid', price: 'Coursera subscription; financial aid available', credential: 'certificate', credentialNote: NOTE.coursera, hours: 180, popular: true }),
  c('hf-llm-course', 'LLM Course', 'Hugging Face', 'https://huggingface.co/learn/llm-course', 'intermediate', ['Generative AI', 'Machine Learning', 'Python'], { hours: 30 }),
  c('dlai-short-courses', 'Short courses on generative AI', 'DeepLearning.AI', 'https://www.deeplearning.ai/short-courses/', 'beginner', ['Generative AI'], { hours: 2, popular: true }),

  // Project management, office and communication
  c('google-pm', 'Google Project Management Professional Certificate', 'Google (Coursera)', 'https://www.coursera.org/professional-certificates/google-project-management', 'beginner', ['Project Management'],
    { cost: 'paid', price: 'Coursera subscription; financial aid available', credential: 'certificate', credentialNote: NOTE.coursera, hours: 140 }),
  c('ms365-training', 'Microsoft 365 training', 'Microsoft', 'https://support.microsoft.com/en-us/training', 'beginner', ['MS Office'], docs({ hours: 5 })),
  c('bbc-english', 'Learning English', 'BBC', 'https://www.bbc.co.uk/learningenglish', 'beginner', ['Communication'], { hours: 20 }),

  // Hindi
  c('codewithharry-hi', 'CodeWithHarry: programming courses in Hindi', 'CodeWithHarry (YouTube)', 'https://www.youtube.com/@CodeWithHarry', 'beginner', ['Python', 'JavaScript'], video({ lang: ['hi'], hours: 20, popular: true })),
  c('apna-college-hi', 'Apna College: coding and placement prep in Hindi', 'Apna College (YouTube)', 'https://www.youtube.com/@ApnaCollegeOfficial', 'beginner', ['Java', 'JavaScript'], video({ lang: ['hi'], hours: 20 })),
  c('trainwithshubham-hi', 'TrainWithShubham: DevOps, Docker and Kubernetes', 'TrainWithShubham (YouTube)', 'https://www.youtube.com/@TrainWithShubham', 'beginner', ['DevOps', 'Docker', 'Kubernetes'], video({ lang: ['hi', 'en'], hours: 20 })),
  c('technical-guftgu-hi', 'Technical Guftgu: cloud and DevOps in Hindi', 'Technical Guftgu (YouTube)', 'https://www.youtube.com/@TechnicalGuftgu', 'beginner', ['AWS', 'DevOps'], video({ lang: ['hi'], hours: 20 })),
];
