"use server";

import { listGoldObligations } from "./query";

export async function fetchGoldObligations(from?: string | null, to?: string | null) {
  return listGoldObligations(from, to);
}
