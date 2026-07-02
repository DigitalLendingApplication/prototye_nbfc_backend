import { Client } from "../models/Client";

export async function generateClientCode(): Promise<string> {
  const last = await Client.findOne()
    .sort({ clientCode: -1 })
    .select("clientCode")
    .lean();

  let next = 1;
  if (last?.clientCode) {
    const match = last.clientCode.match(/CLT-(\d+)/);
    if (match) next = parseInt(match[1], 10) + 1;
  }

  return `CLT-${String(next).padStart(5, "0")}`;
}
