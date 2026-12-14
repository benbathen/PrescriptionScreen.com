/**
 * Single authoritative pricing configuration shared between the Angular client
 * and Express SSR/Stripe backend.
 */
export const PRICING_CONFIG = {
  /** Authoritative Stripe Product ID (overridable via server STRIPE_PRODUCT_ID env var) */
  defaultStripeProductId: 'prod_VVcRi24IZtl1QW',
  /** Authoritative price in smallest currency unit (2000 = $20.00 USD) */
  amountCents: 2000,
  /** Authoritative price in whole dollars */
  amountDollars: 20,
  /** Authoritative ISO-4217 currency code */
  currency: 'usd' as const,
  /** Short customer-facing price label */
  displayShort: '$20',
  /** Full customer-facing price label */
  displayFull: '$20.00 USD',
  /** Concise payment terms label */
  termsLabel: 'One-Time Purchase · No subscription · No recurring charges',
  /** Product title used for Stripe line items */
  reportProductName: 'Prescription Screen Personalized Medication Report',
  /** Product description used for Stripe line items */
  reportProductDescription:
    'One-time personalized medication review, clinical references, and printable Physician Discussion Packet (PDF).',
} as const;
