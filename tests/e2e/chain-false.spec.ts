import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const donor = {
  "supporter.firstName": "Ada",
  "supporter.lastName": "Lovelace",
  "supporter.emailAddress": "ada@example.org",
  "supporter.address1": "12 Analytical Way",
  "supporter.address2": "Flat 2",
  "supporter.city": "London",
  "supporter.region": "London",
  "supporter.postcode": "N1 9GU",
  "supporter.country": "GB",
  "supporter.phoneNumber2": "+44 20 7946 0018",
};

const addPrefillResponder = async (
  page: Page,
  value: Record<string, string>
) => {
  await page.addInitScript((prefillValue) => {
    if (window !== window.parent) return;
    window.addEventListener("message", (event) => {
      if (
        event.data?.sender !== "regive" ||
        event.data?.action !== "ready" ||
        !event.source
      ) {
        return;
      }
      (event.source as Window).postMessage(
        {
          sender: "regive",
          action: "prefill",
          value: prefillValue,
        },
        "*"
      );
    });
  }, value);
};

test.beforeEach(async ({ context }) => {
  await context.addInitScript(() => {
    localStorage.setItem("regive-num", "tok_cc_123");
    localStorage.setItem("regive-ver", "tok_cv_456");
    localStorage.setItem("regive-exp", "0130");
    localStorage.setItem("regive-card", "visa");
    localStorage.setItem("regive-paymenttype", "card");
  });
});

test("waits for validated parent prefill and only fills allowed fields", async ({
  page,
}) => {
  await page.addInitScript(() => {
    if (window !== window.parent) return;
    window.addEventListener("message", (event) => {
      if (
        event.data?.sender === "regive" &&
        event.data?.action === "ready"
      ) {
        document.documentElement.dataset.regiveTestReady = "true";
      }
    });
  });
  await page.goto("/page/12345/chainfalse/2");

  const iframe = page.locator("iframe.regive-iframe");
  await expect(iframe).toBeAttached();
  const src = new URL((await iframe.getAttribute("src")) ?? "");
  expect(src.pathname).toBe("/page/12345/chainfalse/1");
  expect(src.searchParams.has("chain")).toBe(false);
  expect(src.searchParams.get("regive-chain")).toBe("false");
  await expect(page.locator("html")).toHaveAttribute(
    "data-regive-test-ready",
    "true"
  );

  const frame = page.frameLocator("iframe.regive-iframe");
  await expect(frame.locator(".regive-amount-btn")).toHaveCount(0);

  // A message from the child itself is not from window.parent and must be ignored.
  const child = page.frames().find((item) => item.url() === src.toString());
  await child!.evaluate((value) => {
    window.postMessage(
      { sender: "regive", action: "prefill", value },
      "*"
    );
  }, donor);
  // The correct parent source with the wrong sender must also be ignored.
  await page.evaluate((value) => {
    const iframe = document.querySelector(
      "iframe.regive-iframe"
    ) as HTMLIFrameElement;
    iframe.contentWindow?.postMessage(
      { sender: "not-regive", action: "prefill", value },
      "*"
    );
  }, donor);
  await page.waitForTimeout(100);
  await expect(frame.locator(".regive-amount-btn")).toHaveCount(0);

  await page.evaluate((value) => {
    const iframe = document.querySelector(
      "iframe.regive-iframe"
    ) as HTMLIFrameElement;
    iframe.contentWindow?.postMessage(
      { sender: "regive", action: "prefill", value },
      "*"
    );
  }, {
    ...donor,
    "supporter.creditCardHolderName": "Not Allowed",
    "supporter.phoneNumber": "Changed",
  });

  await expect(frame.locator(".regive-amount-btn")).toHaveCount(1);
  for (const [name, value] of Object.entries(donor)) {
    await expect(frame.locator(`[name="${name}"]`)).toHaveValue(value);
  }
  await expect(
    frame.locator('[name="supporter.creditCardHolderName"]')
  ).toHaveValue("");
  await expect(frame.locator('[name="supporter.phoneNumber"]')).toHaveValue(
    "unchanged"
  );
  await expect(frame.locator('[name="transaction.ccnumber"]')).toHaveValue(
    "tok_cc_123"
  );
});

test("exits when prefill leaves a required supporter field empty", async ({
  page,
}) => {
  await addPrefillResponder(page, {
    ...donor,
    "supporter.emailAddress": "",
  });
  await page.goto("/page/12345/chainfalse/2");

  await expect(page.locator(".regive-container")).toHaveCount(0);
});

test("exits with a clear message when prefill does not arrive", async ({
  page,
}) => {
  const consoleMessages: string[] = [];
  page.on("console", (message) => consoleMessages.push(message.text()));
  await page.goto("/page/12345/chainfalse/2");

  await expect(page.locator(".regive-container")).toHaveCount(0, {
    timeout: 12000,
  });
  expect(
    consoleMessages.some((message) =>
      message.includes(
        "chain=false: no supporter details received from host page"
      )
    )
  ).toBe(true);
});

test("submits a real second donation without chaining the form action", async ({
  page,
}) => {
  await addPrefillResponder(page, donor);
  await page.goto("/page/12345/chainfalse/2");

  await page
    .frameLocator("iframe.regive-iframe")
    .locator('.regive-amount-btn[data-amount="5"]')
    .click();

  await expect
    .poll(() => {
      const child = page.frames().find(
        (frame) =>
          frame.url().includes("/chainfalse/2") && frame !== page.mainFrame()
      );
      return child
        ? new URL(child.url()).searchParams.has("chain")
        : null;
    })
    .toBe(false);
  await expect(page.locator(".regive-container")).toHaveClass(
    /regive-success/
  );
});
