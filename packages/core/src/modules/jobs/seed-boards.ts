import type { Board } from '@core/modules/jobs/types';

/**
 * Company job boards scanned for every user, on top of the boards users add themselves.
 * Picked because each one listed engineering openings in India when it was checked (December 2026).
 * A board that disappears just logs an error during refresh; it never fails the run.
 */
export const SEED_BOARDS: readonly Board[] = [
  // Greenhouse
  { type: 'greenhouse', slug: 'okta', company: 'Okta', domain: 'okta.com' },
  { type: 'greenhouse', slug: 'zscaler', company: 'Zscaler', domain: 'zscaler.com' },
  { type: 'greenhouse', slug: 'mongodb', company: 'MongoDB', domain: 'mongodb.com' },
  { type: 'greenhouse', slug: 'databricks', company: 'Databricks', domain: 'databricks.com' },
  { type: 'greenhouse', slug: 'rubrik', company: 'Rubrik', domain: 'rubrik.com' },
  { type: 'greenhouse', slug: 'stripe', company: 'Stripe', domain: 'stripe.com' },
  { type: 'greenhouse', slug: 'hackerrank', company: 'HackerRank', domain: 'hackerrank.com' },
  { type: 'greenhouse', slug: 'twilio', company: 'Twilio', domain: 'twilio.com' },
  { type: 'greenhouse', slug: 'gitlab', company: 'GitLab', domain: 'gitlab.com' },
  { type: 'greenhouse', slug: 'toast', company: 'Toast', domain: 'toasttab.com' },
  { type: 'greenhouse', slug: 'druva', company: 'Druva', domain: 'druva.com' },
  { type: 'greenhouse', slug: 'sumologic', company: 'Sumo Logic', domain: 'sumologic.com' },
  { type: 'greenhouse', slug: 'newrelic', company: 'New Relic', domain: 'newrelic.com' },
  { type: 'greenhouse', slug: 'coinbase', company: 'Coinbase', domain: 'coinbase.com' },
  { type: 'greenhouse', slug: 'samsara', company: 'Samsara', domain: 'samsara.com' },
  { type: 'greenhouse', slug: 'inmobi', company: 'InMobi', domain: 'inmobi.com' },
  { type: 'greenhouse', slug: 'razorpaysoftwareprivatelimited', company: 'Razorpay', domain: 'razorpay.com' },
  { type: 'greenhouse', slug: 'airbnb', company: 'Airbnb', domain: 'airbnb.com' },
  { type: 'greenhouse', slug: 'groww', company: 'Groww', domain: 'groww.in' },
  { type: 'greenhouse', slug: 'elastic', company: 'Elastic', domain: 'elastic.co' },
  { type: 'greenhouse', slug: 'datadog', company: 'Datadog', domain: 'datadoghq.com' },
  // Lever
  { type: 'lever', slug: 'hevodata', company: 'Hevo Data', domain: 'hevodata.com' },
  { type: 'lever', slug: 'paytm', company: 'Paytm', domain: 'paytm.com' },
  { type: 'lever', slug: 'meesho', company: 'Meesho', domain: 'meesho.com' },
  { type: 'lever', slug: 'fampay', company: 'FamPay', domain: 'famapp.in' },
  { type: 'lever', slug: 'netomi', company: 'Netomi', domain: 'netomi.com' },
  { type: 'lever', slug: 'cred', company: 'CRED', domain: 'cred.club' },
  { type: 'lever', slug: 'pocketfm', company: 'Pocket FM', domain: 'pocketfm.com' },
  // Ashby
  { type: 'ashby', slug: 'sarvam', company: 'Sarvam AI', domain: 'sarvam.ai' },
  { type: 'ashby', slug: 'plane', company: 'Plane', domain: 'plane.so' },
  { type: 'ashby', slug: 'harvey', company: 'Harvey', domain: 'harvey.ai' },
  { type: 'ashby', slug: 'atlan', company: 'Atlan', domain: 'atlan.com' },
  { type: 'ashby', slug: 'openai', company: 'OpenAI', domain: 'openai.com' },
  { type: 'ashby', slug: 'zapier', company: 'Zapier', domain: 'zapier.com' },
  // Workday (tenant/wdN/site)
  { type: 'workday', slug: 'adobe/wd5/external_experienced', company: 'Adobe', domain: 'adobe.com' },
  { type: 'workday', slug: 'mastercard/wd1/CorporateCareers', company: 'Mastercard', domain: 'mastercard.com' },
  { type: 'workday', slug: 'nvidia/wd5/NVIDIAExternalCareerSite', company: 'NVIDIA', domain: 'nvidia.com' },
  { type: 'workday', slug: 'paypal/wd1/jobs', company: 'PayPal', domain: 'paypal.com' },
  { type: 'workday', slug: 'target/wd5/targetcareers', company: 'Target', domain: 'target.com' },
  { type: 'workday', slug: 'hpe/wd5/Jobsathpe', company: 'Hewlett Packard Enterprise', domain: 'hpe.com' },
];
