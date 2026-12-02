import assert from 'node:assert/strict';
import test from 'node:test';
import {
  generateProductBarcode,
  generateUniqueProductBarcode,
  isValidProductBarcode,
} from '../lib/barcode-utils.ts';

test('accepts only 4 or 5 numeric digits and preserves leading zeroes', () => {
  assert.equal(isValidProductBarcode('0123'), true);
  assert.equal(isValidProductBarcode('00125'), true);
  assert.equal(isValidProductBarcode('123'), false);
  assert.equal(isValidProductBarcode('123456'), false);
  assert.equal(isValidProductBarcode('01a3'), false);
});

test('generates 4 and 5 digit strings without losing leading zeroes', () => {
  const fourDigitRandom = [0.2, 0, 0.1, 0.2, 0.3];
  const fiveDigitRandom = [0.8, 0, 0, 0.1, 0.2, 0.5];

  assert.equal(generateProductBarcode(() => fourDigitRandom.shift()), '0123');
  assert.equal(generateProductBarcode(() => fiveDigitRandom.shift()), '00125');
});

test('retries unavailable barcode candidates before returning a unique one', async () => {
  const candidates = ['0012', '0012', '0013'];
  const checked = [];
  const result = await generateUniqueProductBarcode(
    async (barcode) => {
      checked.push(barcode);
      return barcode === '0013';
    },
    () => candidates.shift(),
    3
  );

  assert.equal(result, '0013');
  assert.deepEqual(checked, ['0012', '0012', '0013']);
});
