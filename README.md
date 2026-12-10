# Engaging Networks Regive

Standalone Engaging Networks component that enables a customizable One-Click Instant Donation experience on your "Thank You" pages.
Designed to integrate seamlessly with the Engaging Networks donation form, this component can be added to any donation or premium page. It allows donors to repeat their gift with a single click—no need to refill the entire form.

No third-party libraries are required, and the component is fully customizable to match your branding and design preferences.

## Table of Contents

- [Engaging Networks Regive](#engaging-networks-regive)
  - [Table of Contents](#table-of-contents)
  - [Installation](#installation)
  - [Basic Usage](#basic-usage)
  - [Configuration Options](#configuration-options)
    - [Amount Options](#amount-options)
    - [Text Customization](#text-customization)
    - [Visual Styling](#visual-styling)
    - [Theme Options](#theme-options)
    - [Advanced Options](#advanced-options)
  - [Custom Theming](#custom-theming)
    - [Available Merge Tags](#available-merge-tags)
  - [Test Mode](#test-mode)
  - [Debug Mode](#debug-mode)
  - [Confetti Customization](#confetti-customization)
  - [Utility CSS Classes](#utility-css-classes)
    - [.showif-regive-enabled](#showif-regive-enabled)
    - [.showif-regive-success](#showif-regive-success)
  - [Regive Examples](#regive-examples)
  - [Local Test Pages](#local-test-pages)
    - [Running the pages](#running-the-pages)
    - [The two paths through the component](#the-two-paths-through-the-component)
    - [Panel controls](#panel-controls)
    - [Testing theme rules](#testing-theme-rules)
    - [What the pages fake](#what-the-pages-fake)
  - [Development](#development)

## Installation

1. Install dependencies and build the Regive component:

   ```bash
   npm install
   npm run build:prod
   ```

2. Upload the generated `dist/regive.min.js` file to your Engaging Networks account.

3. Add the script to your page templates in Engaging Networks:
   ```html
   <script src="/path/to/regive.min.js"></script>
   ```

**Note:** It is important that the Regive script gets loaded on **both** the first page of your donation form and the Thank You page. This is because the Regive component needs to be initialized on the first page to understand the details of the donation being made and then embed an iframe on the Thank You page to display the regive component. If you are testing Regive and don't want to add it to your page template just yet, you can add it via Code Blocks on the first page and the Thank You page of your donation form.

## Basic Usage

Add the `<regive>` tag to your "Thank You" page in Engaging Networks. The component will only work on Donation/Premium Gift pages. Here's a basic example:

```html
<regive
  amount="5,8,10"
  heading="Make another impact today!"
  thank-you-message="Thank you for your additional gift!"
></regive>
```

## Configuration Options

The Regive component can be customized using various attributes on the `<regive>` tag.

### Amount Options

| Option         | Description                                                                   | Example                                | Default            |
| -------------- | ----------------------------------------------------------------------------- | -------------------------------------- | ------------------ |
| `amount`       | Comma-separated list of donation amounts or percentages to display as buttons | `amount="5,8,10"`                      | `"5"`              |
| `button-label` | Label for the donation buttons (can include the `{{amount}}` merge tag)       | `button-label="Donate {{amount}} Now"` | `"Add {{amount}}"` |

**Note:** When a chosen amount matches no preset option on the embedded donation page, it is submitted through the page's "Other" free-text amount option — the component checks the page's "Other" radio and writes the amount to the free-text field, the only layout where EN honors the "other" amount. If the page has no "Other" option (e.g. a select-based amount field without that value), regive does not submit — the component exits instead of charging a different amount than the donor chose.

#### About Percentages

Percentages allow you to specify donation amounts as a percentage of the user's previous gift. For example, `amount="50%"` will set the donation amount to 50% of the user's last gift (A user gifts $50, the Regive box would then ask for $25). You can mix percentage amounts with fixed amounts ie. `amount="50%,10,35"`. Fixed tokens preserve their authored order, duplicates, and formatting. Percentage tokens resolve in place and are omitted if their calculated value duplicates a fixed amount or an earlier calculated result, so fewer buttons may render.

When no usable initial gift is available, an explicit `min-amount` provides the fallback for percentage tokens; otherwise percentage tokens are skipped, except for the test-mode preview behavior described below. If no valid amount remains, the established `$5` default applies. Initial gifts over `100000` are treated as unavailable. An additional Regive ask of exactly `100000` is allowed; fixed or calculated asks over `100000` are skipped, so they are not rendered or submitted.

### Text Customization

| Option              | Description                                                  | Example                                                      | Default        |
| ------------------- | ------------------------------------------------------------ | ------------------------------------------------------------ | -------------- |
| `heading`           | Message displayed above the donation buttons                 | `heading="Double your impact today!"`                        | `null`         |
| `thank-you-message` | Message shown after successful donation                      | `thank-you-message="Thank you for your additional support!"` | `"Thank You!"` |
| `source`            | Source code for the donation (saved in supporter.appealCode). Set to `original` to reuse the appeal code from the original gift | `source="REGIVE-CHRISTMAS"` or `source="original"` | `"REGIVE"`     |

### Visual Styling

| Option             | Description                              | Example                      | Default     |
| ------------------ | ---------------------------------------- | ---------------------------- | ----------- |
| `bg-color`         | Background color of the regive component | `bg-color="#f5f5f5"`         | `"#FFF"`    |
| `txt-color`        | Text color of the regive component       | `txt-color="#0d1117"`        | `"#333"`    |
| `button-bg-color`  | Background color of the buttons          | `button-bg-color="#0077cc"`  | `"#007BFF"` |
| `button-txt-color` | Text color of the buttons                | `button-txt-color="#FEFEFE"` | `"#FFF"`    |

### Theme Options

| Option  | Description                           | Example                | Default     |
| ------- | ------------------------------------- | ---------------------- | ----------- |
| `theme` | Layout theme for the regive component | `theme="button-right"` | `"stacked"` |
| `theme-rules` | Define which theme is used based on gift amount | `theme-rules="500:large-donor,1000:major-donor"` | `null` |

Available themes:

- `stacked`: Buttons stacked vertically
- `button-right`: Heading on left, buttons on right
- `button-left`: Buttons on left, heading on right
- `button-top`: Heading on top, buttons below

#### About theme rules

Theme rules are values paired between colons (`:`) and separated by commas.

For example, the rule `500:large-donor,1000:major-donor` means that if the gift amount is 500 or more, the `large-donor` theme will be applied, and if the gift amount is 1000 or more, the `major-donor` theme will be applied. Any gift amount below the first threshold will use the theme specified by the `theme` attribute or the default built-in theme, if no `theme` attribute is provided.

By default, there are no theme rules applied, and the component will use the theme specified by the `theme` attribute or the default built-in theme if no `theme` attribute is provided. If a rule names a theme that doesn't exist (neither a built-in theme nor a `<template>` on the page), the component falls back to the theme attribute, and finally to the default `stacked` theme, logging a warning in debug mode.

### Advanced Options

| Option                   | Description                                                        | Example                                                               | Default                        |
| ------------------------ | ------------------------------------------------------------------ | --------------------------------------------------------------------- | ------------------------------ |
| `confetti`               | Enable/disable confetti or set custom colors                       | `confetti="#FF0000,#00FF00,#0000FF"`                                  | `"default"`                    |
| `test`                   | Enable test mode without actual form submission                    | `test="true"`                                                         | `false`                        |
| `digital-wallets`        | Enable digital wallet payment methods                              | `digital-wallets="true"`                                              | `false`                        |
| `chain`                  | Set to `false` to receive supporter details from the host page instead of EN's chained session (see [Unchained Supporter Prefill](#unchained-supporter-prefill)) | `chain="false"` | `true` |
| `lightbox`               | Show regive in a modal dialog that opens once the banner is ready (see [Lightbox Option](#lightbox-option)) | `lightbox="true"`                                                     | `false`                        |
| `lightbox-width`         | Width of the lightbox dialog: any CSS width. Always capped at 90% of the screen; an invalid value falls back to the default | `lightbox-width="600px"`                                              | `450px`                        |
| `lightbox-animate`       | Animate the lightbox in and out with the theme's CSS keyframes (see [Lightbox Animations](#lightbox-animations)). Only has an effect together with `lightbox="true"` | `lightbox-animate="true"`                                             | `false`                        |
| `params`                 | Additional URL parameters to pass to the iFrame                    | `params="utm_source=thank_you&utm_medium=regive&utm_campaign=spring"` | `null`                         |
| `base-page`              | EN page ID to process the donation through                         | `base-page="12345"`                                                   | Same as original donation page |
| `ignore-required-fields` | Comma-separated list of mandatory field names to ignore when empty | `ignore-required-fields="supporter.firstName,supporter.phoneNumber"`  | `null`                         |
| `gift-amount`            | Insert for the amount the supporter initially gave                 | `gift-amount="{receipt_data~amount~[en1]}"`                           | `null`                         |
| `min-amount`             | Minimum amount for a percentage gift to be                         | `min-amount="1"`                                                      | `1`                            |
| `max-amount`             | Maximum amount for a percentage gift amount to be                  | `max-amount="100"`                                                    | `null`                         |
| `rounding-tiers`         | Comma-separated list of rounding tiers for percentage gifts        | `rounding-tiers="0:1,50:5"`                                           | `0:1,50:5`                     |
| `frequency` | Donation frequency: `onetime`, `monthly`, `quarterly`, or `annual`. The recurring day defaults to the current day. Recurring donations via digital wallets depend on gateway support. If the configured frequency cannot be applied on the page (e.g. no recurring option, or an unknown value), regive does not load rather than submitting with a different frequency | `frequency="monthly"` | `"onetime"` |
| `hide-for-frequency` | Comma-separated list of original gift frequencies for which regive should not be shown. Valid values: `onetime`, `monthly`, `quarterly`, `annual`. The original gift's frequency is captured on page 1 | `hide-for-frequency="annual,monthly"` | `null` |

**Note:** With the default `onetime` frequency, a page that only offers recurring giving (`transaction.recurrpay` can only be `Y`) counts as "frequency cannot be applied" — regive will not load there. Set `frequency` to a recurring value for such pages.

**Note:** When `hide-for-frequency` hides the banner, regive also clears its stored payment tokens. This assumes one `<regive>` tag per page: with several tags, the skipped tag's cleanup would prevent the remaining tags from rendering (their iframes would find no tokens and exit).

**Note:** If the donation page has a card holder name field (`supporter.creditCardHolderName`), regive remembers the name from the first gift and fills it back in for the additional gift, because Engaging Networks does not prefill it. Pages without that field are unaffected, and no attribute is needed.

#### Unchained Supporter Prefill

By default, Regive loads its embedded donation form with `?chain`, allowing Engaging Networks to restore the supporter's details from the session. Set `chain="false"` when other forms on the thank-you page might overwrite that session:

```html
<regive amount="5,10" chain="false"></regive>
```

In this mode Regive does not add `chain` to the iframe URL. Instead, the host page must supply the supporter details with `postMessage`. Regive does not retrieve these details from EN itself; the host integration should read them early, before another form can replace them.

The embedded form sends this message when it is ready to receive the details:

```js
{ sender: "regive", action: "ready" }
```

The host page responds to that iframe with:

```js
{
  sender: "regive",
  action: "prefill",
  value: {
    "supporter.firstName": "Ada",
    "supporter.lastName": "Lovelace",
    "supporter.emailAddress": "ada@example.org",
    "supporter.address1": "12 Analytical Way",
    "supporter.address2": "Flat 2",
    "supporter.city": "London",
    "supporter.region": "London",
    "supporter.postcode": "N1 9GU",
    "supporter.country": "GB",
    "supporter.phoneNumber2": "+44 20 7946 0018"
  }
}
```

For example, the host can listen for `ready` and answer using supporter data it has already read from `/pagedata`:

```js
window.addEventListener("message", (event) => {
  const isRegiveIframe = Array.from(
    document.querySelectorAll("iframe.regive-iframe")
  ).some((iframe) => iframe.contentWindow === event.source);

  if (
    !event.source ||
    !isRegiveIframe ||
    event.data?.sender !== "regive" ||
    event.data?.action !== "ready"
  ) {
    return;
  }

  event.source.postMessage(
    {
      sender: "regive",
      action: "prefill",
      value: supporterDetails,
    },
    event.origin
  );
});
```

Only messages from the Regive iframe's parent window are accepted, and only the ten `supporter.*` fields shown above are filled. All other fields are ignored. After prefill, Regive runs its normal payment-method and required-field checks. If the details are incomplete, or no valid prefill arrives within 10 seconds, Regive exits without rendering the banner. With debug logging enabled, a timeout logs `chain=false: no supporter details received from host page`.

#### Base Page Option

By default, Regive processes the additional donation through the same page as the original donation. However, you can specify a different base page for processing the regive donation using the `base-page` attribute. This allows you to route the additional donation through a specific page that may have different settings, configurations, or tracking parameters. In this case, the `base-page` should be set to the page ID of the desired page in Engaging Networks.

**Note:** When using the `base-page` option, make sure that the specified page is properly set up to handle the donation (Contains all necessary fields for Engaging Networks to process the donation), and that it has the Regive script included on both pages. All instructions for "Page 1" of the donation form (such as adding the custom theme template) should be followed for the specified base page.

#### Lightbox Option

With `lightbox="true"`, regive renders the same banner (same themes, amounts and options) inside a modal dialog instead of in place of the `<regive>` tag:

```html
<regive
  amount="5,10"
  heading="Double your impact today!"
  lightbox="true"
  lightbox-width="500px"
></regive>
```

- **Opens on its own once regive is ready.** No trigger button is needed. The dialog stays hidden while the banner loads. It opens only after the embedded page reports it is ready, which for digital wallets means after the wallet buttons appear. If regive exits (no stored payment, a frequency it cannot apply, a missing CAPTCHA callback, wallet buttons that never load), the dialog is removed without ever appearing. `hide-for-frequency` works as usual: nothing is rendered at all.
- **Closing.** Donors can close it with the close button, the <kbd>Escape</kbd> key, or by clicking the dimmed backdrop. Focus stays inside the dialog while it is open and returns to where it was when it closes. The page behind it does not scroll while it is open. The close button is a white X on a black circle: dark grey while hovered, muted grey while a donation is processing, with a white-and-black ring when it has keyboard focus.
- **No closing mid-donation.** While a donation is processing, every way to close it is disabled, so the donor always sees the outcome. If the submission lands on a page that never reports back (for example a network error page), closing is allowed again 5 seconds after that page loads.
- **After a successful donation.** The thank-you message shows inside the dialog, and the dialog closes itself 3.5 seconds later. Once closed (by the donor or after a donation) it never reopens on that page load, including after test mode resets the banner. `.showif-regive-success` and the `regive-success` class on the tag's `.en__component` work as they do without the lightbox.
- **Stacking.** The dialog sits at `z-index: 99999`, below the confetti. A host page element with a higher `z-index` can cover it.
- **Cross-origin base page.** If `base-page` is an absolute URL on a different domain, <kbd>Escape</kbd> only works while focus is on the dialog itself or its close button, not inside the banner. Browsers do not share keyboard events across domains.

#### Lightbox Animations

Add `lightbox-animate="true"` next to `lightbox="true"` and the dialog animates instead of appearing and disappearing at once: the backdrop fades in and out, and the dialog grows into place with one gentle bounce. Without the attribute the lightbox behaves exactly as described above.

```html
<regive
  amount="5,10"
  heading="Double your impact today!"
  lightbox="true"
  lightbox-animate="true"
></regive>
```

The motions are CSS `@keyframes` with three reserved names, one for each moment:

| Keyframes                     | Plays when                                                                          |
| ----------------------------- | ----------------------------------------------------------------------------------- |
| `regive-lightbox-in`          | The dialog opens, once the banner is ready                                          |
| `regive-lightbox-out`         | The donor closes it: the close button, the <kbd>Escape</kbd> key, or a backdrop click |
| `regive-lightbox-success-out` | It closes itself after a successful donation (the thank-you message still shows for 3.5 seconds first) |

The built-in themes carry default keyframes for all three in their CSS block. A custom template only needs the ones it wants to change; the rest keep the defaults. The two exits can share one motion: give the same keyframes both names.

**Rigging a custom template.** Put the keyframes in the `<style>` block of the theme's `<template>`, on **page 1 of the donation form** (or on the `base-page`), where the rest of the custom theme lives:

```html
<template id="my-custom-theme">
  <style>
    .my-custom-theme {
      padding: 20px;
    }
    @keyframes regive-lightbox-in {
      0% { opacity: 0; transform: translateY(40px) scale(0.9); }
      70% { opacity: 1; transform: translateY(-6px) scale(1.02); animation-timing-function: ease-in-out; }
      100% { opacity: 1; transform: none; }
    }
    @keyframes regive-lightbox-out {
      to { opacity: 0; transform: scale(0.9); }
    }
    @keyframes regive-lightbox-success-out {
      to { opacity: 0; transform: translateY(-40px); }
    }
  </style>
  <div class="my-custom-theme">
    {{heading}}
    <div class="regive-captcha-container"></div>
    {{button}}
  </div>
</template>
```

```html
<regive
  amount="8"
  theme="my-custom-theme"
  lightbox="true"
  lightbox-animate="true"
></regive>
```

The keyframes come from whichever template actually renders, including one picked by `theme-rules`.

**How the keyframes reach the dialog.** The template renders inside the page 1 iframe, but the dialog it animates sits on the Thank You page. When the banner renders, regive reads the three keyframes from the banner's own `<style>` blocks and sends them to the Thank You page in a `lightbox-animations` message, before the banner reports that it is ready. The Thank You page accepts the message only from its own lightbox's iframe and only before the dialog opens. It validates every rule, rewrites it under a name private to that lightbox, and only then adds it to the page. One template's motion cannot change another lightbox or the host page's own keyframes.

A rule may only contain keyframe selectors (`from`, `to`, percentages) and the properties `opacity`, `transform`, `transform-origin`, `translate`, `scale`, `rotate`, `filter` and `animation-timing-function`, using transform, colour, math and easing functions. URLs, `@import`, `var()`, comments, quotes, `!important` and every other property are refused. A rule that breaks these limits falls back to the default motion, with a warning in [debug mode](#debug-mode). Keep the keyframes at the top level of the `<style>` block, not inside `@media`.

**Timing and easing.**

- The shape and the easing live in the keyframes: the keyframe percentages, plus `animation-timing-function` inside a keyframe for the segment that starts there. Segments without one ease out on the way in and ease in on the way out.
- The length is set on the Thank You page, with CSS custom properties. These are the defaults:
  ```css
  :root {
    --regive-lightbox-in-duration: 450ms;
    --regive-lightbox-out-duration: 250ms;
    --regive-lightbox-success-out-duration: 400ms;
  }
  ```
  The backdrop fade uses the same lengths.
- End the entrance at the dialog's resting state (`opacity: 1` and no transform). When it finishes, regive removes the animation and the dialog returns to its normal style.
- No motion holds the dialog for more than 2 seconds. Longer or infinite animations are cut off there.

**While it closes.** During an exit the dialog stays on screen and the page behind it stays covered and locked, but the banner and the close button stop responding, so nothing can be clicked twice and no second donation can start. When the exit ends, the dialog is hidden for good, focus returns to where it was, and the page scrolls again. When regive has nothing left to show, or the embedded page exits, the dialog closes at once with no exit motion.

**Fallbacks and reduced motion.** If an animation cannot run (missing keyframes, a zero length, or page CSS that switches it off), the dialog opens or closes at once instead of waiting for it. Donors whose device asks for reduced motion (`prefers-reduced-motion: reduce`) get no motion at all, and turning that setting on while a motion plays finishes it immediately.

#### Min and Max Amounts

The values for min and max amounts only apply to percentage/dynamic amounts.

#### Gift Amount Format

The `gift-amount` attribute and the amounts (`min-amount`, `max-amount`, `rounding-tiers`) expect US-style number formatting (e.g. `gift-amount="$1,250.00"`). European-style formats (e.g. `€1.250,00`) are not currently supported - a value like that will not parse as intended.

#### Rounding tiers

Rounding tiers are groups of amounts and rounding rules for percentage gifts. Each tier is defined by a minimum amount and the rounding increment. For example, `rounding-tiers="0:1,50:5"` means that amounts from 0 to 49 will be rounded up, and amounts from 50 onwards will be rounded up to the next $5 increment. The tiers are calculated based on gift amount, not calculated amounts.

## Custom Theming

You can create custom themes by:

1. Creating a template element with an ID that will be used as the theme name. **Important:** This template must be added to **Page 1 of your Engaging Networks Donation Page**, as it will be used when the donor starts the regive donation process. For pages that use Captcha, the template must include an area for the captcha to be rendered. Here's an example of a custom theme template:

   ```html
   <template id="my-custom-theme">
     <style>
       .my-custom-theme {
         background-color: {{bg-color}};
         color: {{txt-color}};
         padding: 20px;
         border-radius: 8px;
       }
       .my-custom-buttons {
         display: flex;
         justify-content: space-between;
       }
       .my-custom-buttons button {
         background-color: {{button-bg-color}};
         color: {{button-txt-color}};
         border: none;
         padding: 10px 20px;
         border-radius: 5px;
         cursor: pointer;
       }
     </style>
     <div class="my-custom-theme">
       {{heading}}
       <div class="regive-captcha-container"></div>
       <div class="my-custom-buttons">{{button}}</div>
     </div>
   </template>
   ```

2. Use the theme ID in your regive tag on the Thank You page:
   ```html
   <regive amount="8" theme="my-custom-theme"></regive>
   ```

### Available Merge Tags

The following merge tags can be used in custom templates:

| Merge Tag              | Description                                                                                              |
| ---------------------- | -------------------------------------------------------------------------------------------------------- |
| `{{heading}}`          | Inserts the heading content                                                                               |
| `{{button}}`           | Inserts the donation buttons                                                                              |
| `{{ask-amount}}`       | The first (or only) amount button's value, formatted in USD (e.g. `$5`, `$5.01`, `$1,250`)                |
| `{{theme}}`            | The current theme name                                                                                    |
| `{{bg-color}}`         | The background color                                                                                      |
| `{{txt-color}}`        | The text color                                                                                            |
| `{{button-bg-color}}`  | The button background color                                                                               |
| `{{button-txt-color}}` | The button text color                                                                                     |

`{{ask-amount}}` is replaced everywhere in the template, including inside `<style>` blocks and CSS pseudo-element `content` values.

Additionally, the `{{amount}}` merge tag can be used in the `button-label` attribute to include the donation amount in the button text.

## Test Mode

When you add Regive to your page, you can only see the Regive Component on your Thank You page if you have already submitted a **credit card donation**. That means that, if you access the Thank You page without having submitted a donation, you will not see the Regive Component.
To test the Regive component without submitting a donation, you can enable test mode. This allows you to see the component and test all its features without making an actual donation. This is especially useful for testing the visual appearance and functionality of the component before going live.
To enable test mode, add the `test` attribute to the `<regive>` tag:

```html
<regive amount="5" test="true"></regive>
```

This will enable test mode for the Regive component.

When test mode is enabled:

- The component will display "Test Mode" on the right side
- Clicking a donation button will simulate the donation process
- The thank you message will appear after a simulated delay
- No actual donation will be processed
- The submission will reset after 8 seconds

### Previewing dynamic (percentage) asks

In test mode, percentage amounts need a gift amount to calculate against. You can preview a specific donor gift with the `gift-amount` attribute — the full pipeline (guardrails, rounding tiers, dedupe, and theme rules) runs from that value:

```html
<!-- Previews a $500 donor without a real donation -->
<regive amount="20%,50%" gift-amount="500" test="true"></regive>
```

If no gift amount is available (no `gift-amount` attribute and no stored donation), test mode uses a **default preview gift of $50** so dynamic asks render realistically. To preview the fallback state instead (percentages resolved against the minimum), set `min-amount` explicitly:

```html
<!-- Previews the fallback state: both buttons resolve to the $5 minimum -->
<regive amount="20%,50%" min-amount="5" test="true"></regive>
```

Changing the `gift-amount` value updates both the amount buttons and the theme selected by `theme-rules`.

**Test mode is useful for:**

- Verifying your configuration
- Testing the visual appearance
- Ensuring the thank you message displays correctly
- Satisfying your craving for confetti 🎉

### Test different payment methods

You can also specify a payment method to test using the `test-method` attribute. This allows you to simulate how the Regive component behaves with different payment methods (e.g., card, Apple Pay, Google Pay) without needing to go through the actual payment process. Test must be enabled to use this feature. **NOTE:** Methods other than `card` are unable to simulate the test celebration process, they will submit to the form with an actual transaction.

```html
<regive amount="5" test="true" test-method="stripedigitalwallet"></regive>
```

Accepted values for `test-method` include:

- `card`
- `applepay`
- `googlepay`
- `stripedigitalwallet`
- `paypaltouch`
- `daf`

Keep in mind that the browser, configured gateways, and page builder settings you are using for testing must support the specified payment method in order to see the corresponding behavior in the Regive component.

## Debug Mode

To enable debug mode, add `debug` to the script source:

```html
<script src="/path/to/regive.min.js?debug"></script>
```

Debug mode will:

- Show detailed console logs
- Display information about component initialization
- Show events and state changes
- Help troubleshoot integration issues

## Confetti Customization

The confetti animation can be customized or disabled entirely:

```html
<!-- Custom confetti colors -->
<regive confetti="#FF0000,#00FF00,#0000FF"></regive>

<!-- Disable confetti -->
<regive confetti="false"></regive>
```

The default confetti uses a bunch of colors that Fernando thinks are nice for your carnival.

## Utility CSS Classes

Regive provides two utility CSS classes that allow you to conditionally show content based on the component's state:

### .showif-regive-enabled

Content with this class will only be displayed when Regive is enabled on the page (when it's successfully loaded and initialized).

```html
<!-- This content will only appear when Regive is enabled -->
<div class="showif-regive-enabled">
  <h1>
    Give a Little More.<br />
    Help a <span style="color: #de3831">Lot</span> More.
  </h1>
</div>
```

### .showif-regive-success

Content with this class will only be displayed after a successful Regive donation has been made.

```html
<!-- This content will only appear after a successful additional donation -->
<div class="showif-regive-success">
  <h2>Amazing! You've made an additional impact today!</h2>
  <p>We've sent another confirmation email to your inbox.</p>
  <p>Thank you for your generosity!</p>
</div>
```

These utility classes are useful for:

- Adding instructions or context around the Regive component
- Showing additional content after a successful donation

## Regive Examples

Here's a complete example with various configuration options:

```html
<!-- Basic example with custom styling and analytics parameters -->
<regive
  amount="6"
  heading="Make twice the impact!"
  thank-you-message="Thank you for your additional support!"
  button-label="Donate {{amount}} more"
  bg-color="#f8f9fa"
  txt-color="#212529"
  button-bg-color="#28a745"
  button-txt-color="#ffffff"
  theme="button-right"
  confetti="#28a745,#20c997,#6c757d"
  source="SPRING_REGIVE"
  params="utm_source=thank_you&utm_medium=regive&utm_campaign=spring2025"
>
</regive>
```

Here's a more complex example with custom theming and test mode:

```html
<!-- Test mode example with custom theme -> THIS SHOULD GO ON PAGE 1 -->
<template id="kitten-theme">
  <style>
     .kitten-regive {
        background-color: {{bg-color}};
        color: {{txt-color}};
        padding: 20px;
        border-radius: 8px;
     }
     .kitten-regive img {
        max-width: 100%;
        max-height: 300px;
        border-radius: 8px;
        height: auto;
        object-fit: cover;
     }
     .kitten-regive button {
        background-color: {{button-bg-color}};
        color: {{button-txt-color}};
        border: none;
        padding: 10px 20px;
        border-radius: 5px;
        cursor: pointer;
     }
     .kitten-regive-disclaimer {
        margin-top: 15px;
     }
    .kitten-regive-disclaimer p {
       text-align: center;
       font-size: 0.8rem;
    }
  </style>
  <div class="kitten-regive">
    <div class="kitten-regive-img">
      <img src="https://placecats.com/550/300?fit=cover" alt="Adopt a kitten" />
    </div>
    {{heading}}
    <p>
      You’ve already made a meaningful impact—thank you! With a small additional
      gift today, you can symbolically adopt a kitten and help us provide
      shelter, food, and care for these adorable animals.
    </p>
    <div class="regive-captcha-container"></div>
    {{button}}
    <div class="kitten-regive-disclaimer">
      <p>
        By clicking the button above, you’ll quickly process a new donation to
        your payment method!
      </p>
    </div>
  </div>
</template>

<!-- THIS SHOULD GO ON THE THANK YOU PAGE -->
<regive
  amount="8"
  button-label="give {{amount}} more"
  heading="Adopt a kitten today!"
  thank-you-message="You have a new furry friend! 🐱"
  theme="kitten-theme"
  test="true"
>
</regive>
```

Here's an example of a regive block with dynamic amounts:

```html
<regive
  amount="8,15,25%,50%"
  gift-amount="{receipt_data~amount~[en1]}"
  min-amount="1"
  max-amount="100"
  button-label="give {{amount}} more"
  heading="Adopt a kitten today!"
  thank-you-message="You have a new furry friend! 🐱"
  theme="kitten-theme"
  test="true"
>
</regive>
```

## Local Test Pages

The repo ships a pair of static pages that stand in for an Engaging Networks donation form and its Thank You page, so you can run Regive end to end without an Engaging Networks account:

- `test-page-1.html` is the mock donation form (page 1 of 2). It carries the Regive script, the VGS token fields, the mandatory supporter fields, and the custom theme `<template>` elements.
- `test-thank-you.html` is the mock Thank You page (page 2 of 2). It carries the `<regive>` tag and a panel for editing every attribute without touching the file.

Both pages mirror the field names, class names, and `pageJson` values the component queries, so Regive takes the same code paths it takes on a real page. They are local fixtures for development, not something to upload to Engaging Networks.

### Running the pages

1. Build the bundle the pages load:
   ```bash
   npm run build
   ```
2. Serve the repo root over HTTP:
   ```bash
   python3 -m http.server 8000
   ```
3. Open `http://localhost:8000/test-thank-you.html`

`npm run dev` works as well; open the same filenames on the Vite port (`http://localhost:5173/test-thank-you.html`). Opening the files over `file://` does not work: Regive needs localStorage and a same-origin iframe, both of which browsers block there.

### The two paths through the component

Test mode is on by default in `test-thank-you.html`, so the banner renders on load, and clicking an amount simulates the donation, celebrates, and resets after 8 seconds. Nothing is submitted and no card is needed. This is the fast path for checking layout, themes, amounts, and copy.

For the real submission path, turn test mode off and start on page 1. Write the card tokens, submit, and land on the Thank You page. Clicking an amount there submits the chained form, the iframe navigates to the Thank You page the way Engaging Networks would, and Regive matches its stored `regive-submitted` flag before reporting success to the parent.

### Panel controls

The panel on the Thank You page edits every `<regive>` attribute, rewrites the URL, and shows the tag it produced, ready to paste into an Engaging Networks code block. It also logs the `postMessage` traffic coming out of the embed, lists the `regive-*` localStorage keys, and names the theme Regive settled on.

Harness settings are separate from the tag's attributes. They live in URL parameters and persist in localStorage under `regive-test-harness`, so the chained iframe inherits them:

| Parameter  | Default          | What it does                                                                                |
| ---------- | ---------------- | ------------------------------------------------------------------------------------------- |
| `debug`    | `1`              | Appends `?debug` to the script source in both frames                                        |
| `script`   | `dist/regive.js` | Which bundle to load, so you can point at `dist/regive.min.js` to test the production file   |
| `currency` | `USD`            | Selects `transaction.paycurrency`, which sets the currency symbol on the buttons             |
| `captcha`  | `0`              | Renders a mock reCAPTCHA, with a button that fires the callback Regive wraps                 |
| `wallets`  | `0`              | Renders a mock `#en__digitalWallet` block and a Stripe `paymentRequest` stub                  |
| `prefill`  | `1`              | Fills mandatory supporter fields in the embedded iframe, standing in for EN session prefill or the host page's `chain="false"` response |
| `fail`     | `0`              | Fakes a failed Engaging Networks submission, so you can watch Regive exit                    |

### Testing theme rules

`test-page-1.html` carries a ladder of four custom themes built for exercising `theme-rules`:

| Template id      | Tier                            |
| ---------------- | ------------------------------- |
| `tier-supporter` | Base tier, below every threshold |
| `tier-sustainer` | $100+                           |
| `tier-leader`    | $500+                           |
| `tier-champion`  | $1,000+                         |

The "tier ladder" preset in the panel wires them up as `theme="tier-supporter"` with `theme-rules="100:tier-sustainer,500:tier-leader,1000:tier-champion"`. The row of gift amounts next to it steps a donor gift across the thresholds; its direct `$49.99` and `$50` controls are useful for checking the default `0:1,50:5` rounding-tier boundary. The readout names the template that rendered, so you can confirm the rule that won rather than inferring it from the layout. Two presets cover the awkward cases: "broken rule" points a rule at a theme that does not exist so you can watch the fallback chain, and "no rules" clears them.

Remember that test mode substitutes its $50 preview gift when no gift amount is available, so rules still evaluate against $50. Setting `min-amount` previews the fallback state instead, and rules are ignored there.

All five templates on page 1, the four tiers plus a minimal `test-theme`, print `{{ask-amount}}` twice: once in their copy, once from a CSS pseudo-element. The panel reads both values back, which covers the substitution surviving inside a `<style>` block. Built-in themes get no `{{ask-amount}}` substitution, and the readout says so when one is active.

To try [lightbox animations](#lightbox-animations), tick `lightbox` and `lightbox-animate` in the panel. `test-theme` defines all three keyframes, `tier-champion` overrides only the entrance (so the tier ladder shows a gift-selected theme changing the motion), and the other templates and the built-in themes use the defaults.

### What the pages fake

Three behaviors have no static equivalent, so the pages simulate them. Each one is commented where it happens:

- **Session prefill.** Engaging Networks repopulates the supporter fields on the chained page from the donor's session. The pages replay whatever page 1 submitted. Set `prefill=0` with test mode off to watch Regive refuse to render on empty required fields.
- **DOM mutations.** Regive re-reads the form whenever the DOM changes, and real Engaging Networks pages change it constantly. The pages stamp a data attribute on the form after any scripted value change, because setting an input's `value` property produces no mutation record on its own.
- **The iframe URL.** Regive normally rewrites the `/page/<id>/donate/<n>` path back to `/1` to find page 1. These files have no such path, so the panel sets `base-page` to page 1's absolute URL.

The mock wallet block is thinner than the rest. Moving the wallet UI into the banner and attaching the Stripe submit listener both run, but no gateway is involved: a placeholder iframe satisfies the "wallet UI is ready" check, and since the component hides iframes in the embedded frame, only the mock button stays visible.

## Development

1. Clone the repository
2. Install dependencies
   ```bash
   npm install
   ```
3. Start the development server
   ```bash
   npm run dev
   ```
4. Open a test page on the Vite port, for example `http://localhost:5173/test-thank-you.html` (see [Local Test Pages](#local-test-pages)). There is no index page at the root
5. Open the console to see debug messages
6. Build for production
   ```bash
   npm run build:prod
   ```
7. The minified file will be available at `dist/regive.min.js`
8. Run the automated tests (Vitest unit tests, then build + Playwright E2E)
   ```bash
   npm test
   npm run test:e2e
   ```
   `npm run test:all` runs both suites in a single command.
