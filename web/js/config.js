// Owner settings for this deployment. Everything here is public (it is served to every browser),
// so never put a secret here. See docs/DEPLOY.md.
export const CONFIG = {
  // Turn on once Firebase is set up. While false, the app is completely free with no limits.
  licensingEnabled: true,

  // Firebase web settings (Project settings → General → Your apps → Web app). Public by design.
  firebaseProjectId: 'job-autopilot-f468b',
  firebaseApiKey: 'AIzaSyAVz7WtImWwxWvmCZxcTjA6eyf2i8rDWoo',

  // Google sign-in for online mode (optional). The OAuth "Web client" ID that Firebase created when the
  // Google provider was enabled (Authentication → Sign-in method → Google → Web SDK configuration).
  // Public by design. Leave empty to hide Google sign-in; the app then stays fully offline.
  googleClientId: '610218439226-rgafghcvkto6mkg7jvijbt932johqkq5.apps.googleusercontent.com',

  // Owner of the admin page (#admin). Must match the email in firebase/firestore.rules.
  ownerEmail: 'vimal13789.work@gmail.com',

  // Plan and payment
  priceInr: 9,
  planDays: 30,
  trialDays: 7,
  upiId: 'randomdopamine13789@aubank',
  payeeName: 'Job Autopilot',
  supportContact: '', // e.g. WhatsApp number or email shown on the plan screen
};
