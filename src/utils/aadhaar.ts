export function maskAadhaar(aadhaar: string): string {
  const digits = aadhaar.replace(/\D/g, "");
  if (digits.length < 4) return "****";
  const visible = digits.slice(0, 4);
  const masked = "X".repeat(Math.max(0, digits.length - 4));
  return `${visible} ${masked.match(/.{1,4}/g)?.join(" ") ?? masked}`;
}
