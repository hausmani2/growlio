import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(process.env.PLAYWRIGHT_PACKAGE || '/tmp/di-qa/package.json');
const { chromium } = require('playwright');

const session = JSON.parse(readFileSync('/tmp/di-qa-session.json', 'utf8'));
const email = process.env.DI_QA_EMAIL || session.user.email;
const password = process.env.DI_QA_PASSWORD;
const python = '/Users/bb/Desktop/tecesthete/growlio/growlio-python-api/myvenv/bin/python';
const seed = new URL('./seed_chicken_wings.py', import.meta.url).pathname;

function seedCall(command) {
  execFileSync(python, [seed, command], { stdio: 'inherit' });
}

if (!password) {
  console.error('FAIL missing DI_QA_PASSWORD');
  process.exit(1);
}

seedCall('snapshot');
seedCall('apply');

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
page.setDefaultTimeout(45000);
let simulateRequest = null;
const results = [];

page.on('request', (request) => {
  if (request.method() === 'POST' && request.url().includes('/delivery-intelligence/simulate/')) {
    simulateRequest = request.postData();
  }
});

try {
  await page.goto('http://localhost:5173/login', { waitUntil: 'domcontentloaded' });
  await page.locator('#email').fill(email);
  await page.locator('#password').fill(password);
  await page.getByRole('button', { name: 'Sign In' }).click();
  await page.waitForURL((url) => !url.pathname.includes('/login'), { timeout: 30000 });
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const text = await page.locator('body').innerText();
    if (!text.includes('Checking your setup') && (text.includes('Report Card') || text.includes('Delivery Intelligence'))) break;
    await page.waitForTimeout(2000);
  }
  await page.evaluate(() => {
    localStorage.setItem('restaurant_id', '44');
    localStorage.setItem('selected_location_id', '68');
  });
  if (!page.url().includes('/dashboard/delivery-intelligence')) {
    const sidebar = page.getByText('Delivery Intelligence', { exact: true });
    if (await sidebar.count()) await sidebar.first().click();
    else await page.goto('http://localhost:5173/dashboard/delivery-intelligence');
  }
  await page.getByText('Your Delivery Scorecard').waitFor();

  const simulator = page.locator('.ant-card').filter({ hasText: 'Delivery profit simulator' });
  await page.locator('#delivery-costs').getByRole('button', { name: 'Door Dash' }).click();
  await simulator.locator('.ant-select').first().click();
  await page.locator('.ant-select-item-option').filter({ hasText: 'Chicken Wings' }).click();
  const price = simulator.locator('label').filter({ hasText: 'Projected delivery price' }).locator('input');
  await price.click();
  await price.fill('17.99');
  const projected = page.waitForResponse((res) => res.url().includes('/delivery-intelligence/simulate/') && res.request().method() === 'POST');
  await simulator.getByRole('button', { name: 'Project price' }).click();
  const simulateResponse = await projected;
  const simulateBody = await simulateResponse.json();
  const sent = JSON.parse(simulateRequest);
  const visible = await simulator.innerText();
  const simulatorChecks = [
    ['request current price', String(sent.selling_price) === '14.00' || Number(sent.selling_price) === 14],
    ['request proposed price', Number(sent.change?.price) === 17.99],
    ['api current profit', simulateBody.current?.profit === '-0.7000'],
    ['api projected profit', simulateBody.projected?.profit === '2.2925'],
    ['api improvement', simulateBody.change === '2.9925'],
    ['page current profit', visible.includes('-$0.70')],
    ['page projected profit', visible.includes('$2.2925')],
    ['page improvement', visible.includes('$2.9925')],
    ['page monthly', visible.includes('$718.20')],
    ['page annual', visible.includes('$8,618.40')],
    ['no scientific notation', !visible.includes('E-') && !visible.includes('E+')],
  ];
  const simulatorFailed = simulatorChecks.filter(([, ok]) => !ok).map(([name]) => name);
  results.push({ name: 'Chicken Wings simulator', status: simulatorFailed.length ? 'fail' : 'pass', failed: simulatorFailed, sent, api: { current: simulateBody.current?.profit, projected: simulateBody.projected?.profit, change: simulateBody.change, monthly: simulateBody.monthly, annual: simulateBody.annual } });
  console.log(simulatorFailed.length ? 'FAIL' : 'PASS', 'Chicken Wings simulator', simulatorFailed.join(', '));

  const wings = page.locator('div.rounded-xl').filter({ hasText: 'Chicken Wings · Door Dash' }).getByRole('button', { name: 'More Details' });
  if (!(await wings.count())) throw new Error('Chicken Wings recommendation was not on the page');
  await wings.first().click();
  const drawer = page.locator('.ant-drawer-body');
  await drawer.waitFor();
  const implemented = page.waitForResponse((res) => res.url().includes('/delivery-intelligence/recommendations/') && res.request().method() === 'POST' && !res.url().includes('/track/'));
  await drawer.getByRole('button', { name: 'Mark as Implemented' }).click();
  const implementResponse = await implemented;
  const implementText = await implementResponse.text();
  if (!implementResponse.ok()) throw new Error(`Implement ${implementResponse.status()} ${implementText.slice(0, 300)}`);
  const implementBody = JSON.parse(implementText);
  await drawer.getByRole('button', { name: 'Track Results' }).waitFor();
  if (await drawer.getByRole('button', { name: 'Track Results' }).isDisabled()) throw new Error('Track Results stayed disabled');
  const tracked = page.waitForResponse((res) => res.url().includes('/track/') && res.request().method() === 'POST');
  await drawer.getByRole('button', { name: 'Track Results' }).click();
  const trackResponse = await tracked;
  const trackBody = await trackResponse.json();
  if (!trackResponse.ok()) throw new Error(`Track ${trackResponse.status()}`);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByText('Your Delivery Scorecard').waitFor();
  await page.locator('div.rounded-xl').filter({ hasText: 'Chicken Wings · Door Dash' }).getByRole('button', { name: 'More Details' }).first().click();
  const again = page.locator('.ant-drawer-body');
  await again.waitFor();
  const againText = await again.innerText();
  const trackEnabled = !(await again.getByRole('button', { name: 'Track Results' }).isDisabled());
  const persisted = trackEnabled && againText.includes('not verified yet') && againText.includes('Realized savings stay empty');
  results.push({
    name: 'Mark as Implemented and Track Results persist',
    status: implementResponse.ok() && trackResponse.ok() && persisted ? 'pass' : 'fail',
    implementStatus: implementResponse.status(),
    implementId: implementBody.id,
    trackStatus: trackResponse.status(),
    realized: trackBody.realized_improvement_per_order,
    statusAfterTrack: trackBody.result_status,
    persisted,
  });
  console.log(persisted ? 'PASS' : 'FAIL', 'Mark as Implemented and Track Results persist', JSON.stringify(results.at(-1)));
} catch (error) {
  results.push({ name: 'Browser session', status: 'fail', error: error.message, url: page.url() });
  console.log('FAIL', error.message);
  await page.screenshot({ path: '/tmp/di-qa/evidence/p0-after-fix.png', fullPage: true }).catch(() => {});
} finally {
  await browser.close();
  seedCall('restore');
}

const failed = results.filter((row) => row.status !== 'pass');
console.log(JSON.stringify(results, null, 2));
process.exit(failed.length ? 1 : 0);
