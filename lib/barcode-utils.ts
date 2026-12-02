export function isValidProductBarcode(value: string): boolean {
  return /^\d{4,5}$/.test(value);
}

export function generateProductBarcode(random: () => number = Math.random): string {
  const length = random() < 0.5 ? 4 : 5;
  return Array.from({ length }, () => Math.floor(random() * 10).toString()).join('');
}

export async function generateUniqueProductBarcode(
  isAvailable: (barcode: string) => Promise<boolean>,
  generate: () => string = generateProductBarcode,
  maxAttempts = 100
): Promise<string> {
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const barcode = generate();
    if (!isValidProductBarcode(barcode)) {
      throw new Error('Generated product barcodes must contain 4 or 5 numeric digits.');
    }
    if (await isAvailable(barcode)) return barcode;
  }

  throw new Error(`Could not find an available product barcode after ${maxAttempts} attempts.`);
}

export function getEAN13CheckDigit(body: string): string {
  if (!/^\d{12}$/.test(body)) {
    throw new Error('EAN-13 requires 12 numeric data digits');
  }

  const sum = Array.from(body).reduce(
    (total, digit, index) => total + Number(digit) * (index % 2 === 0 ? 1 : 3),
    0
  );
  return String((10 - (sum % 10)) % 10);
}

export function generateEAN13(): string {
  const body = `890${Array.from(
    { length: 9 },
    () => Math.floor(Math.random() * 10).toString()
  ).join('')}`;
  return body + getEAN13CheckDigit(body);
}
