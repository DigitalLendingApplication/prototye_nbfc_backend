const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

export function isValidPan(pan: string): boolean {
  return PAN_REGEX.test(pan.toUpperCase());
}

export function normalizePan(pan: string): string {
  return pan.toUpperCase().trim();
}
