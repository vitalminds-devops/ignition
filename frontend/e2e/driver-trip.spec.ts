import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { checkAccessibility } from './accessibility';
import { API, photo, seedDriver, signInAsDriver } from './driver-fixtures';
import { expectTutorialTipInViewport, tutorialDialog } from './tutorials';

const MAX_PHOTO_BYTES = 400_000;

async function largeOdometerPhoto(page: Page) {
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 2560;
    canvas.height = 1920;
    const context = canvas.getContext('2d')!;
    const image = context.createImageData(canvas.width, canvas.height);
    let seed = 56;
    for (let y = 0; y < canvas.height; y++) {
      for (let x = 0; x < canvas.width; x++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const tone = 35 + (seed >>> 25) / 2 + (45 * x) / canvas.width;
        const index = (y * canvas.width + x) * 4;
        image.data.set([tone, tone + 8, tone + 12, 255], index);
      }
    }
    context.putImageData(image, 0, 0);
    context.fillStyle = '#1e2429';
    context.fillRect(520, 725, 1520, 470);
    context.fillStyle = '#f0efdb';
    context.font = '240px monospace';
    context.fillText('001200.5', 685, 1040);
    return canvas.toDataURL('image/jpeg', 0.96).split(',')[1];
  });
  const buffer = Buffer.from(base64, 'base64');
  expect(buffer.byteLength).toBeGreaterThan(MAX_PHOTO_BYTES);
  return { name: 'odometer-large.jpg', mimeType: 'image/jpeg', buffer };
}

async function choose(page: Page, label: RegExp) {
  const picker = page.getByRole('button', { name: label });
  await picker.click();
  const option = page.getByRole('option').first();
  const selected = await option.innerText();
  await option.click();
  await expect(picker).toContainText(selected);
  const selectedAt = performance.now();
  // axe would measure the list mid-fade, at a contrast it never rests at.
  await expect(page.getByRole('listbox')).toBeHidden();
  return selectedAt;
}

async function attachPhoto(page: Page, name: string) {
  await page.getByLabel('Photo of the odometer').setInputFiles(photo(name));
  await expect(page.getByText('Uploaded')).toBeVisible();
}

async function expectFullText(message: Locator) {
  await expect(message).toBeVisible();
  const isCut = await message.evaluate(
    (element) =>
      element.scrollHeight > element.clientHeight ||
      element.scrollWidth > element.clientWidth,
  );
  expect(isCut, 'the message is cut off').toBe(false);
}

function next(page: Page) {
  return page.getByRole('button', { name: 'Continue' }).click();
}

test('TC-44.3 New trip shows its tutorial once and keeps the answers', async ({
  page,
  baseURL,
}) => {
  const driver = await seedDriver(baseURL, 'T8');
  const { userId } = await signInAsDriver(page, driver);
  await page.evaluate(
    (key) => localStorage.removeItem(key),
    `ignition.tutorial.v1.browser.${userId}.page:trip-new`,
  );
  await page.goto('/m/trips/new');
  const tip = page.getByRole('dialog', { name: 'Leave without filing' });
  await expect(tip).toContainText('Step 1 of 4');
  await page.getByRole('button', { name: 'Close tutorial' }).click();
  await expect(tip).toBeHidden();

  await choose(page, /^Origin/);
  const origin = await page
    .getByRole('button', { name: /^Origin/ })
    .innerText();
  await page.getByRole('button', { name: 'Take a tour' }).click();
  await expect(tip).toBeVisible();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  const answerTip = page.getByRole('dialog', { name: 'Answer this step' });
  const answerNext = answerTip.getByRole('button', { name: 'Next' });
  await expect(answerNext).toBeInViewport({ ratio: 0.95 });
  await answerNext.click();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(
    page.getByRole('dialog', { name: 'Continue, then save the trip' }),
  ).toBeHidden();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(
    'Step 1 of 6',
  );
  await expect(page.getByRole('button', { name: /^Origin/ })).toHaveText(
    origin,
  );

  await page.reload();
  await expect(page.getByText(/Step 1 of 6/)).toBeVisible();
  await expect(tip).toBeHidden();
});

test('TC-44.3 Home shows its tutorial once, by tap and by keyboard', async ({
  page,
  baseURL,
  hasTouch,
}) => {
  const driver = await seedDriver(baseURL, 'T3');
  const { userId } = await signInAsDriver(page, driver);
  // Let the sign-in's Home finish loading first, or it would start the tip and mark it seen again.
  await expect(page.getByRole('link', { name: 'Start trip' })).toBeVisible();
  await page.evaluate(
    (key) => localStorage.removeItem(key),
    `ignition.tutorial.v1.browser.${userId}.page:home`,
  );
  await page.reload();
  const first = page.getByRole('dialog', { name: 'See your assigned vehicle' });
  await expect(first).toContainText('Step 1 of 4');
  await first.getByRole('button', { name: 'Next' }).click();
  const second = page.getByRole('dialog', { name: 'Start a trip' });
  await expect(second).toContainText('Step 2 of 4');
  await second.getByRole('button', { name: 'Next' }).focus();
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('dialog', { name: 'Look back at your trips' }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByRole('link', { name: 'Start trip' })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('link', { name: 'Start trip' })).toBeVisible();
  await expect(first).toBeHidden();

  await test.step('Trips, My vehicle, and car wash tips stay in view', async () => {
    // Reuse the signed-in driver so this coverage adds no login to the CI quota.
    await page.evaluate((id) => {
      for (const tutorial of ['trips', 'my-vehicle', 'wash-new']) {
        localStorage.removeItem(
          `ignition.tutorial.v1.browser.${id}.page:${tutorial}`,
        );
      }
    }, userId);

    const activate = (control: Locator) =>
      hasTouch ? control.tap() : control.click();
    async function advance(title: string, action: 'Next' | 'Done') {
      const tip = await expectTutorialTipInViewport(page, title, action);
      await activate(tip.getByRole('button', { name: action, exact: true }));
    }

    const navigation = page.getByRole('navigation', {
      name: 'Driver navigation',
    });
    await activate(navigation.getByRole('link', { name: 'Trips' }));
    await advance('Find a trip', 'Done');
    await activate(navigation.getByRole('link', { name: 'My vehicle' }));
    await advance('Know your vehicle', 'Next');
    await advance('See its recent trips', 'Done');

    await page.goto('/m/wash/new');
    await advance('Fill in the wash', 'Next');
    await advance('Record the car wash', 'Done');
    await expect(tutorialDialog(page)).toBeHidden();
    await expect(
      page.getByRole('dialog', { name: 'New car wash' }),
    ).toBeVisible();
  });
});

test('J2 Driver starts a trip with a photo and 11 items, then ends it', async ({
  page,
  baseURL,
}, testInfo) => {
  // The longest journey: sign-in, password change, six steps, two uploads, and axe on each.
  test.slow();
  const measurePerformance = testInfo.project.name === 'pixel-7-performance';
  const driver = await seedDriver(baseURL, 'J2');
  await signInAsDriver(page, driver);
  let uploadedPhoto:
    { id: string; sizeBytes: number; mimeType: string } | undefined;

  await test.step('Home offers Start trip for the assigned vehicle', async () => {
    await expect(page.getByText(driver.plateNumber).first()).toBeVisible();
    await checkAccessibility(page);
    const startTrip = page.getByRole('link', { name: 'Start trip' });
    if (measurePerformance) {
      await expect(startTrip).toHaveAttribute('href', '/m/trips/new');
      const cdp = await page.context().newCDPSession(page);
      // Lighthouse's Fast 3G profile (now labeled Slow 4G). CDP uses bytes/s.
      await cdp.send('Network.emulateNetworkConditionsByRule', {
        offline: false,
        matchedNetworkConditions: [
          {
            urlPattern: '',
            latency: 150,
            downloadThroughput: 1_600_000 / 8,
            uploadThroughput: 750_000 / 8,
          },
        ],
      });
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      const start = performance.now();
      await page.goto('/m/trips/new', { waitUntil: 'commit' });
      const elapsed = (await choose(page, /^Origin/)) - start;
      console.log(`Pixel 7 checklist interaction: ${Math.round(elapsed)} ms`);
      expect(elapsed, 'time to select an Origin after navigation').toBeLessThan(
        3000,
      );
    } else {
      await startTrip.click();
    }
    await expect(page).toHaveURL(/\/m\/trips\/new$/);
  });

  await test.step('vehicle, time, and route', async () => {
    await expect(page.getByText(driver.plateNumber)).toBeVisible();
    if (!measurePerformance) {
      const origin = page.getByRole('button', { name: /^Origin/ });
      await next(page);
      await expect(origin).toHaveAccessibleDescription(
        /Choose where the trip starts\./,
      );
      await expect(origin).toBeFocused();
      await choose(page, /^Origin/);
      const selectedOrigin = await origin.innerText();
      await next(page);
      const destination = page.getByRole('button', { name: /^Destination/ });
      await expect(destination).toBeFocused();
      await expect(origin).toHaveText(selectedOrigin);
    }
    await choose(page, /^Destination/);
    await checkAccessibility(page);
    await next(page);
  });

  await test.step('odometer in with a photo', async () => {
    await page.getByLabel(/^Odometer in/).fill('1200.5');
    if (measurePerformance) {
      const input = await largeOdometerPhoto(page);
      const uploadUrl = new URL(`${API}/files`, page.url()).href;
      const [response] = await Promise.all([
        page.waitForResponse(
          (candidate) =>
            candidate.request().method() === 'POST' &&
            candidate.url() === uploadUrl,
        ),
        page.getByLabel('Photo of the odometer').setInputFiles(input),
      ]);
      expect(response.status()).toBe(201);
      ({ data: uploadedPhoto } = await response.json());
      expect(uploadedPhoto?.mimeType).toBe('image/jpeg');
      expect(uploadedPhoto?.sizeBytes).toBeLessThanOrEqual(MAX_PHOTO_BYTES);
      await expect(page.getByText('Uploaded')).toBeVisible();
    } else {
      await attachPhoto(page, 'odometer-in.png');
    }
    await checkAccessibility(page);
    await next(page);
  });

  await test.step('all 11 inspection items, one for repair', async () => {
    for (const item of [
      'Brakes',
      'Lights',
      'Oil',
      'Water',
      'Battery',
      'Air',
      'Gas',
      'Engine',
      'Tools',
      'Self',
    ])
      await page.getByRole('radio', { name: `${item}: Good` }).click();
    await page.getByRole('radio', { name: 'Tires: For repair' }).click();
    await expect(page.getByText('11 of 11 answered')).toBeVisible();
    await checkAccessibility(page);
    await next(page);
  });

  await test.step('a tool and the remarks', async () => {
    await page.getByRole('button', { name: 'Add tool' }).click();
    await page.getByLabel('Tool', { exact: true }).fill('Tire wrench');
    await next(page);
    await page.getByLabel('Remarks').fill('Ready to go');
    await next(page);
  });

  await test.step('review and save', async () => {
    await expect(page.getByText('Maintenance will be notified')).toBeVisible();
    await checkAccessibility(page);
    await page.getByRole('button', { name: 'Save trip' }).click();
    await expect(page).toHaveURL(/\/m$/);
    await expect(page.getByRole('link', { name: /End trip/ })).toBeVisible();
  });

  if (uploadedPhoto) {
    const savedPhoto = await page.request.get(
      `${API}/files/${uploadedPhoto.id}`,
    );
    expect(savedPhoto.status()).toBe(200);
    const original = await savedPhoto.body();
    expect(original.byteLength).toBe(uploadedPhoto.sizeBytes);
    const dimensions = await page.evaluate(async (base64) => {
      const bytes = Uint8Array.from(atob(base64), (byte) => byte.charCodeAt(0));
      const bitmap = await createImageBitmap(
        new Blob([bytes], { type: 'image/jpeg' }),
      );
      const result = [bitmap.width, bitmap.height];
      bitmap.close();
      return result;
    }, original.toString('base64'));
    console.log(
      `Pixel 7 uploaded JPEG: ${dimensions.join('×')} px, ${original.byteLength} bytes`,
    );
    expect(Math.max(...dimensions)).toBeLessThanOrEqual(1600);
  }

  await test.step('error messages show in full on a 320 px phone', async () => {
    const viewport = page.viewportSize()!;
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/m/trips/new');
    await expectFullText(
      page.getByText(
        `Your trip on ${driver.plateNumber} is still open. End it before starting another.`,
      ),
    );
    await page.goto('/m');
    await page.getByRole('link', { name: /End trip/ }).click();
    await page.getByLabel('Photo of the odometer').setInputFiles({
      name: 'odometer.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('not a photo'),
    });
    const refusal = page
      .getByRole('alert')
      .filter({ hasText: 'Choose a supported file type.' });
    await expect(refusal).toBeVisible();
    // The API's longest refusal; WebKit's service worker hides uploads from page.route.
    const longest = 'This file exceeds the size limit for its category.';
    await refusal.evaluate((element, text) => {
      element.textContent = text;
    }, longest);
    await expectFullText(page.getByText(longest));
    await page.setViewportSize(viewport);
    await page.goto('/m');
  });

  await test.step('end the trip and see the distance', async () => {
    await page.getByRole('link', { name: /End trip/ }).click();
    await expect(page).toHaveURL(/\/m\/trips\/end\?id=/);
    await page.getByLabel(/^Odometer out/).fill('2250.5');
    await expect(page.getByText('1,050 km')).toBeVisible();
    await attachPhoto(page, 'odometer-out.png');
    await checkAccessibility(page);
    await page.getByRole('button', { name: 'End trip' }).click();
    const warning = page.getByRole('alertdialog', { name: 'Review warnings' });
    await expect(warning).toContainText(/over 1,000 km/);
    const completion = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        /\/api\/v1\/checklists\/[^/]+\/complete$/.test(response.url()),
    );
    await warning.getByRole('button', { name: 'Confirm and save' }).click();
    const saved = await completion;
    expect(saved.status()).toBe(200);
    expect(saved.request().postDataJSON()).toMatchObject({
      odometerOut: '2250.5',
      confirmWarnings: ['TRIP_DISTANCE_HIGH'],
    });
    await expect(page.getByText('Completed').first()).toBeVisible();
    await expect(page.getByText('1,050 km').first()).toBeVisible();
    await checkAccessibility(page);
  });
});
