import { Request } from "express";

export function paramId(value: string | string[]): string {
  return Array.isArray(value) ? value[0] : value;
}

export function formatINR(amount: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);
}
