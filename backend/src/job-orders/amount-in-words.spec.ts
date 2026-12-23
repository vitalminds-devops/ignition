import { expect, it } from 'vitest';
import { amountInWords } from './amount-in-words.js';

it.each([
  ['0.00', 'Zero pesos only'],
  ['1.00', 'One peso only'],
  [
    '44960.50',
    'Forty-four thousand nine hundred sixty pesos and fifty centavos only',
  ],
  ['1000000.01', 'One million pesos and one centavo only'],
  [
    '999999999.99',
    'Nine hundred ninety-nine million nine hundred ninety-nine thousand nine hundred ninety-nine pesos and ninety-nine centavos only',
  ],
])('writes %s in words', (amount, words) => {
  expect(amountInWords(amount)).toBe(words);
});
