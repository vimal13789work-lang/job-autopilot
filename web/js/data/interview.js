// Interview prep: common questions per skill, each with what a good answer should cover.
// Keys of INTERVIEW are keys of SKILLS. Each entry is [question, points to cover].

export const GENERAL = [
  ['Tell me about yourself.', 'current role, two or three strengths with real examples, why this job fits; keep it to about two minutes'],
  ['Walk me through a project you are proud of.', 'the problem, your own part, the design choices, a measurable result, what you would do differently'],
  ['Why do you want to leave your current job?', 'growth and the new role, never complaints about the current employer'],
  ['Describe a time you handled a production issue or a tough deadline.', 'situation, what you did step by step, the outcome, what you changed afterwards (STAR format)'],
  ['How do you keep your skills up to date?', 'courses, certifications, side projects, reading release notes; name recent examples'],
  ['What are your salary expectations?', 'a researched range for the role and city, flexibility for the full package'],
  ['Do you have any questions for us?', 'ask about the team, the tech stack, how success is measured in the first months'],
];

// Good questions to ask the interviewer at the end
export const ASK_THEM = [
  'What would success look like in the first 90 days in this role?',
  'What does a normal week look like for this team?',
  'Which tech stack and tools does the team use today, and what is changing?',
  'How are code reviews, testing and releases done?',
  'What are the biggest challenges the team is facing right now?',
  'How do you support learning and certifications?',
  'What are the next steps in the hiring process?',
];

// HR round questions common in India, with what to cover
export const HR_ROUND = [
  ['What is your current CTC and expected CTC?', 'fixed vs variable split, a researched range, open to discuss the full package'],
  ['What is your notice period? Can it be bought out or shortened?', 'exact days, last working day if serving, whether early release is possible'],
  ['Are you open to relocation or working from the office?', 'honest preference, cities you accept, any constraints'],
  ['Do you have any other offers?', 'be honest, share timelines without bargaining aggressively'],
  ['Why is there a gap in your career?', 'short honest reason, what you learned or did in that time'],
  ['Where do you see yourself in five years?', 'growth in this field, skills you plan to build, staying with a good team'],
];

export const INTERVIEW = {
  '.NET': [
    ['What is the difference between .NET Framework and modern .NET?', 'cross-platform, performance, side-by-side versions, LTS releases, Windows-only parts of the old framework'],
    ['How does dependency injection work in ASP.NET Core?', 'the built-in container, registering services, transient vs scoped vs singleton lifetimes'],
    ['Explain the ASP.NET Core middleware pipeline.', 'ordering, Use/Run/Map, short-circuiting, examples like auth and exception handling'],
    ['How does garbage collection work in .NET?', 'generations 0/1/2, large object heap, IDisposable and using, avoiding memory leaks'],
  ],
  'C#': [
    ['What is the difference between a class and a struct?', 'reference vs value type, heap vs stack, copying behaviour, when to use each'],
    ['How do async and await work?', 'Task, freeing threads during I/O, avoiding .Result and deadlocks, ConfigureAwait'],
    ['What is LINQ and what is deferred execution?', 'query operators, IEnumerable vs IQueryable, when the query actually runs'],
    ['What is the difference between an interface and an abstract class?', 'contracts vs shared base code, multiple interfaces, default interface methods'],
  ],
  Azure: [
    ['How would you host a web API on Azure?', 'App Service vs AKS vs Functions, scaling, deployment slots, cost'],
    ['How do you keep secrets out of code on Azure?', 'Key Vault, managed identities, app settings, rotation'],
    ['What is the difference between Azure Service Bus and Event Grid?', 'messages vs events, queues and topics, ordering, retries'],
    ['How do you monitor an Azure application?', 'Application Insights, Log Analytics, alerts, distributed tracing'],
  ],
  Kubernetes: [
    ['What is the difference between a Pod, a Deployment and a Service?', 'smallest unit, desired state and rolling updates, stable network access'],
    ['How do you roll out a new version without downtime?', 'rolling updates, readiness probes, rollback, blue-green or canary'],
    ['How do you pass configuration and secrets to a Pod?', 'ConfigMaps, Secrets, environment variables vs mounted files, external secret stores'],
    ['How would you debug a Pod stuck in CrashLoopBackOff?', 'kubectl describe and logs, events, probes, resource limits, image and config errors'],
  ],
  Docker: [
    ['What is the difference between an image and a container?', 'read-only layers vs a running instance, writable layer'],
    ['How do you make a Docker image smaller and safer?', 'multi-stage builds, slim base images, .dockerignore, non-root user, scanning'],
    ['How do containers on different hosts talk to each other?', 'networks, published ports, orchestrators and service discovery'],
  ],
  DevOps: [
    ['Describe a CI/CD pipeline you have built.', 'build, test, scan, deploy stages, environments, approvals, rollback'],
    ['What is infrastructure as code?', 'Terraform, Bicep or ARM, versioned and repeatable environments, drift'],
    ['How do you measure DevOps success?', 'deployment frequency, lead time, change failure rate, time to restore'],
  ],
  Microservices: [
    ['When would you not use microservices?', 'small teams, simple domains, operational cost; a modular monolith first'],
    ['How do services keep data consistent?', 'database per service, events, sagas, eventual consistency, idempotency'],
    ['How do you handle a slow or failing downstream service?', 'timeouts, retries with backoff, circuit breakers, fallbacks'],
  ],
  'REST API': [
    ['What makes an API RESTful?', 'resources, HTTP verbs, status codes, statelessness'],
    ['How do you version an API?', 'URL or header versioning, backward compatibility, deprecation policy'],
    ['How do you secure an API?', 'HTTPS, OAuth2 or JWT, input validation, rate limiting, least privilege'],
  ],
  SQL: [
    ['What is the difference between INNER JOIN and LEFT JOIN?', 'matching rows only vs all rows from the left table with NULLs'],
    ['How do indexes speed up queries, and what do they cost?', 'clustered vs non-clustered, seeks vs scans, slower writes, more storage'],
    ['How would you find and fix a slow query?', 'execution plan, missing indexes, SARGable filters, statistics'],
    ['What are transactions and isolation levels?', 'ACID, read committed vs serializable, locking and deadlocks'],
  ],
  JavaScript: [
    ['What is a closure?', 'a function remembering variables from its outer scope, practical uses'],
    ['How does the event loop work?', 'call stack, task and microtask queues, promises vs setTimeout'],
    ['What is the difference between var, let and const?', 'function vs block scope, hoisting, reassignment'],
  ],
  'Node.js': [
    ['Why is Node.js good for I/O-heavy work?', 'non-blocking I/O, the event loop, where CPU-heavy work hurts'],
    ['How do you handle errors in async code?', 'try/catch with await, rejected promises, process-level handlers'],
    ['How do you scale a Node.js service?', 'cluster or multiple instances, a load balancer, stateless design, worker threads'],
  ],
  Angular: [
    ['How does change detection work in Angular?', 'zones or signals, OnPush, avoiding unnecessary checks'],
    ['What are Observables and how are they different from Promises?', 'RxJS streams, multiple values, cancellation, operators'],
    ['How do you share data between components?', 'inputs and outputs, services, signals or a state store'],
  ],
  React: [
    ['What are hooks and what are their rules?', 'useState, useEffect, only at the top level, custom hooks'],
    ['How do you avoid unnecessary re-renders?', 'memo, useMemo, useCallback, keys, state placement'],
    ['How do you manage state in a large React app?', 'lifting state, context, a store like Redux or Zustand, server state libraries'],
  ],
  Python: [
    ['What is the difference between a list and a tuple?', 'mutable vs immutable, use as dict keys, performance'],
    ['What are generators and why use them?', 'yield, lazy evaluation, low memory for large data'],
    ['How do you manage dependencies in a Python project?', 'virtual environments, requirements or pyproject, pinned versions'],
  ],
  AWS: [
    ['What is the difference between EC2, Lambda and ECS?', 'virtual machines vs serverless functions vs containers, cost and scaling'],
    ['How do you give an application access to S3 securely?', 'IAM roles, least privilege, no long-lived keys'],
    ['How do you design for high availability on AWS?', 'multiple Availability Zones, load balancers, auto scaling, backups'],
  ],
  Security: [
    ['Name three OWASP Top 10 risks and how you prevent them.', 'injection, broken access control, misconfiguration; parameterised queries, checks on the server, secure defaults'],
    ['How do you store passwords safely?', 'slow salted hashing like bcrypt or Argon2, never plain text or reversible encryption'],
    ['What is the difference between authentication and authorization?', 'who you are vs what you may do; examples with tokens and roles'],
  ],
  BizTalk: [
    ['Explain the BizTalk message flow.', 'receive locations and ports, pipelines, MessageBox, subscriptions, send ports'],
    ['When would you use an orchestration instead of content-based routing?', 'long-running processes, correlation, transactions vs simple routing'],
    ['How would you migrate BizTalk integrations to Azure?', 'Logic Apps, Service Bus, API Management, migration in phases'],
  ],
  Testing: [
    ['What is the difference between unit, integration and end-to-end tests?', 'scope, speed, the test pyramid'],
    ['How do you decide what to automate?', 'repeated, stable, high-risk flows; cost of maintenance'],
    ['How do you deal with flaky tests?', 'find the cause, waits instead of sleeps, isolated test data, quarantine'],
  ],
  'Generative AI': [
    ['How does retrieval-augmented generation (RAG) work?', 'embeddings, vector search, adding retrieved text to the prompt, citing sources'],
    ['How do you reduce hallucinations?', 'grounding in data, clear instructions, evaluation, asking the model to say when it does not know'],
    ['How do you evaluate an LLM feature before launch?', 'test sets, automatic and human review, cost and latency checks, safety'],
  ],
};
