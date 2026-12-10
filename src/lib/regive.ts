import { ENGrid } from "./engrid";
import { RegiveOptions } from "./regive-options";
import { RegiveLightbox } from "./regive-lightbox";
import {
  collectLightboxKeyframes,
  lightboxKeyframeDefaults,
  lightboxMotionHooks,
} from "./regive-lightbox-keyframes";
import "./confetti";

const digitalWalletMethods = ["applepay", "googlepay", "stripedigitalwallet"]; // currently unsupported: "paypaltouch","paypal-touch","paypal-one-touch","paypal-onetouch", "daf"
const cardMethods = ["card", "cards", "CC", "VI", "MC", "DS", "AX"];
// Sanity ceiling for the gift amount - guards against garbage input (e.g. an
// encoded merge tag leaking through) resolving to an absurd ask
const maxGiftAmount = 100000;
// Hard ceiling for an additional Regive donation, independent of gift eligibility
const maxRegiveAmount = 100000;
// Default gift used in test mode to preview dynamic asks when no real gift is
// available (and no min-amount is set to preview the fallback state)
const defaultTestGiftAmount = 50;
const unchainedPrefillTimeout = 10000;
const unchainedPrefillFields = [
  "supporter.firstName",
  "supporter.lastName",
  "supporter.emailAddress",
  "supporter.address1",
  "supporter.address2",
  "supporter.city",
  "supporter.region",
  "supporter.postcode",
  "supporter.country",
  "supporter.phoneNumber2",
] as const;

export class Regive {
  private readonly ENgrid = ENGrid;
  private debugMode: boolean = false;
  private _observer: MutationObserver | null = null;
  private options: RegiveOptions | undefined;
  private readonly isEmbedded: boolean = window !== window.parent;
  private readonly isChained: boolean = !!this.ENgrid.getUrlParameter("chain");
  private isExited: boolean = false;
  private isCaptchaUnlocked: boolean = false;
  private iFrameId: string | null = null;
  // Lightboxes (lightbox="true") keyed by the .regive-container they wrap
  private readonly lightboxes = new Map<HTMLElement, RegiveLightbox>();

  private readonly themes = [
    "button-right",
    "button-left",
    "button-top",
    "stacked",
  ];

  constructor() {
    const regiveScript = document.querySelector("script[src*='regive']");
    // Check if the script is loaded with debug mode
    if (regiveScript) {
      const regiveScriptSrc = (regiveScript as HTMLScriptElement).src;
      this.debugMode = regiveScriptSrc.includes("debug");
    }
    this.log("Initializing Regive class");

    if (!this.isDonationPage()) {
      this.log("Not a donation page. Regive will not run.", "⚠️");
      this.exit();
      return;
    }

    if (this.isFirstPage()) {
      this.log("Detected first page of the donation process");
      this.handleFirstPage();
    } else if (this.isThankYouPage()) {
      this.log("Detected thank-you page");
      this.handleThankYouPage();
    } else {
      this.log("Page is neither the first page nor the thank-you page", "⚠️");
    }
  }

  // Create init function
  public static init() {
    const regive = new Regive();
    if (!regive.isExited) {
      regive.log("Regive initialized");
    } else {
      regive.log("Regive initialization was exited", "🚪");
    }
  }

  private hasCaptcha(): boolean {
    const hasCaptcha = !!document.querySelector(".g-recaptcha");
    this.log("Checking if the page has a CAPTCHA", "ℹ️", { hasCaptcha });
    return hasCaptcha;
  }

  private isDonationPage(): boolean {
    const isDonation = this.ENgrid.getPageType() === "DONATION";
    this.log("Checking if the page is a donation page", "ℹ️", { isDonation });
    return isDonation;
  }

  private isFirstPage(): boolean {
    const isFirst = this.ENgrid.getPageNumber() === 1;
    this.log("Checking if the page is the first page", "ℹ️", { isFirst });
    return isFirst;
  }

  private isThankYouPage(): boolean {
    const isThankYou = this.ENgrid.isThankYouPage();
    this.log("Checking if the page is a thank-you page", "ℹ️", {
      isThankYou,
    });
    return isThankYou;
  }

  private handleFirstPage() {
    this.log("Handling the first page", "🥇", {
      embedded: this.isEmbedded,
      chained: this.isChained,
    });

    if (this.isEmbedded) {
      this.log("Page is embedded", "ℹ️");
      this.loadOptionsFromUrl();
      const enjsCheckAvailable = !!this.ENgrid.checkNested(
        window.EngagingNetworks,
        "require",
        "_defined",
        "enjs",
        "checkSubmissionFailed"
      );
      const enjsSubmissionFailed = !!(
        enjsCheckAvailable &&
        window.EngagingNetworks?.require._defined.enjs.checkSubmissionFailed()
      );
      const errorListItems = Array.from(
        document.querySelectorAll<HTMLElement>(".en__errorList li")
      );
      const errorMessages = errorListItems
        .map((item) => item.textContent?.trim())
        .filter((text): text is string => !!text);
      const submissionFailed =
        enjsSubmissionFailed || errorListItems.length > 0;
      if (submissionFailed) {
        this.log(
          `Server-side submission failed. Exiting. Details: ${JSON.stringify(
            {
              enjsCheckAvailable,
              enjsSubmissionFailed,
              errorListItemCount: errorListItems.length,
              errorMessages,
            },
            null,
            2
          )}`,
          "🔴"
        );
        this.exit();
        return;
      }
      if (this.options?.chain === false) {
        this.waitForSupporterPrefill();
        return;
      }
      this.initializeEmbeddedFirstPage();
    } else {
      this.log("Page is not embedded. Watching tokens", "🟢");
      this.clearStorage();
      this.watchTokens();
    }
  }

  private initializeEmbeddedFirstPage() {
    const paymentMethod =
      this.options?.test && this.options?.testMethod
        ? this.options?.testMethod
        : this.detectPaymentMethod();
    this.log("Detected payment method", "💳", paymentMethod);
    // Must run before the required fields check: selecting the card payment
    // type can reveal a mandatory card holder name that EN does not prefill
    if (cardMethods.includes(paymentMethod)) {
      this.restoreCardHolderName();
    }
    if (
      ((digitalWalletMethods.includes(paymentMethod) &&
        this.options?.digitalWallets) ||
        cardMethods.includes(paymentMethod)) &&
      this.hasRequiredFields() &&
      (this.isChained || this.options?.chain === false)
    ) {
      this.log("Conditions met to hide the donation form and add a banner", "🟢");
      this.ENgrid.setBodyData("embedded", "true");
      this.hideAll();
      this.addCustomBanner(paymentMethod);
      if (this.isExited) return;
      this.writeHiddenFields(paymentMethod);
      if (this.isExited) return;
      this.sendMessageToParent("loaded");
    } else {
      this.log("Conditions not met to modify the embedded page", "⚠️");
      this.exit();
    }
  }

  private applySupporterPrefill(value: unknown): boolean {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return false;
    }
    const values = value as Record<string, unknown>;
    unchainedPrefillFields.forEach((name) => {
      const fieldValue = values[name];
      if (typeof fieldValue === "string") {
        this.ENgrid.setFieldValue(name, fieldValue);
      }
    });
    return true;
  }

  private waitForSupporterPrefill() {
    const onMessage = (event: MessageEvent) => {
      if (
        event.source !== window.parent ||
        !event.data ||
        event.data.sender !== "regive" ||
        event.data.action !== "prefill"
      ) {
        return;
      }
      if (!this.applySupporterPrefill(event.data.value)) return;

      window.clearTimeout(timeout);
      window.removeEventListener("message", onMessage);
      this.log("Applied supporter details from the host page", "📩");
      this.initializeEmbeddedFirstPage();
    };

    window.addEventListener("message", onMessage);
    const timeout = window.setTimeout(() => {
      window.removeEventListener("message", onMessage);
      this.log(
        "chain=false: no supporter details received from host page",
        "⚠️"
      );
      this.exit();
    }, unchainedPrefillTimeout);
    this.sendMessageToParent("ready");
  }

  private handleThankYouPage() {
    this.log("Handling the thank-you page", "🥈", {
      embedded: this.isEmbedded,
      chained: this.isChained,
    });

    if (this.isEmbedded) {
      this.log("Page is embedded", "ℹ️");
      this.loadOptionsFromUrl();
      if (this.wasSubmittedViaRegive()) {
        const regiveHeight = localStorage.getItem("regive-height") || "150";
        // Set the height of the body to the height of the regive banner
        this.hideAll();
        document.body.style.height = regiveHeight + "px";
        this.sendMessageToParent("height", regiveHeight);
        this.sendMessageToParent("loaded");
        this.sendMessageToParent("celebrate");
        this.sendMessageToParent("success");
      } else {
        this.log("Form was not submitted via Regive", "⚠️");
        this.exit();
      }
    } else {
      this.log(
        "Page is not embedded. Replacing <regive> tag with an <iframe>",
        "🟢"
      );
      this.replaceRegiveTagWithIframe();
      this.listenForMessagesFromChild();
    }
  }

  private hideAll() {
    this.log("Hiding all elements on the page", "🔴");
    // Hide all elements on body
    const elements = document.querySelectorAll("body > *");
    elements.forEach((element) => {
      if (
        ["script", "style", "noscript", "link"].includes(
          element.tagName.toLowerCase()
        )
      ) {
        return;
      }
      this.log("Hiding element", "🔴", { element });
      if (element instanceof HTMLElement) {
        element.style.display = "none";
      }
    });
  }

  private celebrate(colors: string, originY: number = 0.5) {
    if (colors === "false") {
      this.log("Confetti disabled", "🔴");
      return;
    }
    this.log("Celebrating the donation", "🎉", {
      colors,
      originY,
    });

    const confettiColors =
      colors === "default"
        ? []
        : colors.split(",").map((color) => color.trim());

    const duration = 4 * 1000;
    const animationEnd = Date.now() + duration;
    const defaults: {
      startVelocity: number;
      ticks: number;
      zIndex: number;
      colors?: string[];
    } = {
      startVelocity: 30,
      ticks: 100,
      zIndex: 100000,
    };
    if (confettiColors.length > 0) {
      defaults.colors = confettiColors;
    }

    const randomInRange = (min: number, max: number) => {
      return Math.random() * (max - min) + min;
    };

    const interval = setInterval(() => {
      const timeLeft = animationEnd - Date.now();

      if (timeLeft <= 0) {
        return clearInterval(interval);
      }
      const particleCount = 60 * (timeLeft / duration);
      window.confetti(
        Object.assign({}, defaults, {
          particleCount,
          spread: randomInRange(50, 70),
          angle: randomInRange(55, 125),
          origin: { x: randomInRange(0.2, 0.8), y: originY },
        })
      );
      window.confetti(
        Object.assign({}, defaults, {
          particleCount,
          spread: randomInRange(50, 70),
          angle: randomInRange(55, 125),
          origin: { x: randomInRange(0.2, 0.8), y: originY },
        })
      );
    }, 250);
  }

  // Get the Y position of an element in the viewport
  private getElementYPosition(element: HTMLElement): number {
    const rect = element.getBoundingClientRect();
    const viewportHeight = window.innerHeight;
    const elementCenter = rect.top + rect.height / 2;
    const normalizedPosition = elementCenter / viewportHeight;
    return parseFloat(Math.max(0, Math.min(1, normalizedPosition)).toFixed(2));
  }

  private addCustomBanner(paymentMethod: string) {
    if (this.options?.test) {
      this.log("Adding a custom banner to the page IN TEST MODE", "⚠️");
    } else {
      this.log("Adding a custom banner to the page", "🟢");
    }

    const currencySymbol = this.ENgrid.getCurrencySymbol();

    const hasCaptcha = this.hasCaptcha();

    const amounts = this.options?.amount?.split(",") || ["5"];
    // Value of the first (or only) amount button, formatted as USD for the
    // {{ask-amount}} merge tag
    const askAmount = this.formatAskAmount(amounts[0]);
    const labels: string[] = [];
    const bgColor = this.options?.bgColor || "#FFF";
    const txtColor = this.options?.txtColor || "#333";
    const buttonBgColor = this.options?.buttonBgColor || "#007BFF";
    const buttonTxtColor = this.options?.buttonTxtColor || "#FFF";
    const buttonLabel = this.options?.buttonLabel || "Add {{amount}}";
    const buttonLabelRegex = new RegExp("{{amount}}", "g");
    const digitalWalletsEnabled =
      this.options?.digitalWallets &&
      digitalWalletMethods.includes(paymentMethod);
    // lightbox-animate: the built-in template carries the default motions,
    // which a custom template's own @keyframes override (they come later)
    const lightboxAnimate =
      this.options?.lightbox === true && this.options?.lightboxAnimate === true;
    amounts.forEach((amount) => {
      const label = buttonLabel.replace(
        buttonLabelRegex,
        `<span class="regive-currency">${currencySymbol}</span><span class="regive-amount">${amount.trim()}</span>`
      );
      labels.push(label);
    });

    const heading = this.options?.heading || null;
    let theme = "stacked";
    if (this.options) {
      theme = this.getTheme(this.options);
    }
    let template;
    const isTest = this.options?.test || false;

    const templateCSS = `
    <style>
      .regive-embed {
        --regive-bg-color: ${bgColor};
        --regive-txt-color: ${txtColor};
        --regive-button-bg-color: ${buttonBgColor};
        --regive-button-txt-color: ${buttonTxtColor};
      }
      .regive-embed .regive-banner {
        background-color: var(--regive-bg-color);
        color: var(--regive-txt-color);
      }
      .regive-embed .regive-heading {
        color: var(--regive-txt-color);
      }
      .regive-embed .regive-amount-btn {
        border: 1px solid var(--regive-button-bg-color);
        ${
          digitalWalletsEnabled
            ? `
          background-color: var(--regive-button-txt-color);
          color: var(--regive-button-bg-color);
        `
            : `
          background-color: var(--regive-button-bg-color);
          color: var(--regive-button-txt-color);
        `
        }
      }
      .regive-embed .regive-amount-btn:hover:not(:disabled):not(.regive-selected) {
        background-color: color-mix(
          in srgb,
          ${
            digitalWalletsEnabled
              ? "var(--regive-button-txt-color) 85%, var(--regive-button-bg-color)"
              : "var(--regive-button-bg-color) 85%, var(--regive-button-txt-color)"
          }
        );
        color: var(--regive-button-txt-color);
      }
      .regive-embed .regive-amount-btn.regive-selected,
      .regive-embed .regive-amount-btn.regive-selected:hover:not(:disabled) {
        background-color: ${
          digitalWalletsEnabled
            ? "var(--regive-button-bg-color)"
            : "var(--regive-button-txt-color)"
        };
        color: ${
          digitalWalletsEnabled
            ? "var(--regive-button-txt-color)"
            : "var(--regive-button-bg-color)"
        };
        box-shadow: 0 0 0 2px var(--regive-button-bg-color);
      }
      .regive-embed .regive-amount-btn:disabled {
        opacity: 0.5;
        filter: grayscale(70%);
        cursor: not-allowed;
      }
      .interaction-lock {
        pointer-events: none;
        cursor: not-allowed;
        opacity: 0.5;
      }
      ${
        digitalWalletsEnabled
          ? `
      .regive-wallets-wrapper {
        margin: 0 20px;
      }
      `
          : ""
      }
      ${
        lightboxAnimate
          ? lightboxMotionHooks
              .map((hook) => lightboxKeyframeDefaults[hook])
              .join("\n")
          : ""
      }
    </style>
    `;
    // Resolve the theme with a fallback chain: theme rule -> theme attribute -> "stacked"
    const attributeTheme = this.options?.theme || "stacked";
    const themeCandidates = [theme, attributeTheme, "stacked"].filter(
      (candidate, index, arr) => arr.indexOf(candidate) === index
    );
    for (const candidate of themeCandidates) {
      // Built-in themes need no template lookup
      if (this.themes.includes(candidate)) {
        theme = candidate;
        break;
      }
      const templateElement = document.getElementById(candidate);
      if (!templateElement) {
        this.log(
          `Custom theme "${candidate}" not found - Trying next fallback`,
          "🔴"
        );
        continue;
      }
      const templateContent = templateElement.innerHTML;
      // Check if the template has {{button}}
      if (!templateContent.includes("{{button}}")) {
        this.log(
          `Custom theme "${candidate}" does not have {{button}} - Trying next fallback`,
          "🔴"
        );
        continue;
      }
      this.log("Using custom theme from the page", "🟢", candidate);
      theme = candidate;
      template =
        templateCSS +
        templateContent.replace(
          "{{button}}",
          `
          <div class="regive-amounts">
            ${amounts
              .map((amount, index) => {
                return `<button class="regive-amount-btn" data-amount="${amount.trim()}" ${hasCaptcha ? "disabled" : ""}>${
                  labels[index]
                }</button>`;
              })
              .join("")}
          </div>
          ${digitalWalletsEnabled ? '<div class="regive-wallets-wrapper"></div>' : ""}
          `
        );
      template = template.replace(
        /{{heading}}/g,
        heading ? `<h1 class="regive-heading">${heading}</h1>` : ""
      );
      // Global string replace so {{ask-amount}} works anywhere in the
      // template, including <style> blocks and pseudo-element content
      template = template.replace(/{{ask-amount}}/g, askAmount);
      template = template.replace(/{{theme}}/g, theme ? theme : "");
      template = template.replace(/{{bg-color}}/g, bgColor ? bgColor : "");
      template = template.replace(/{{txt-color}}/g, txtColor ? txtColor : "");
      template = template.replace(
        /{{button-bg-color}}/g,
        buttonBgColor ? buttonBgColor : ""
      );
      template = template.replace(
        /{{button-txt-color}}/g,
        buttonTxtColor ? buttonTxtColor : ""
      );
      templateElement.remove();
      break;
    }
    if (!template) {
      this.log(`Using theme ${theme}`, "🟢");
      template = `
    ${templateCSS}
    <div class="regive-banner" data-theme="${theme}">
      ${heading ? `<h1 class="regive-heading">${heading}</h1>` : ""}
      ${hasCaptcha ? `<div class="regive-captcha-container"></div>` : ""}
      <div class="regive-amounts">
        ${amounts
          .map((amount, index) => {
            return `<button class="regive-amount-btn" data-amount="${amount.trim()}" ${hasCaptcha ? "disabled" : ""}>${
              labels[index]
            }</button>`;
          })
          .join("")}
      </div>
      ${digitalWalletsEnabled ? `<div class="regive-wallets-wrapper ${hasCaptcha ? "interaction-lock" : ""}"></div>` : ""}
      </div>
    `;
    }

    const banner = document.createElement("div");
    banner.setAttribute("class", "regive-embed");
    if (isTest) {
      window.setTimeout(() => {
        banner.classList.add("regive-test");
      }, 2000);
    }
    banner.innerHTML = template;
    document.body.appendChild(banner);
    if (lightboxAnimate) {
      // The parent animates its dialog with the rendered template's motions.
      // Sent before "enabled" and "loaded": messages from one window arrive
      // in order, so the parent has them before it opens the dialog.
      this.sendMessageToParent("lightbox-animations", {
        keyframes: collectLightboxKeyframes(banner, (message, emoji, data) =>
          this.log(message, emoji, data)
        ),
      });
    }
    // Create a resize observer to send the height to the parent every time the banner is resized
    const resizeObserver = new ResizeObserver(() => {
      const bannerHeight = banner.getBoundingClientRect().height;
      if (bannerHeight > 0) {
        this.sendHeightToParent();
      }
    });
    resizeObserver.observe(banner);
    // Add event listeners to the buttons
    const buttons = banner.querySelectorAll(".regive-amount-btn");
    buttons.forEach((button) => {
      button.addEventListener("click", (event) => {
        const amount = (event.currentTarget as HTMLButtonElement).dataset
          .amount as string;
        this.log("Amount button clicked", "💰", { amount });
        if (digitalWalletsEnabled) {
          // Mark the button as selected, unmark other buttons.
          buttons.forEach((btn) => {
            if (btn === event.currentTarget) {
              btn.classList.add("regive-selected");
            } else {
              btn.classList.remove("regive-selected");
            }
          });
          if (!this.setAmount(amount)) {
            this.exit();
            return;
          }
        } else {
          this.submitForm(amount);
        }
      });
    });
    // Send banner height to parent
    this.sendHeightToParent();
    if (hasCaptcha) {
      // Teleport '.en__captcha' to '.regive-captcha-container'
      const captchaContainer = banner.querySelector(
        ".regive-captcha-container"
      ) as HTMLDivElement | null;
      if (!captchaContainer) {
        this.log(
          'CAPTCHA detected but the theme has no captcha container. Custom themes must include <div class="regive-captcha-container"></div>. Regive will not run.',
          "🔴"
        );
        this.exit();
        return;
      }
      const captcha = document.querySelector(
        ".en__captcha"
      ) as HTMLElement | null;
      if (captcha) {
        this.log(
          "CAPTCHA found in the page, teleporting it to the banner",
          "🟢"
        );
        captchaContainer.appendChild(captcha);
        this.overrideCaptchaCallbacks(captcha);
        this.sendHeightToParent();
      } else {
        this.log(
          "CAPTCHA not found in the page, setting up mutation observer to watch for it",
          "⚠️"
        );
        const observer = new MutationObserver(() => {
          const captchaElement = document.querySelector(
            ".en__captcha"
          ) as HTMLElement | null;
          if (captchaElement) {
            this.log(
              "CAPTCHA found in the page, teleporting it to the banner",
              "🟢"
            );
            clearTimeout(timer);
            observer.disconnect();
            captchaContainer.appendChild(captchaElement);
            this.overrideCaptchaCallbacks(captchaElement);
            this.sendHeightToParent();
          }
        });
        observer.observe(document.body, { childList: true, subtree: true });
        const timer = setTimeout(() => {
          observer.disconnect();
          // Do a final check to see if g-recaptcha has a parent with class 'en__captcha' -- if it doesn't then we can assume the captcha is optional and we can proceed without it.
          // If it does have a parent with class 'en__captcha' then we can assume the captcha is required and we should exit.
          // In the case of PETA, they have a captcha but only make it required when not using digital wallets, so we need to check for the presence of the captcha in the DOM and not just assume it's required.
          const recaptcha = document.querySelector(
            ".g-recaptcha"
          ) as HTMLElement | null;
          if (recaptcha && recaptcha.closest(".en__captcha")) {
            this.log(
              "CAPTCHA not found in the page after 4 seconds, but g-recaptcha is present and has a parent with class 'en__captcha'. Assuming CAPTCHA is required, exiting.",
              "🔴"
            );
            this.exit();
          } else {
            this.log(
              "CAPTCHA not found in the page after 4 seconds, but g-recaptcha is not present or does not have a parent with class 'en__captcha'. Assuming CAPTCHA is optional, proceeding without it.",
              "⚠️"
            );
            this.unlockButtons();
          }
        }, 5000);
      }
    }
    if (digitalWalletsEnabled) {
      // Amount button setup - if there is only one amount option, hide the amount buttons and just use that amount. If there are multiple amount options, show the buttons and select the first one as default.
      if (amounts && amounts.length === 1) {
        this.log("Only one amount option, hiding amount buttons", "⚠️");
        const amountsWrapper = banner.querySelector(
          ".regive-amounts"
        ) as HTMLElement;
        if (amountsWrapper) {
          amountsWrapper.style.display = "none";
        }
      } else {
        this.log(
          "Multiple amount options, showing amount buttons and selecting first as default",
          "🟢"
        );
        banner
          .querySelector(".regive-amount-btn")
          ?.classList.add("regive-selected");
      }
      if (!this.setAmount(amounts[0].trim())) {
        this.exit();
        return;
      }
      const regiveWalletsWrapper = banner.querySelector(
        ".regive-wallets-wrapper"
      ) as HTMLElement;
      // Wait for the digital wallets form block (and the wallet UI inside it),
      // then move it into the banner and attach submit listeners
      this.waitForDigitalWalletUI(
        (digitalWalletsWrapper) => {
          regiveWalletsWrapper.insertAdjacentElement(
            "afterbegin",
            digitalWalletsWrapper
          );
          this.addDigitalWalletSubmitListeners(paymentMethod);
          this.sendMessageToParent("enabled");
        },
        () => this.exit()
      );
    } else {
      this.sendMessageToParent("enabled");
    }
  }

  // Resolves the theme from the gift amount and theme rules to a single theme
  // string. This runs before the theme lookup, which handles built-in themes,
  // custom <template> themes, and fallbacks.
  private getTheme(options: RegiveOptions) {
    // options.giftAmount is already normalized by processAmounts (including the
    // localStorage fallback), but parse it with the shared parser anyway in case
    // this is ever called with unprocessed options.
    const giftAmount = this.parseAmount(options.giftAmount);
    let selectedTheme = options.theme ?? "stacked";
    // Only apply theme rules if a positive gift amount is specified. In case we have a special theme for smaller amounts, it will be ignored if the gift amount is zero (implied unknown).
    let currentThreshold = -1;
    if (options.themeRules) {
      if (
        isNaN(giftAmount) ||
        giftAmount <= 0 ||
        giftAmount > maxGiftAmount
      ) {
        this.log(
          "Theme rules are set but the gift amount is unavailable. Theme rules will be ignored.",
          "⚠️"
        );
      } else {
        const rules = options.themeRules.split(",");
        for (const rule of rules) {
          const [thresholdStr, theme] = rule.split(":").map((s) => s.trim());
          const threshold = parseFloat(thresholdStr);
          if (isNaN(threshold) || !theme) {
            this.log(
              `Invalid theme rule: "${rule}". Skipping this rule.`,
              "⚠️"
            );
            continue;
          }
          if (giftAmount >= threshold && threshold > currentThreshold) {
            currentThreshold = threshold;
            selectedTheme = theme;
          }
        }
      }
    }
    this.log(`Selected theme: "${selectedTheme}"`, "🟢");
    return selectedTheme;
  }

  private unlockButtons() {
    this.log("Unlocking amount buttons", "🟢");
    const buttons = document.querySelectorAll(".regive-amount-btn");
    buttons.forEach((button) => {
      (button as HTMLButtonElement).disabled = false;
    });
    const regiveWalletsWrapper = document.querySelector(
      ".regive-wallets-wrapper"
    ) as HTMLElement | null;
    if (regiveWalletsWrapper) {
      regiveWalletsWrapper.classList.remove("interaction-lock");
    }
    this.isCaptchaUnlocked = true;
  }

  private lockButtons() {
    this.log("Locking amount buttons", "🔒");
    const buttons = document.querySelectorAll(".regive-amount-btn");
    buttons.forEach((button) => {
      (button as HTMLButtonElement).disabled = true;
    });
    const regiveWalletsWrapper = document.querySelector(
      ".regive-wallets-wrapper"
    ) as HTMLElement | null;
    if (regiveWalletsWrapper) {
      regiveWalletsWrapper.classList.add("interaction-lock");
    }
    this.isCaptchaUnlocked = false;
  }

  private overrideCaptchaCallbacks(captcha: HTMLElement) {
    // Get the g-recaptcha element inside the captcha container
    const recaptcha = captcha.querySelector(
      ".g-recaptcha"
    ) as HTMLElement | null;
    if (!recaptcha) {
      this.log(
        "g-recaptcha element not found inside the captcha container. aborting",
        "🔴"
      );
      this.exit();
      return;
    }
    // Override data-callback and data-expired-callback attributes
    // This relies on reCAPTCHA resolving the callback name on window at
    // invocation time (verified with reCAPTCHA v2). If the widget re-renders
    // (e.g. EN step reloads), the override must be re-applied.
    const globalWindow = window as Record<string, any>;
    const originalCallback = recaptcha.getAttribute("data-callback");
    const originalExpiredCallback = recaptcha.getAttribute(
      "data-expired-callback"
    );
    if (
      !originalCallback ||
      typeof globalWindow[originalCallback] !== "function"
    ) {
      this.log(
        `g-recaptcha data-callback "${originalCallback}" is missing or not a global function. Amount buttons would never unlock, aborting.`,
        "🔴"
      );
      this.exit();
      return;
    }
    // Run our handle Captcha function first, then call the original callback
    const original = globalWindow[originalCallback] as (token: string) => void;
    globalWindow[originalCallback] = (token: string) => {
      this.unlockButtons();
      original(token);
    };
    if (
      originalExpiredCallback &&
      typeof globalWindow[originalExpiredCallback] === "function"
    ) {
      // Run our handle Captcha expired function first, then call the original expired callback
      const originalExpired = globalWindow[
        originalExpiredCallback
      ] as () => void;
      globalWindow[originalExpiredCallback] = () => {
        this.lockButtons();
        originalExpired();
      };
    } else {
      this.log(
        `g-recaptcha data-expired-callback "${originalExpiredCallback}" is missing or not a global function. Buttons will not re-lock on token expiry.`,
        "⚠️"
      );
    }
  }

  private resolveAppealCode(): string {
    const source = this.options?.source?.trim() || "REGIVE";
    if (source.toLowerCase() !== "original") {
      return source;
    }
    const original = localStorage.getItem("regive-appealcode");
    if (original) {
      this.log("Using the original donation's appeal code", "💾", {
        original,
      });
      return original;
    }
    this.log(
      'source="original" but no original appeal code was captured. Falling back to "REGIVE"',
      "⚠️"
    );
    return "REGIVE";
  }

  private writeHiddenFields(paymentMethod: string) {
    const source = this.resolveAppealCode();
    const sourceField = this.ENgrid.getField(
      "supporter.appealCode"
    ) as HTMLInputElement;
    if (sourceField) {
      sourceField.value = source;
    } else {
      // Create the source field if it doesn't exist
      this.ENgrid.createHiddenInput("supporter.appealCode", source);
    }
    if (!this.setFrequency()) {
      this.log(
        "Could not set the configured donation frequency on this page. Exiting instead of submitting with the wrong frequency.",
        "🔴"
      );
      this.exit();
      return;
    }
    // Uncheck the fee cover box if it exists
    const feeCover = this.ENgrid.getField(
      "transaction.feecover"
    ) as HTMLInputElement;
    if (feeCover && feeCover.checked) {
      feeCover.checked = false;
    }
    const paymentTypeField = this.ENgrid.getField(
      "transaction.paymenttype"
    ) as HTMLInputElement;
    if (paymentTypeField) {
      paymentTypeField.value = paymentMethod;
    }
    const giveBySelect = document.querySelector(
      `input[name='transaction.giveBySelect'][value='${paymentMethod}']`
    ) as HTMLInputElement;
    if (giveBySelect) {
      this.log("Setting giveBySelect to match the payment method", "💾", {
        paymentMethod,
      });
      giveBySelect.checked = true;
    }
    if (cardMethods.includes(paymentMethod)) {
      this.writeHiddenCardFields(paymentMethod, source);
    }
  }

  private writeHiddenCardFields(paymentMethod: string, source: string) {
    const tokens = this.getVgsTokens();
    const expField = this.ENgrid.getField(
      "transaction.ccexpire"
    ) as HTMLInputElement;

    if (expField) {
      if (expField instanceof HTMLInputElement) {
        expField.value = tokens.exp || "";
        this.log("Setting expiration field value", "💾", {
          field: expField.name,
          value: tokens.exp || "",
        });
      } else {
        const expFieldValues = tokens.exp?.includes(",")
          ? tokens.exp.split(",")
          : tokens.exp?.split("/");
        if (expFieldValues && expFieldValues.length > 1) {
          const expFieldSelects = document.querySelectorAll(
            "select[name='transaction.ccexpire']"
          ) as NodeListOf<HTMLSelectElement>;
          expFieldSelects.forEach((select, index) => {
            if (index < expFieldValues.length) {
              select.value = expFieldValues[index].trim();
              this.log("Setting expiration field value", "💾", {
                field: select.name,
                value: expFieldValues[index].trim(),
              });
              // If an external script changes the select options, we need to update the selected value
              const observer = new MutationObserver(() => {
                if (select.value !== expFieldValues[index].trim()) {
                  select.value = expFieldValues[index].trim();
                  this.log("Updating expiration field BACK", "💾", {
                    field: select.name,
                    value: expFieldValues[index].trim(),
                  });
                }
              });
              observer.observe(select, { attributes: true });
            }
          });
        }
      }
    }
    const numField = this.ENgrid.getField(
      "transaction.ccnumber"
    ) as HTMLInputElement;
    if (numField) {
      numField.value = tokens.num || "";
    }
    const verField = this.ENgrid.getField(
      "transaction.ccvv"
    ) as HTMLInputElement;
    if (verField) {
      verField.value = tokens.ver || "";
    }
    const cardTypeField = this.ENgrid.getField(
      "transaction.vgs.cardType"
    ) as HTMLInputElement;
    if (cardTypeField) {
      cardTypeField.value = tokens.card || "";
    } else {
      this.ENgrid.createHiddenInput(
        "transaction.vgs.cardType",
        tokens.card || ""
      );
    }
    this.ENgrid.setPaymentType(paymentMethod);

    this.log("Writing hidden fields to the form", "💾", {
      source,
      tokens,
    });
  }

  // Optional: most pages have no card holder name field, so this is a no-op
  // when the field or the stored value is missing
  private restoreCardHolderName() {
    const cardHolderName = localStorage.getItem("regive-cardholder");
    const field = this.ENgrid.getField(
      "supporter.creditCardHolderName"
    ) as HTMLInputElement | null;
    if (!field || !cardHolderName || field.value) return;
    field.value = cardHolderName;
    this.log("Restored the card holder name from the first donation", "💾");
  }

  private wasSubmittedViaRegive(): boolean {
    const submittedPage = localStorage.getItem("regive-submitted");
    const currentPage = this.ENgrid.getPageID();
    this.log("Checking if the form was submitted via Regive", "ℹ️", {
      submittedPage,
      currentPage,
    });
    if (submittedPage && submittedPage === currentPage.toString()) {
      this.log("Form was submitted via Regive", "🟢");
      localStorage.removeItem("regive-submitted");
      return true;
    }
    this.log("Form was not submitted via Regive", "🔴");
    return false;
  }
  private detectPaymentMethod(): string {
    const paymentType =
      localStorage.getItem("regive-dw-paymenttype") ||
      localStorage.getItem("regive-paymenttype") ||
      (this.hasVgsTokens() ? "card" : "unknown");
    this.log("Detected payment method", "💳", { paymentType });
    return paymentType;
  }
  private hasRequiredFields(): boolean {
    const requiredFields = document.querySelectorAll(
      ".en__mandatory:not(.en__hidden) input"
    ) as NodeListOf<HTMLInputElement>;
    let allFilled = true;
    const ignoredFields = (this.options?.ignoreRequiredFields ?? "")
      .split(",")
      .map((field) => field.trim())
      .filter((field) => field !== "");
    requiredFields.forEach((field) => {
      if (
        field.id.includes("transaction") ||
        field.name.includes("transaction") ||
        field.name.includes("bank") ||
        field.classList.contains("en__field__input--other") ||
        ignoredFields.includes(field.name)
      )
        return;
      if (!field.value) {
        this.log("Required field is empty", "🔴", { field: field.name });
        allFilled = false;
      }
    });
    if (this.options?.test) {
      this.log("Test mode enabled. Skipping required fields enforcement", "⚠️");
      ENGrid.setFieldValue("supporter.emailAddress", "testing@noaddress.ea");
      return true;
    }
    return allFilled;
  }
  private hasVgsTokens(): boolean {
    if (this.options?.test) {
      this.log("Test mode enabled. Skipping VGS token check", "⚠️");
      return true;
    }
    const hasTokens = !!(
      localStorage.getItem("regive-num") &&
      localStorage.getItem("regive-ver") &&
      localStorage.getItem("regive-exp") &&
      localStorage.getItem("regive-card")
    );
    this.log("Checking if VGS tokens exist in localStorage", "ℹ️", {
      hasTokens,
    });
    return hasTokens;
  }

  private getVgsTokens(): {
    num: string | null;
    ver: string | null;
    exp: string | null;
    card: string | null;
  } {
    const num = localStorage.getItem("regive-num");
    const ver = localStorage.getItem("regive-ver");
    const exp = localStorage.getItem("regive-exp");
    const card = localStorage.getItem("regive-card");
    this.log("Retrieving VGS tokens from localStorage", "💾", {
      num,
      ver,
      exp,
      card,
    });
    return { num, ver, exp, card };
  }

  private clearStorage() {
    this.log("Clearing tokens from localStorage", "💾");
    localStorage.removeItem("regive-num");
    localStorage.removeItem("regive-ver");
    localStorage.removeItem("regive-exp");
    localStorage.removeItem("regive-card");
    localStorage.removeItem("regive-submitted");
    localStorage.removeItem("regive-height");
    localStorage.removeItem("regive-paymenttype");
    localStorage.removeItem("regive-dw-paymenttype");
    localStorage.removeItem("regive-donation-amt");
    localStorage.removeItem("regive-appealcode");
    localStorage.removeItem("regive-frequency");
    localStorage.removeItem("regive-cardholder");
  }

  private appendToUrl(url: string, params: string): string {
    const separator = url.includes("?") ? "&" : "?";
    return `${url}${separator}${params}`;
  }

  private isOptionEnabled(value: string | null): boolean {
    if (!value) return false;
    return ["true", "1", "yes", "on"].includes(value.toLowerCase());
  }

  private replaceRegiveTagWithIframe() {
    const regiveTags = document.querySelectorAll("regive");
    regiveTags.forEach((regiveTag) => {
      // Skip regive when the original gift's frequency is in the tag's
      // hide-for-frequency list (e.g. don't offer a second annual gift)
      const hideForFrequency = regiveTag.getAttribute("hide-for-frequency");
      if (hideForFrequency) {
        const hiddenFrequencies = hideForFrequency
          .split(",")
          .map((frequency) => frequency.trim().toLowerCase())
          .filter((frequency) => frequency !== "");
        const originalFrequency = localStorage.getItem("regive-frequency");
        // Cross-check with the thank-you page's own gift data: ENgrid's
        // two-option layout hides the recurrfreq field on page 1, so a
        // recurring gift may have been captured as "onetime". pageJson only
        // says recurring or not, so monthly is the safe upgrade - it can
        // never downgrade a captured quarterly/annual gift.
        const effectiveFrequency =
          originalFrequency === "onetime" &&
          window.pageJson?.recurring === true
            ? "monthly"
            : originalFrequency;
        if (
          effectiveFrequency &&
          hiddenFrequencies.includes(effectiveFrequency)
        ) {
          this.log(
            `Not loading Regive: original gift frequency "${effectiveFrequency}" matches hide-for-frequency "${hideForFrequency}"`,
            "⚠️"
          );
          // The regive will never happen, so the captured tokens are dead
          // weight - clear them now rather than on the next page 1 visit.
          // This assumes one <regive> tag per page: with several, a skipped
          // tag would wipe tokens before a later tag's iframe reads them.
          this.clearStorage();
          return;
        }
      }
      this.log("Replacing <regive> tag with an iframe");

      // Get options from the regive tag
      const thankYouMessage =
        regiveTag.getAttribute("thank-you-message") || "Thank You!";
      const confetti = regiveTag.getAttribute("confetti") || "default";
      const bgColor = regiveTag.getAttribute("bg-color") || "#FFF";
      const txtColor = regiveTag.getAttribute("txt-color") || "#333";
      const test = this.isOptionEnabled(regiveTag.getAttribute("test"));
      const basePage = regiveTag.getAttribute("base-page") || "";
      const digitalWallets = this.isOptionEnabled(
        regiveTag.getAttribute("digital-wallets")
      );
      const lightbox = this.isOptionEnabled(
        regiveTag.getAttribute("lightbox")
      );
      const optionsStr = this.getRegiveTagOptions(regiveTag);
      const useSessionChain = regiveTag.getAttribute("chain") !== "false";

      // Create iframe element
      const iframe = document.createElement("iframe");

      // Build the iframe src URL with options
      let iframeSrc = `${window.location.href}`;
      if (basePage && /^https?:\/\//.test(basePage)) {
        this.log("Using absolute URL for iframe source", "ℹ️", { basePage });
        iframeSrc = basePage;
      } else if (basePage && /^\d+$/.test(basePage)) {
        this.log("Using relative URL for iframe source", "ℹ️", { basePage });
        const currentUrl = new URL(iframeSrc);
        currentUrl.pathname = `/page/${basePage}/donate/1`;
        iframeSrc = currentUrl.toString();
      } else {
        // Replace the current page with /1 from the end of the URL
        const fallbackPagePathRegex = new RegExp(
          `/page/(\\d+)/([a-zA-Z]+)/${this.ENgrid.getPageNumber()}`
        );
        iframeSrc = iframeSrc.replace(fallbackPagePathRegex, "/page/$1/$2/1");
      }

      // Add chain parameter unless this tag uses host-page prefill
      if (
        useSessionChain &&
        !/[?&]chain($|&)/.test(iframeSrc) &&
        !/^chain($|&)/.test(optionsStr)
      ) {
        iframeSrc = this.appendToUrl(iframeSrc, "chain");
        this.log("Added chain parameter", "ℹ️");
      } else if (useSessionChain) {
        this.log(
          "IFrame Source already has chain parameter, skipping addition",
          "ℹ️"
        );
      }

      // Append additional options if provided
      if (optionsStr) {
        this.log("Appending options to iframe source", "ℹ️", { optionsStr });
        iframeSrc = this.appendToUrl(iframeSrc, optionsStr);
      }

      this.log("Setting iframe source", "🔗", { src: iframeSrc });
      iframe.src = iframeSrc;

      // Generate iframe ID
      this.iFrameId = `regive-iframe-${Math.random()
        .toString(36)
        .substring(2, 9)}`;
      iframe.id = this.iFrameId;

      // Set appropriate iframe attributes
      iframe.style.width = "1px";
      iframe.style.height = "1px";
      iframe.style.border = "none";
      iframe.setAttribute("scrolling", "no");
      iframe.setAttribute("width", "1px");
      iframe.setAttribute("class", "regive-iframe");
      iframe.setAttribute("frameborder", "0");
      iframe.setAttribute("allowfullscreen", "true");
      iframe.setAttribute("allowpaymentrequest", "true");
      iframe.setAttribute("allow", "payment");

      // If height attribute exists on the regive tag, apply it to the iframe
      if (regiveTag.hasAttribute("height")) {
        iframe.style.height = regiveTag.getAttribute("height") + "px";
      }

      // Create the regive container
      const regiveContainer = document.createElement("div");
      regiveContainer.setAttribute("class", "regive-container");
      regiveContainer.dataset.thankYouMessage = thankYouMessage;
      regiveContainer.dataset.confetti = confetti;
      if (test) {
        regiveContainer.dataset.test = "true";
      }
      if (digitalWallets) {
        regiveContainer.dataset.digitalWallets = "true";
      }
      regiveContainer.style.setProperty("--regive-bg-color", bgColor);
      regiveContainer.style.setProperty("--regive-txt-color", txtColor);
      regiveContainer.appendChild(iframe);

      // Add Thank You message
      if (thankYouMessage) {
        const thankYouMessageElement = document.createElement("div");
        thankYouMessageElement.setAttribute("class", "regive-thank-you");
        thankYouMessageElement.innerHTML = `<h2>${thankYouMessage}</h2>`;
        regiveContainer.appendChild(thankYouMessageElement);
      }

      if (lightbox) {
        this.log("Rendering Regive in a lightbox", "🟢");
        const regiveLightbox = new RegiveLightbox({
          container: regiveContainer,
          iframe,
          width: regiveTag.getAttribute("lightbox-width"),
          label: regiveTag.getAttribute("heading"),
          hostComponent: regiveTag.closest(".en__component"),
          animate: this.isOptionEnabled(
            regiveTag.getAttribute("lightbox-animate")
          ),
          log: (message, emoji, data) => this.log(message, emoji, data),
        });
        this.lightboxes.set(regiveContainer, regiveLightbox);
        // The container goes straight into the (still hidden) dialog, so the
        // iframe loads once - moving a loaded iframe would reload it
        regiveTag.remove();
        regiveLightbox.mount();
        return;
      }

      // Replace the regive tag with our iframe
      regiveTag.replaceWith(regiveContainer);
    });
  }

  private watchTokens() {
    this.log("Setting up mutation observer for token fields", "👁️");

    // Function to save a field value to localStorage
    const saveFieldToStorage = (fieldName: string, storageKey: string) => {
      const value = this.ENgrid.getFieldValue(fieldName);
      if (
        value &&
        value !== "" &&
        value !== "," &&
        value !== localStorage.getItem(storageKey)
      ) {
        this.log(`Saving TOKEN ${fieldName} to localStorage`, "💾", value);
        localStorage.setItem(storageKey, value);
        return true;
      }
      return false;
    };

    // Derive the original gift's frequency from the recurrpay/recurrfreq
    // fields and store it. A gift is recurring only when recurrpay is "Y".
    // When recurrpay is "Y" but recurrfreq is missing or blank, the page is
    // using ENgrid's two-option layout (onetime/monthly only), where the
    // recurrfreq field is hidden and written by ENgrid itself - so the gift
    // is monthly.
    const saveFrequencyToStorage = () => {
      const recurrpay = this.ENgrid.getFieldValue("transaction.recurrpay")
        .trim()
        .toUpperCase();
      let frequency = "onetime";
      if (recurrpay === "Y") {
        const recurrfreq = this.ENgrid.getFieldValue("transaction.recurrfreq")
          .trim()
          .toUpperCase();
        frequency = ["MONTHLY", "QUARTERLY", "ANNUAL"].includes(recurrfreq)
          ? recurrfreq.toLowerCase()
          : "monthly";
      }
      if (frequency !== localStorage.getItem("regive-frequency")) {
        this.log("Saving original gift frequency to localStorage", "💾", {
          frequency,
        });
        localStorage.setItem("regive-frequency", frequency);
      }
    };

    // Create mutation observer
    this._observer = new MutationObserver(() => {
      // Check all our target fields on any DOM change
      // Don't let the form field value overwrite a detected digital wallet
      // payment type - wallets use values not present in the form field
      if (!localStorage.getItem("regive-dw-paymenttype")) {
        saveFieldToStorage("transaction.paymenttype", "regive-paymenttype");
      }
      saveFieldToStorage("transaction.ccnumber", "regive-num") &&
        localStorage.removeItem("regive-dw-paymenttype");
      saveFieldToStorage("transaction.ccvv", "regive-ver");
      saveFieldToStorage("transaction.ccexpire", "regive-exp");
      saveFieldToStorage("transaction.vgs.cardType", "regive-card");
      saveFieldToStorage("transaction.donationAmt", "regive-donation-amt");
      if (!this.ENgrid.getFieldValue("transaction.donationAmt")) {
        saveFieldToStorage(
          "transaction.donationAmt.other",
          "regive-donation-amt"
        );
      }
      saveFieldToStorage("supporter.appealCode", "regive-appealcode");
      saveFieldToStorage("supporter.creditCardHolderName", "regive-cardholder");
      saveFrequencyToStorage();
    });

    // On non-engrid pages, we need to listen for submissions rather than watching for the payment type to change
    this.waitForDigitalWalletUI(() => {
      this.addDigitalWalletSubmitListeners(null, (methodOut) => {
        this.log("Digital Wallet Submit Detected", "💳", { methodOut });
        localStorage.setItem("regive-dw-paymenttype", methodOut);
      });
    });

    // Start observing the form
    const form = this.ENgrid.enForm;
    if (form) {
      this._observer.observe(form, {
        attributes: true,
        childList: true,
        subtree: true,
        characterData: true,
      });
      // Capture the frequency right away in case the form never mutates
      saveFrequencyToStorage();
    } else {
      this.log("Donation form not found for observation", "🔴");
    }
  }

  private log(message: string, emoji: string = "🟢", data: any = null) {
    if (!this.debugMode) return;
    let color = "black";
    let bgColor = "#f0f0f0";
    switch (emoji) {
      case "🟢":
        color = "green";
        bgColor = "#d4edda";
        break;
      case "🔴":
        color = "red";
        bgColor = "#f8d7da";
        break;
      case "⚠️":
        color = "orange";
        bgColor = "#fff3cd";
        break;
      case "💾":
        color = "blue";
        bgColor = "#cce5ff";
        break;
      case "💰":
        color = "green";
        bgColor = "#d4edda";
        break;
      case "🥇":
      case "🥈":
        color = "purple";
        bgColor = "#e2e3e5";
        break;
      default:
        color = "black";
        bgColor = "#f0f0f0";
    }
    const style = `color: ${color}; background-color: ${bgColor}; font-weight: bold; font-family: monospace; font-size: 14px; padding: 4px 8px; border-radius: 4px;`;
    const type = window !== window.parent ? "Child" : "Parent";
    const formattedMessage = `%c${emoji} [Regive ${type}] ${message}`;
    if (data) {
      return console.log(formattedMessage, style, data);
    } else {
      return console.log(formattedMessage, style);
    }
  }
  // Extract options from the <regive> tag
  // and convert them to URL parameters
  // This function is called when replacing the <regive> tag with an iframe
  // It takes the <regive> tag element as an argument
  private getRegiveTagOptions(regiveTag: Element): string {
    // Get all attributes from the regive tag
    const attributes = regiveTag.attributes;
    const options: Record<string, string> = {};

    const srcParams = new URLSearchParams();

    // Convert attributes to key-value pairs
    for (let i = 0; i < attributes.length; i++) {
      const attr = attributes[i];
      if (attr.name === "params") {
        // params is something like "key1=value1&key2=value2"
        const params = new URLSearchParams(attr.value);
        params.forEach((value, key) => {
          srcParams.append(key, value);
        });
        continue;
      }
      options[`regive-` + attr.name] = attr.value;
    }

    this.log("Extracted options from <regive> tag", "ℹ️", options);

    // Convert options to URL parameters
    const urlParams = new URLSearchParams();
    Object.entries(options).forEach(([key, value]) => {
      urlParams.append(key, value);
    });

    // Append the srcParams to the urlParams
    srcParams.forEach((value, key) => {
      urlParams.append(key, value);
    });

    return urlParams.toString();
  }
  // Load the Regive options from the URL parameters
  // This function is called when the page is loaded as a regive iFrame
  private loadOptionsFromUrl() {
    const urlParams = new URLSearchParams(window.location.search);
    this.options = {} as RegiveOptions;

    // Iterate over each parameter and assign it to the options object
    for (const [key, value] of urlParams.entries()) {
      if (key.startsWith("regive-")) {
        const optionKey = key.replace("regive-", "");
        // Convert the option key to camelCase
        const camelCaseKey = optionKey.replace(/-([a-z])/g, (g) =>
          g[1].toUpperCase()
        );
        // Assign the value to the options object
        // Convert boolean string values to actual booleans
        if (
          camelCaseKey === "test" ||
          camelCaseKey === "confetti" ||
          camelCaseKey === "chain" ||
          camelCaseKey === "digitalWallets" ||
          camelCaseKey === "lightbox" ||
          camelCaseKey === "lightboxAnimate"
        ) {
          if (this.isOptionEnabled(value)) {
            (this.options as any)[camelCaseKey] = true;
          } else if (value === "false") {
            (this.options as any)[camelCaseKey] = false;
          } else {
            (this.options as any)[camelCaseKey] = value;
          }
        } else {
          (this.options as any)[camelCaseKey] = value;
        }
      }
    }

    this.processAmounts(this.options);

    this.log("Loaded options from URL", "ℹ️", this.options);
  }

  // Parse a numeric amount, rejecting unresolved merge tags (including
  // URL-encoded braces) and stripping currency formatting
  // (e.g. "$1,250.00" -> 1250). Shared by processAmounts and getTheme so gift
  // amounts are interpreted consistently everywhere.
  private parseAmount(value: string | null | undefined): number {
    if (!value || /[{}]|%7b|%7d/i.test(value)) return NaN;
    return parseFloat(value.replace(/[^0-9.]/g, ""));
  }

  private isRegiveAmountAllowed(amount: string | number): boolean {
    // Preserve the existing fixed-token and form amount parsing semantics.
    const value = typeof amount === "number" ? amount : parseFloat(amount);
    return Number.isFinite(value) && value > 0 && value <= maxRegiveAmount;
  }

  // Format an amount button value as USD for the {{ask-amount}} merge tag:
  // "$5", "$5.01", "$1,250" — cents are included only when non-zero.
  // Falls back to the raw trimmed string if the amount isn't numeric.
  private formatAskAmount(amount: string | undefined): string {
    const raw = (amount ?? "").trim();
    const value = this.parseAmount(raw);
    if (isNaN(value)) return raw;
    const hasCents = Math.round(value * 100) % 100 !== 0;
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      minimumFractionDigits: hasCents ? 2 : 0,
      maximumFractionDigits: 2,
    }).format(value);
  }

  private processAmounts(options: RegiveOptions) {
    // Get the user's gift amount, falling back to the value stored on the donation page.
    // This runs even without an amount attribute so theme rules get a normalized number.
    let giftAmount = this.parseAmount(options.giftAmount);
    let giftSource = "the gift-amount attribute";
    if (isNaN(giftAmount)) {
      giftAmount = this.parseAmount(
        localStorage.getItem("regive-donation-amt")
      );
      giftSource = "the stored donation amount";
    }
    if (!isNaN(giftAmount) && giftAmount > maxGiftAmount) {
      this.log(
        `Gift amount (${giftAmount}) exceeds the sanity ceiling (${maxGiftAmount}) and will be ignored`,
        "⚠️"
      );
      giftAmount = NaN;
    }
    // Get the minimum and maximum guardrails early - in test mode, min-amount
    // doubles as the opt-in switch for previewing the fallback state
    const parsedMin = this.parseAmount(options.minAmount);
    const hasMinAmount = !isNaN(parsedMin) && parsedMin > 0;
    const minAmount = hasMinAmount ? parsedMin : 1;
    let maxAmount: number | undefined = this.parseAmount(options.maxAmount);
    if (isNaN(maxAmount)) maxAmount = undefined;
    if (maxAmount !== undefined && minAmount > maxAmount) {
      this.log(
        `Minimum amount (${minAmount}) is greater than maximum amount (${maxAmount}). Only accepting minimum value`,
        "⚠️"
      );
      maxAmount = undefined;
    }
    let giftUnavailable = isNaN(giftAmount) || giftAmount <= 0;
    // In test mode with no gift available, preview dynamic asks with a default
    // gift - unless min-amount is set, which previews the fallback state instead
    if (giftUnavailable && options.test && !hasMinAmount) {
      giftAmount = defaultTestGiftAmount;
      giftSource = "the test-mode default preview gift";
      giftUnavailable = false;
    }
    if (!giftUnavailable) {
      this.log(
        `Gift amount resolved to ${giftAmount} from ${giftSource}`,
        "ℹ️"
      );
      options.giftAmount = giftAmount.toString();
    } else {
      this.log("Gift amount could not be determined", "⚠️");
    }
    // No amount configured (or an empty value) - clear it so the default is used downstream
    if (!options.amount?.trim()) {
      delete options.amount;
      return;
    }

    if (giftUnavailable) {
      if (hasMinAmount) {
        this.log(
          `Gift amount is unavailable. Percentage amounts will use the minimum amount (${minAmount})`,
          "⚠️"
        );
        giftAmount = minAmount;
      } else {
        this.log(
          "Gift amount is unavailable and no minimum amount is set. Percentage amounts will be skipped",
          "⚠️"
        );
      }
    }
    // Get the rounding tiers, if applicable
    const roundingTiers = options.roundingTiers || "0:1,50:5";
    const processedRoundingTiers = [];
    for (const tier of roundingTiers.split(",")) {
      const [min, increment] = tier.split(":").map(Number);
      if (!isNaN(min) && !isNaN(increment) && min >= 0 && increment > 0) {
        processedRoundingTiers.push({ min, increment });
      } else {
        this.log(`Skipping invalid rounding tier: ${tier}`, "⚠️");
      }
    }
    const applicableTier = processedRoundingTiers
      .filter((tier) => giftAmount >= tier.min)
      .sort((a, b) => b.min - a.min)[0];
    // Parse each token: a fixed amount or a percentage of the gift.
    // Fixed amounts pass through verbatim - original order, duplicates, and
    // formatting (e.g. "5.00") are preserved for backwards compatibility.
    // Only percentage-resolved amounts are deduped: against fixed amounts
    // (compared numerically) and against each other.
    const fixedValues = new Set<number>();
    for (const token of options.amount.split(",")) {
      if (token.includes("%")) continue;
      const fixedValue = parseFloat(token);
      if (this.isRegiveAmountAllowed(fixedValue)) {
        fixedValues.add(fixedValue);
      }
    }
    const resolvedPercentages = new Set<number>();
    const resolved: string[] = [];
    for (const token of options.amount.split(",")) {
      let value = parseFloat(token);
      if (token.includes("%")) {
        if (giftUnavailable && !hasMinAmount) {
          continue;
        }
        const percentage = value;
        if (isNaN(percentage) || percentage <= 0) {
          this.log(`Skipping invalid percentage: ${token}`, "⚠️");
          continue;
        }
        // Resolve, clamp, round, then clamp again so a round-up cannot exceed the maximum
        value = Math.max(minAmount, (giftAmount * percentage) / 100);
        // Round to cents first so floating-point dust can't push the value
        // a hair past an exact rounding-tier step and jump a full increment
        value = Math.round(value * 100) / 100;
        const increment = applicableTier ? applicableTier.increment : 1;
        const roundedUp = Math.ceil(value / increment) * increment;
        if (maxAmount !== undefined && roundedUp > maxAmount) {
          // Round down toward the cap to stay on-step instead of clamping to an off-step number
          value =
            Math.floor(Math.min(value, maxAmount) / increment) * increment;
        } else {
          value = roundedUp;
        }
        value = Math.max(
          minAmount,
          maxAmount !== undefined ? Math.min(value, maxAmount) : value
        );
        // Guard against floating-point dust from the increment math
        value = Math.round(value * 100) / 100;
        if (!this.isRegiveAmountAllowed(value)) {
          this.log(
            `Skipping invalid or over-limit amount: ${token} resolves to ${value} (maximum ${maxRegiveAmount})`,
            "⚠️"
          );
          continue;
        }
        if (fixedValues.has(value) || resolvedPercentages.has(value)) {
          this.log(
            `Skipping duplicate amount: ${token} resolves to ${value}, which is already in the list`,
            "⚠️"
          );
          continue;
        }
        resolvedPercentages.add(value);
        resolved.push(value.toString());
      } else if (this.isRegiveAmountAllowed(value)) {
        resolved.push(token.trim());
      } else {
        this.log(
          `Skipping invalid or over-limit amount: ${token} (maximum ${maxRegiveAmount})`,
          "⚠️"
        );
      }
    }
    options.amount = resolved.join(",");
    if (!options.amount) {
      // Every token was skipped - clear the amount so the default is used downstream
      // instead of rendering a broken button with an empty amount
      this.log(
        "No valid amounts after processing. Falling back to the default amount",
        "⚠️"
      );
      delete options.amount;
    }
  }

  // Send an action to the parent window
  private sendMessageToParent(action: string, value: any = null) {
    if (this.isEmbedded) {
      this.log("Sending message to parent window", "📤", { action, value });
      window.parent.postMessage(
        {
          sender: "regive",
          action: action,
          value: value,
        },
        "*"
      );
    } else {
      this.log("Not in an embedded iFrame. This is a Dev Mistake.", "🔴");
    }
  }
  // Listen for messages from the parent window
  private listenForMessagesFromChild() {
    this.log("Listening for messages from child iframes", "👂");
    window.addEventListener("message", (event) => {
      // Check if the message is from regive
      if (!event.data || !event.data.sender || event.data.sender !== "regive") {
        return;
      }
      // Find the iframe that sent the message by comparing contentWindow with event.source
      const iframeSource = event.source as Window;
      let iframe: HTMLIFrameElement | null = null;

      // Look through all regive iframes to find the one that sent this message
      const iframes = document.querySelectorAll(
        "iframe.regive-iframe"
      ) as NodeListOf<HTMLIFrameElement>;
      iframes.forEach((frame: HTMLIFrameElement) => {
        if (iframe) return; // Skip if iframe already found
        try {
          if (frame.contentWindow === iframeSource) {
            iframe = frame as HTMLIFrameElement;
          }
        } catch (error) {
          if (error instanceof DOMException && error.name === "SecurityError") {
            this.log("SecurityError accessing contentWindow of iframe", "⚠️", {
              frame,
            });
          } else {
            throw error;
          }
        }
      });

      if (!iframe) {
        this.log("Could not identify which iframe sent the message", "⚠️");
        return;
      }

      const iframeContainer = (iframe as HTMLIFrameElement)
        .parentElement as HTMLDivElement;

      if (!iframeContainer) {
        this.log("Could not find the iframe container", "⚠️");
        return;
      }

      const data = event.data;
      this.log("Received message from child iframe", "📩", data);
      // Only messages already matched to this container's own iframe (above)
      // can drive its lightbox
      const lightbox = this.lightboxes.get(iframeContainer);
      switch (data.action) {
        case "ready":
          // The host page's own integration responds with supporter prefill.
          break;
        case "enabled":
          this.ENgrid.setBodyData("enabled", "true");
          lightbox?.markEnabled();
          break;
        case "loaded":
          iframeContainer.classList.add("regive-loaded");
          iframeContainer.classList.remove("regive-loading");
          lightbox?.markLoaded();
          break;
        case "loading":
          iframeContainer.classList.add("regive-loading");
          iframeContainer.classList.remove("regive-loaded");
          lightbox?.markLoading();
          break;
        case "celebrate":
          this.celebrate(
            iframeContainer.dataset.confetti || "",
            this.getElementYPosition(iframeContainer)
          );
          break;
        case "success":
          const iframeContainerParent =
            iframeContainer.closest(".en__component") ??
            lightbox?.hostComponent;
          if (iframeContainerParent) {
            iframeContainerParent.classList.add("regive-success");
          }
          iframeContainer.classList.add("regive-success");
          if (iframeContainer.dataset.test !== "true") {
            this.clearStorage();
          }
          lightbox?.markSuccess();
          break;
        case "reset":
          const iframeContainerParentReset =
            iframeContainer.closest(".en__component") ??
            lightbox?.hostComponent;
          if (iframeContainerParentReset) {
            iframeContainerParentReset.classList.remove("regive-success");
          }
          iframeContainer.classList.remove("regive-success");
          break;
        case "height":
          if (data.value && data.value > 0) {
            iframeContainer.style.height = data.value + "px";
            (iframe as HTMLIFrameElement).style.height = data.value + "px";
            (iframe as HTMLIFrameElement).style.width = "100%";
            this.log("Iframe height set to", "📏", data.value);
          } else if (lightbox?.holdsContent()) {
            // The lightbox is showing the processing state or the thank-you
            // message, which must stay visible
            this.log("Keeping the lightbox content visible", "📏");
          } else {
            this.log("Hiding iframe container", "🙈");
            iframeContainer.style.display = "none";
            // Nothing left to show - never leave an empty dialog open
            lightbox?.close();
          }
          break;
        case "exit":
          this.isExited = true;
          if (iframeContainer.classList.contains("regive-success")) {
            this.log("Donation was successful, not exiting", "🟢");
            return;
          }
          this.log("Child iframe requested exit", "🚪");
          this.ENgrid.setBodyData("enabled", "false");
          if (lightbox) {
            lightbox.remove();
            this.lightboxes.delete(iframeContainer);
          }
          iframeContainer.remove();
          break;
        case "lightbox-animations":
          // The rendered template's motions. Only this container's own
          // lightbox may take them, and it validates them before use.
          if (lightbox) {
            lightbox.acceptAnimations(data.value);
          } else {
            this.log("Ignoring lightbox animations - no lightbox here", "⚠️");
          }
          break;
        default:
          this.log("Unknown action received from child iframe", "🔴", data);
          break;
      }
    });
  }
  // Send the height of the iframe to the parent window
  private sendHeightToParent() {
    if (this.isEmbedded) {
      const height = document
        .querySelector(".regive-embed")
        ?.getBoundingClientRect()
        .height.toFixed(0);
      if (!height) {
        this.log("Sending height of 0 to parent", "🙈");
        this.sendMessageToParent("height", 0);
        return;
      }
      this.sendMessageToParent("height", height);
    } else {
      this.log("Not in an embedded iFrame. This is a Dev Mistake.", "🔴");
    }
  }
  // Set the donation amount on the form. The amount field can be any input
  // type (radio buttons with an "other" free-text option, a select, or a
  // plain input), so the applied value is verified by re-reading the field.
  // Returns false when the amount cannot be applied, in which case the
  // caller must exit rather than submit a different amount than the donor
  // chose.
  private setAmount(amount: string): boolean {
    if (!this.isRegiveAmountAllowed(amount)) {
      this.log(
        `Not setting invalid or over-limit amount (maximum ${maxRegiveAmount})`,
        "⚠️"
      );
      return false;
    }
    const otherField = document.querySelector(
      'input[name="transaction.donationAmt.other"]'
    ) as HTMLInputElement | null;
    // Run only if it is a Donation Page with a Donation Amount field
    if (
      !document.getElementsByName("transaction.donationAmt").length &&
      !otherField
    ) {
      this.log("No donation amount field found on the page", "🔴");
      return false;
    }
    const feeCover = this.ENgrid.getField(
      "transaction.feeCover"
    ) as HTMLInputElement;
    if (feeCover && feeCover.checked) {
      // I'll need a shower after this
      const feeCoverAmount =
        window.EngagingNetworks?.feeCover?.feeCover?.additionalAmount || 0;
      const feeCoverPercent =
        window.EngagingNetworks?.feeCover?.feeCover?.percent || 0;
      const feeCoverType =
        window.EngagingNetworks?.feeCover?.feeCover?.type || "PERCENT";
      if (feeCoverType === "PERCENT") {
        amount = (parseFloat(amount) / (1 + feeCoverPercent / 100)).toFixed(2);
      } else if (feeCoverType === "AMOUNT") {
        amount = (parseFloat(amount) - feeCoverAmount).toFixed(2);
      }
    }
    const target = parseFloat(amount);
    if (isNaN(target) || target <= 0) {
      this.log(`Cannot apply invalid donation amount "${amount}"`, "🔴");
      return false;
    }
    // The "other" free-text amount takes precedence over the main field, so
    // start from a clean slate, then apply the amount to the main field
    // (setFieldValue handles radio, select, text and hidden fields)
    if (otherField) {
      otherField.value = "";
    }
    this.ENgrid.setFieldValue("transaction.donationAmt", target.toString());
    if (
      parseFloat(this.ENgrid.getFieldValue("transaction.donationAmt")) !==
      target
    ) {
      // No preset option matched - fall back to the "other" free-text
      // amount. EN only gives the "other" amount precedence when its
      // "Other" radio option is checked; writing the "other" field while a
      // stale select selection or radio choice remains would charge the
      // wrong amount, so that radio is required.
      if (!otherField) {
        this.log(
          `Could not set the donation amount to ${target} - the field reads "${this.ENgrid.getFieldValue(
            "transaction.donationAmt"
          )}"`,
          "🔴"
        );
        return false;
      }
      const enFieldOtherAmountRadio = document.querySelector(
        `.en__field--donationAmt.en__field--withOther .en__field__item:nth-last-child(2) input[name="transaction.donationAmt"]`
      ) as HTMLInputElement;
      if (!enFieldOtherAmountRadio) {
        this.log(
          `Could not set the donation amount to ${target} - no preset option matches and the page has no "Other" radio option`,
          "🔴"
        );
        return false;
      }
      // The selector can match a hidden or text input on theme variants that
      // reorder the markup - checking such an input is a silent no-op that
      // leaves the stale preset selected alongside the "other" amount
      if (enFieldOtherAmountRadio.type !== "radio") {
        this.log(
          `Could not set the donation amount to ${target} - the "Other" option is not a radio button`,
          "🔴"
        );
        return false;
      }
      enFieldOtherAmountRadio.checked = true;
      // Verify the check actually took. :checked only applies to checkable
      // inputs, and the Other radio's value is empty, so a FormData read
      // cannot distinguish "Other checked" from "nothing checked"
      if (
        document.querySelector(
          'input[name="transaction.donationAmt"]:checked'
        ) !== enFieldOtherAmountRadio
      ) {
        this.log(
          `Could not set the donation amount to ${target} - the "Other" radio could not be checked`,
          "🔴"
        );
        return false;
      }
      otherField.value = target.toFixed(2);
      if (
        parseFloat(
          this.ENgrid.getFieldValue("transaction.donationAmt.other")
        ) !== target
      ) {
        this.log(
          `Could not set the donation amount to ${target} - the "other" field reads "${this.ENgrid.getFieldValue(
            "transaction.donationAmt.other"
          )}"`,
          "🔴"
        );
        return false;
      }
    }
    return true;
  }
  private submitForm(amount: string) {
    if (!this.isRegiveAmountAllowed(amount)) {
      this.log(
        `Not submitting invalid or over-limit amount (maximum ${maxRegiveAmount})`,
        "⚠️"
      );
      return;
    }
    this.log("Submitting form with amount", "💰", { amount });
    this.sendMessageToParent("loading");
    if (this.hasCaptcha() && !this.isCaptchaUnlocked) {
      this.log("Not submitting form because CAPTCHA is not unlocked", "🔴");
      this.sendMessageToParent("loaded");
      return;
    }
    if (!this.hasRequiredFields()) {
      this.log(
        "Not submitting form because required fields are not filled",
        "🔴"
      );
      this.exit();
      return;
    }
    if (this.options?.test) {
      this.log("Test mode enabled. Not submitting the form.", "⚠️");
      window.setTimeout(() => {
        this.sendMessageToParent("loaded");
        this.sendMessageToParent("celebrate");
        this.sendMessageToParent("success");
      }, 3000);
      window.setTimeout(() => {
        // Reset the UX
        this.sendMessageToParent("reset");
      }, 8000);
      return;
    }
    const form = this.ENgrid.enForm;
    if (form) {
      // EN has a bug where the embedded form will FORCE the use of the feeCover if the parent donation form was set to cover fees
      // No matter what the user selects on the regive form
      // So we need to set the amount to a lower amount to consider the fees in case the user selected to cover fees
      if (!this.setAmount(amount)) {
        this.log(
          "Not submitting form because the amount could not be applied",
          "🔴"
        );
        this.exit();
        return;
      }
      // The frequency was applied and verified at load, but page scripts can
      // flip recurring fields afterwards - re-verify before submitting
      if (!this.setFrequency()) {
        this.log(
          "Not submitting form because the configured frequency is no longer applied",
          "🔴"
        );
        this.exit();
        return;
      }
      localStorage.setItem(
        "regive-submitted",
        this.ENgrid.getPageID().toString()
      );
      const regiveHeight = document
        .querySelector(".regive-embed")
        ?.getBoundingClientRect().height;
      if (regiveHeight) {
        localStorage.setItem("regive-height", regiveHeight.toString());
      }
      form.submit();
    } else {
      this.log("Form not found. Cannot submit.", "🔴");
    }
  }
  /**
   * Waits for the digital wallets UI to be present in the page.
   * Locates the #en__digitalWallet element (waiting up to 5 seconds for it
   * to appear if it is not in the DOM yet), then waits up to 5 seconds for the
   * wallet UI (an iframe or the DAF chariot button) to render inside it.
   * @param onReady {(wrapper: HTMLElement) => void} Called with the wallets wrapper once the wallet UI is present.
   * @param onTimeout {() => void} Optional callback fired if either wait exceeds 5 seconds.
   * @returns {void}
   */
  private waitForDigitalWalletUI(
    onReady: (wrapper: HTMLElement) => void,
    onTimeout?: () => void
  ): void {
    const hasWalletUI = (wrapper: HTMLElement) =>
      !!wrapper.querySelector("iframe") ||
      !!wrapper.querySelector("#chariot-button");

    const waitForUI = (wrapper: HTMLElement) => {
      if (hasWalletUI(wrapper)) {
        this.log("Digital wallets form block found in the page", "🟢");
        onReady(wrapper);
        return;
      }
      this.log(
        "Digital wallets form block not ready, setting up mutation observer to watch for it",
        "⚠️"
      );
      const timer = setTimeout(() => {
        observer.disconnect();
        this.log(
          "Digital wallets form block not found in the page after 10 seconds",
          "🔴"
        );
        onTimeout?.();
      }, 10000);
      const observer = new MutationObserver(() => {
        if (hasWalletUI(wrapper)) {
          this.log("Digital wallets form block found in the page", "🟢");
          clearTimeout(timer);
          observer.disconnect();
          onReady(wrapper);
        }
      });
      observer.observe(wrapper, {
        childList: true,
        subtree: true,
      });
    };

    const digitalWalletsWrapper = document.querySelector(
      "#en__digitalWallet"
    ) as HTMLElement | null;

    if (digitalWalletsWrapper) {
      waitForUI(digitalWalletsWrapper);
      return;
    }

    this.log(
      "Digital wallets form block not found in the page, setting up mutation observer to watch for it",
      "⚠️"
    );
    const wrapperTimer = setTimeout(() => {
      wrapperObserver.disconnect();
      this.log(
        "Digital wallets form block not found in the page after 5 seconds",
        "🔴"
      );
      onTimeout?.();
    }, 5000);
    const wrapperObserver = new MutationObserver(() => {
      const wrapper = document.querySelector(
        "#en__digitalWallet"
      ) as HTMLElement | null;
      if (wrapper) {
        clearTimeout(wrapperTimer);
        wrapperObserver.disconnect();
        waitForUI(wrapper);
      }
    });
    wrapperObserver.observe(document.body, {
      childList: true,
      subtree: true,
    });
  }

  /**
   * Adds event listeners to the digital wallet buttons on the page.
   * @param paymentMethod {string | null} The payment method to listen for. If null, will listen for all supported digital wallet methods.
   * @param callback {(method: string) => void} A callback function that will be called when a digital wallet button is clicked. The method parameter will be the payment method that was clicked.
   * @returns {void}
   */
  private addDigitalWalletSubmitListeners(
    paymentMethod: string | null,
    callback: (method: string) => void = () => {}
  ) {
    if (paymentMethod === null) {
      ["stripedigitalwallet", "paypaltouch", "daf"].forEach((method) => {
        this.addDigitalWalletSubmitListeners(method, callback);
      });
      return;
    }

    switch (paymentMethod) {
      case "stripedigitalwallet": {
        const paymentRequest =
          window.EngagingNetworks?.require?._defined?.enStripeButtons
            ?.stripeButtons?.paymentRequest;
        if (!paymentRequest) {
          this.log("Stripe Digital Wallet is not available", "⚠️");
          break;
        }
        paymentRequest.on("paymentmethod", () => {
          this.log("Clicked Stripe Digital Wallet Button", "💳");
          localStorage.setItem(
            "regive-submitted",
            this.ENgrid.getPageID().toString()
          );
          callback("stripedigitalwallet");
        });
        break;
      }
      case "paypaltouch":
      case "paypal-onetouch":
      case "paypal-one-touch":
      case "paypalonetouch": {
        const paypalTouch =
          window.EngagingNetworks?.require?._defined?.enPaypalTouch
            ?.paypalTouch;
        if (!paypalTouch?.library?.Buttons) {
          this.log("PayPal Touch is not available", "⚠️");
          break;
        }
        const buttons = paypalTouch.library.Buttons.bind(paypalTouch.library);
        paypalTouch.library.Buttons = (options: any) =>
          buttons({
            ...options,
            onClick: (data: any, actions: any) => {
              this.log("Clicked PayPal Touch Button", "💳");
              const amount = this.ENgrid.getFieldValue(
                "transaction.donationAmt"
              );
              const otherAmount = this.ENgrid.getFieldValue(
                "transaction.donationAmt.other"
              );
              this.log("Current amount values before submission", "ℹ️", {
                amt: amount,
                other: otherAmount,
              });
              localStorage.setItem(
                "regive-submitted",
                this.ENgrid.getPageID().toString()
              );
              options.onClick && options.onClick(data, actions);
              callback("paypaltouch");
            },
          });
        paypalTouch.unloadButton?.();
        paypalTouch.loadButton?.();
        break;
      }
      case "daf":
      case "dafpay": {
        const chariotButton = document.getElementById("chariot-button");
        if (!chariotButton) {
          this.log("DAF payment button is not available", "⚠️");
          break;
        }
        chariotButton.addEventListener("click", () => {
          this.log("Clicked DAF Button", "💳");
          localStorage.setItem(
            "regive-submitted",
            this.ENgrid.getPageID().toString()
          );
          callback("dafpay");
        });
        break;
      }
      default:
        this.log(
          `Digital wallet payment method "${paymentMethod}" is not supported`,
          "⚠️"
        );
    }
  }
  // Write a field value and verify the write by re-reading the field.
  // Returns false when the value did not stick (e.g. a select or radio group
  // with no matching option) or, unless createIfMissing is true, when the
  // field does not exist on the page at all.
  private applyFieldValue(
    name: string,
    value: string,
    createIfMissing: boolean = false
  ): boolean {
    if (this.ENgrid.getField(name)) {
      this.ENgrid.setFieldValue(name, value);
    } else if (createIfMissing) {
      this.ENgrid.createHiddenInput(name, value);
    } else {
      return false;
    }
    // getFieldValue comma-joins same-named fields (e.g. a hidden mirror plus
    // a radio group). The write counts as applied only when every submitted
    // value for the name matches - one stale entry means it did not stick.
    return this.ENgrid.getFieldValue(name)
      .split(",")
      .every((fieldValue) => fieldValue === value);
  }

  // Set the configured donation frequency on the form. The recurrpay and
  // recurrfreq fields can be any input type (radio, select, checkbox,
  // hidden, text), so every write is verified by re-reading the field
  // instead of assuming the write worked. Returns false when the configured
  // frequency cannot be applied on this page, in which case the caller must
  // exit rather than submit with a different frequency than configured.
  private setFrequency(): boolean {
    const frequency = (this.options?.frequency || "onetime")
      .trim()
      .toUpperCase();
    const recurringFrequencies = ["MONTHLY", "QUARTERLY", "ANNUAL"];
    if (!recurringFrequencies.includes(frequency) && frequency !== "ONETIME") {
      this.log(
        `Unknown frequency "${this.options?.frequency}" - refusing to submit with a different frequency than configured`,
        "🔴"
      );
      return false;
    }
    const recurrpayField = this.ENgrid.getField("transaction.recurrpay");
    if (frequency === "ONETIME") {
      // recurrpay governs one-time giving: any final value other than "Y"
      // is acceptable
      if (recurrpayField) {
        if (
          recurrpayField instanceof HTMLInputElement &&
          recurrpayField.type === "checkbox"
        ) {
          // setFieldValue can only check boxes, never uncheck them
          recurrpayField.checked = false;
        } else {
          // "N" covers radios and N-valued selects, "" covers hidden/text
          this.ENgrid.setFieldValue("transaction.recurrpay", "N");
          if (this.ENgrid.getFieldValue("transaction.recurrpay") !== "N") {
            this.ENgrid.setFieldValue("transaction.recurrpay", "");
          }
        }
        if (this.ENgrid.getFieldValue("transaction.recurrpay") === "Y") {
          this.log(
            'Could not set recurrpay to a non-"Y" value - cannot make a one-time donation on this page',
            "🔴"
          );
          return false;
        }
      }
      this.ENgrid.setFieldValue("transaction.recurrfreq", "ONETIME");
      this.log("Set one-time frequency", "💾");
      return true;
    }
    // Recurring donation: set recurrpay=Y and recurrfreq to the chosen frequency.
    // transaction.recurrday is left untouched - EN defaults it to the current day.
    if (!recurrpayField) {
      this.log(
        "No recurrpay field found - cannot make a recurring donation on this page",
        "🔴"
      );
      return false;
    }
    if (!this.applyFieldValue("transaction.recurrpay", "Y")) {
      this.log(
        'Could not set recurrpay to "Y" - cannot make a recurring donation on this page',
        "🔴"
      );
      return false;
    }
    // A missing recurrfreq field is created as a hidden input: the page
    // accepting recurrpay=Y confirms it supports recurring gifts, so the
    // hidden field just specifies the interval. If the page only supports
    // one fixed frequency, this cannot be detected without a field.
    if (!this.applyFieldValue("transaction.recurrfreq", frequency, true)) {
      this.log(
        `Could not set recurrfreq to "${frequency}" - cannot make a ${frequency.toLowerCase()} donation on this page`,
        "🔴"
      );
      return false;
    }
    this.log("Set recurring frequency", "💾", {
      recurrpay: "Y",
      recurrfreq: frequency,
    });
    return true;
  }

  // Exit the Regive Process
  public exit() {
    this.isExited = true;
    this.log("Exiting Regive process", "🚪");
    this.clearStorage();
    if (this.isEmbedded) {
      this.sendMessageToParent("exit");
    }
  }
}
