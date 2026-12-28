const ONES = [
  '',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen',
];
const TENS = [
  '',
  '',
  'twenty',
  'thirty',
  'forty',
  'fifty',
  'sixty',
  'seventy',
  'eighty',
  'ninety',
];
const SCALES = [
  [1_000_000_000, 'billion'],
  [1_000_000, 'million'],
  [1_000, 'thousand'],
  [1, ''],
] as const;

function underThousand(value: number): string {
  const hundreds = Math.floor(value / 100);
  const rest = value % 100;
  const tail =
    rest < 20
      ? ONES[rest]
      : TENS[Math.floor(rest / 10)] + (rest % 10 ? '-' + ONES[rest % 10] : '');
  return [hundreds ? ONES[hundreds] + ' hundred' : '', tail]
    .filter(Boolean)
    .join(' ');
}

function inWords(value: number): string {
  if (value === 0) return 'zero';
  return SCALES.map(([scale, name]) => {
    const group = Math.floor(value / scale) % 1000;
    return group ? [underThousand(group), name].filter(Boolean).join(' ') : '';
  })
    .filter(Boolean)
    .join(' ');
}

/** Writes a fixed-2 peso amount such as `'44960.50'` in words, as on a voucher. */
export function amountInWords(amount: string): string {
  // shortcut: exact below 1 trillion pesos; move to BigInt if job order totals ever get near that.
  const [pesoDigits, centDigits = '00'] = amount.split('.');
  const pesos = Number(pesoDigits);
  const cents = Number(centDigits.padEnd(2, '0').slice(0, 2));
  const pesoPart = `${inWords(pesos)} ${pesos === 1 ? 'peso' : 'pesos'}`;
  const centPart = cents
    ? ` and ${inWords(cents)} ${cents === 1 ? 'centavo' : 'centavos'}`
    : '';
  const text = `${pesoPart}${centPart} only`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}
