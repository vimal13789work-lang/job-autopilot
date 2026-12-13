// Owner settings for this deployment. Everything here is public (it is served to every browser),
// so never put a secret here. See docs/DEPLOY.md.
export const CONFIG = {
  // Turn on once Firebase is set up. While false, the app is completely free with no limits.
  licensingEnabled: false,

  // Firebase web settings (Project settings → General → Your apps → Web app). Public by design.
  firebaseProjectId: '',
  firebaseApiKey: '',

  // Plan and payment
  priceInr: 99,
  planDays: 30,
  trialDays: 7,
  upiId: '',          // e.g. yourname@okaxis
  payeeName: 'Job Autopilot',
  supportContact: '', // e.g. WhatsApp number or email shown on the plan screen
};
