/**
 * Configuration options for the Regive component
 */
export interface RegiveOptions {
  /** Comma-separated amounts, each one will be a submit button */
  amount?: string;

  /** Message to convince people to regive */
  heading?: string;

  /** Message to show after the form is submitted */
  thankYouMessage?: string;

  /** Additional parameters to pass to the iFrame */
  params?: string;

  /** Set to false to disable confetti, or provide comma-separated hex color list */
  confetti?: string | boolean;

  /** Background color */
  bgColor?: string;

  /** Text color */
  txtColor?: string;

  /** Button background color */
  buttonBgColor?: string;

  /** Button text color */
  buttonTxtColor?: string;

  /** Button Label (It can have a merge tag {{amount}}) */
  buttonLabel?: string;

  /** Layout theme - If not part of the predefined themes, it will be used as a custom theme */
  theme?: string;

  /** Layout theme rules - If certain gift amounts meet the threshold, a different theme on page will be used */
  themeRules?: string;

  /** Source of the donation (saved in supporter.appealCode). Set to "original" to reuse the appeal code from the original gift */
  source?: string;

  /** Base page ID to process the donation through */
  basePage?: string;

  /** Set to false to receive supporter details from the host page instead of EN's chained session */
  chain?: boolean;

  /** Enable digital wallet payment methods */
  digitalWallets?: boolean;

  /** Show regive in a modal dialog that opens once the banner is ready */
  lightbox?: boolean;

  /** Width of the lightbox dialog - any CSS width (e.g. "600px"); capped at 90% of the screen */
  lightboxWidth?: string;

  /** Animate the lightbox in and out with the selected template's @keyframes regive-lightbox-in / -out / -success-out (only with lightbox; default false) */
  lightboxAnimate?: boolean;

  /** Enable test mode without actual form submission */
  test?: boolean;

  /** Specify a payment method for testing purposes (e.g., "card", "stripedigitalwallet") */
  testMethod?: string;

  /** Comma-separated list of mandatory field names to ignore when empty */
  ignoreRequiredFields?: string;

  /** Amount that supporter gifted during their initial gift, formatted with the currency symbol */
  giftAmount?: string;

  /** Minimum amount that can be gifted */
  minAmount?: string;

  /** Maximum amount that can be gifted */
  maxAmount?: string;

  /** Comma-separated list of rounding tiers for percentage gifts */
  roundingTiers?: string;

  /** Donation frequency for the regive donation: "onetime" (default), "monthly", "quarterly", or "annual". Recurring day defaults to the current day. */
  frequency?: string;

  /** Comma-separated list of original gift frequencies for which regive should not be shown (e.g. "annual,monthly") */
  hideForFrequency?: string;
}
