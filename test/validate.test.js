import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseContractInput } from '../src/core/validate.js';
import { doc, textNode, mentionNode, docFromPlainText } from '../src/core/adf.js';

const good = {
  vendor: ' Northwind Analytics ', product: 'Insights Pro', annualCost: '12000.50',
  currency: 'usd', termEndDate: '2027-09-30', noticePeriodDays: '60', autoRenew: 'true',
  renewalTermMonths: 12,
};

test('parseContractInput coerces and normalises a valid contract', () => {
  const r = parseContractInput(good);
  assert.equal(r.ok, true);
  assert.equal(r.value.vendor, 'Northwind Analytics');
  assert.equal(r.value.annualCost, 12000.5);
  assert.equal(r.value.currency, 'USD');
  assert.equal(r.value.noticePeriodDays, 60);
  assert.equal(r.value.autoRenew, true);
});

test('parseContractInput applies defaults for optional fields', () => {
  const r = parseContractInput({ vendor: 'A', product: 'B', annualCost: 1, termEndDate: '2027-01-31', noticePeriodDays: 0, autoRenew: false });
  assert.equal(r.ok, true);
  assert.equal(r.value.currency, 'USD');
  assert.equal(r.value.renewalTermMonths, 12);
});

test('parseContractInput names the offending field on each kind of bad input', () => {
  const cases = [
    [{ ...good, vendor: '  ' }, /vendor/],
    [{ ...good, annualCost: 'abc' }, /annualCost/],
    [{ ...good, annualCost: -1 }, /annualCost/],
    [{ ...good, currency: 'DOLLARS' }, /currency/],
    [{ ...good, termEndDate: '2027-02-30' }, /termEndDate/],
    [{ ...good, noticePeriodDays: -5 }, /noticePeriodDays/],
    [{ ...good, noticePeriodDays: 2.5 }, /noticePeriodDays/],
    [{ ...good, autoRenew: 'maybe' }, /autoRenew/],
    [{ ...good, renewalTermMonths: 0 }, /renewalTermMonths/],
    [{ ...good, contractUrl: 'javascript:alert(1)' }, /contractUrl/],
  ];
  for (const [input, re] of cases) {
    const r = parseContractInput(input);
    assert.equal(r.ok, false);
    assert.match(r.error, re);
  }
});

test('parseContractInput caps text length and rejects odd money values', () => {
  assert.equal(parseContractInput({ ...good, vendor: 'x'.repeat(100) }).ok, true);
  assert.match(parseContractInput({ ...good, vendor: 'x'.repeat(101) }).error, /vendor/);
  assert.match(parseContractInput({ ...good, product: 'y'.repeat(101) }).error, /product/);
  for (const bad of ['0x10', '1e5', 'Infinity', 'NaN', '', ' ', '1,000', 1e21, Infinity, NaN, 1e12 + 1, null, true]) {
    assert.match(parseContractInput({ ...good, annualCost: bad }).error ?? 'accepted', /annualCost/, String(bad));
  }
  assert.equal(parseContractInput({ ...good, annualCost: 1e12 }).ok, true);
  assert.equal(parseContractInput({ ...good, annualCost: '0' }).ok, true);
});

test('ADF helpers build valid-looking Atlassian Document Format', () => {
  const d = doc([[textNode('Hello '), mentionNode('acct-1', '@Ana')]]);
  assert.equal(d.type, 'doc');
  assert.equal(d.version, 1);
  assert.deepEqual(d.content[0].content[1], { type: 'mention', attrs: { id: 'acct-1', text: '@Ana' } });
});

test('docFromPlainText keeps line breaks as paragraphs and never emits empty text nodes', () => {
  const d = docFromPlainText('Line one\n\nLine two\n');
  assert.equal(d.content.length, 2);
  assert.equal(d.content[0].content[0].text, 'Line one');
  assert.equal(d.content[1].content[0].text, 'Line two');
  const empty = docFromPlainText('');
  assert.equal(empty.content.length, 1); // ADF needs at least one block
});
