// Browser test: a guest plays from sign-in to the end of the first level, clicking the real screens.
// Coins for the gear are earned through the API to save time (the same requests the buttons send).
import { expect, test, type Page } from '@playwright/test';
import { api, buy, closeDb, correctAnswer, earnUntil, feedingQuestion, secretCounts } from './helpers.ts';

test.afterAll(closeDb);

/** No "How to play" pop-ups and no Calm swim, so the test sees the screens a returning player sees. */
async function quietStart(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('rb_guides_seen', JSON.stringify(['feeding', 'crossing', 'swim']));
    localStorage.setItem('riverbound.calmSwim', '0');
  });
}

async function newGuestCampaign(page: Page): Promise<string> {
  await page.goto('/login');
  await page.getByRole('button', { name: /play as guest/i }).click();
  await expect(page).toHaveURL(/\/campaigns/);

  await page.goto('/campaigns/new');
  await page.getByRole('radio').first().click();
  await page.getByRole('button', { name: /continue/i }).click();
  await expect(page).toHaveURL(/\/campaigns\/[a-f0-9]{24}\/intro/);
  const id = /\/campaigns\/([a-f0-9]{24})\//.exec(page.url())![1]!;

  await page.getByRole('button', { name: /skip introduction/i }).click();
  await expect(page).toHaveURL(/\/tutorial/);
  await page.getByRole('button', { name: /skip tutorial/i }).click();
  await expect(page).toHaveURL(/\/camp$/);
  return id;
}

test('guest: catch, feed, sell, buy, then clear Shallow Bend', async ({ page }) => {
  await quietStart(page);
  const id = await newGuestCampaign(page);

  await test.step('a new journey starts with 0 coins and 3 hearts', async () => {
    const c = (await api(page, 'GET', `/campaigns/${id}`)).data.campaign;
    expect(c.coins).toBe(0);
    expect(c.hearts).toBe(3);
  });

  await test.step('catch fish on the Fishing screen', async () => {
    await page.goto(`/campaigns/${id}/fishing`);
    await page.getByRole('button', { name: /catch fish/i }).click();
    await expect(page.getByRole('button', { name: /catch again/i })).toBeVisible();
    // Top up to the 12 fish feeding needs.
    let c = (await api(page, 'GET', `/campaigns/${id}`)).data.campaign;
    expect(c.inventory.unfedAvailable).toBeGreaterThanOrEqual(1);
    while (c.inventory.unfedAvailable < 12) c = (await api(page, 'POST', `/campaigns/${id}/fish/catch`)).data.campaign;
  });

  await test.step('feeding: the question does not give the counts; a right answer feeds the batch', async () => {
    await page.goto(`/campaigns/${id}/feeding`);
    await page.getByRole('button', { name: /start feeding/i }).click();
    await expect(page).toHaveURL(/\/feeding\/[a-f0-9]{24}$/);

    const active = await api(page, 'GET', `/campaigns/${id}/feeding/active`);
    const challengeId = active.data.challenge.id as string;
    const q = await feedingQuestion(challengeId);
    // The counts are not on the page (the player must count them in the picture).
    await expect(page.getByText(/1 food chest = \d+ pellets/).first()).toBeVisible();
    await expect(page.getByText(`${q.params.fish} fish and`)).toHaveCount(0);
    expect(active.data.challenge.question.params.fish).toBeNull();

    const answer = correctAnswer(q);
    if (answer.kind === 'boolean') {
      await page.getByRole('button', { name: answer.value ? /yes, there is enough/i : /no, not enough/i }).click();
    } else {
      const inputs = page.locator('.feed__question input');
      if (answer.kind === 'number') await inputs.first().fill(String(answer.value));
      else {
        await inputs.nth(0).fill(String(answer.quotient));
        await inputs.nth(1).fill(String(answer.remainder));
      }
      await page.getByRole('button', { name: /submit answer/i }).click();
    }
    await expect(page.getByText(/happy fish/i).first()).toBeVisible();
  });

  await test.step('sell the fed fish in the Shop', async () => {
    await page.goto(`/campaigns/${id}/shop`);
    await expect(page.getByText(/reserved/i)).toHaveCount(0); // the reserved number is no longer shown
    const coinsBefore = (await api(page, 'GET', `/campaigns/${id}`)).data.campaign.coins as number;
    await page.getByRole('button', { name: /sell all/i }).click();
    await expect.poll(async () => (await api(page, 'GET', `/campaigns/${id}`)).data.campaign.coins).toBeGreaterThan(coinsBefore);
  });

  await test.step('buy the river map in the Shop', async () => {
    await earnUntil(page, id, 30);
    await page.reload();
    await page.getByRole('button', { name: /^River map, 30 coins/ }).click();
    await page.getByRole('button', { name: /buy for 30 coins/i }).click();
    await expect.poll(async () => (await api(page, 'GET', `/campaigns/${id}`)).data.campaign.inventory.ownedItems).toContain('river_map');
  });

  await test.step('earn and buy the rest of the Shallow Bend kit', async () => {
    for (const [item, price] of [['compass', 40], ['swimming_goggles', 30], ['swimming_outfit', 40]] as const) {
      await earnUntil(page, id, price);
      await buy(page, id, item);
    }
  });

  await test.step('Shallow Bend: skip the swim, so one counting picture decides the level (v2.10)', async () => {
    await page.goto(`/campaigns/${id}/routes/shallow_bend`);
    await expect(page.getByText(/one swim/i).first()).toBeVisible();
    await page.getByRole('button', { name: /start expedition/i }).click();
    await page.getByRole('button', { name: /skip swim/i }).click();
    await expect(page).toHaveURL(/\/crossing\/[a-f0-9]{24}$/);

    const challengeId = /\/crossing\/([a-f0-9]{24})$/.exec(page.url())![1]!;
    const counts = await secretCounts(challengeId);
    await page.getByLabel(/number of fish/i).fill(String(counts.fish));
    await page.getByLabel(/number of treasure chests/i).fill(String(counts.chests));
    await page.getByRole('button', { name: /submit answer/i }).click();

    await page.getByRole('link', { name: /see region results/i }).click();
    await expect(page).toHaveURL(/\/checkpoint$/);
    await expect(page.getByText(/shallow bend complete/i)).toBeVisible();

    const c = (await api(page, 'GET', `/campaigns/${id}`)).data.campaign;
    expect(c.regionsCleared).toEqual(['shallow_bend']);
    expect(c.companions).toEqual(['mira']);
    expect(c.hearts).toBe(3);
  });
});

test('signed-out visitors are sent to sign in', async ({ page }) => {
  await page.goto('/campaigns');
  await expect(page).toHaveURL(/\/(login|welcome)/);
});
