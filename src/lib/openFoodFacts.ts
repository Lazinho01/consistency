import type { IngredientUnit, OpenFoodFactsProduct } from '../types/database';

interface OffApiResponse {
  status: number;
  product?: {
    product_name?: string;
    product_name_sr?: string;
    product_name_en?: string;
    generic_name?: string;
    brands?: string;
    quantity?: string;
    nutriments?: Record<string, number | string | undefined>;
  };
}

function toNum(val: unknown): number {
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 10) / 10 : 0;
}

function detectUnit(quantity?: string): IngredientUnit {
  if (!quantity) return 'g';
  const lower = quantity.toLowerCase();
  if (/\b(ml|l|cl|dl)\b/.test(lower) || /\d\s*(ml|l)\b/.test(lower)) {
    return 'ml';
  }
  return 'g';
}

export async function lookupBarcodeOpenFoodFacts(
  rawBarcode: string
): Promise<OpenFoodFactsProduct | null> {
  const barcode = rawBarcode.trim().replace(/\s+/g, '');
  if (!barcode) return null;

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 9000);

  try {
    const res = await fetch(
      `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json?fields=product_name,product_name_sr,product_name_en,generic_name,brands,quantity,nutriments`,
      {
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
        },
      }
    );

    if (!res.ok) return null;
    const data = (await res.json()) as OffApiResponse;
    if (data.status !== 1 || !data.product) return null;

    const p = data.product;
    const n = p.nutriments ?? {};

    const name =
      p.product_name_sr?.trim() ||
      p.product_name?.trim() ||
      p.product_name_en?.trim() ||
      p.generic_name?.trim() ||
      '';

    if (!name) return null;

    let kcal = toNum(n['energy-kcal_100g']);
    if (kcal === 0 && n['energy-kj_100g']) {
      kcal = Math.round((toNum(n['energy-kj_100g']) / 4.184) * 10) / 10;
    }

    return {
      barcode,
      name,
      brand: p.brands?.split(',')[0]?.trim() || null,
      kcal_per_100g: kcal,
      protein_per_100g: toNum(n['proteins_100g']),
      carbs_per_100g: toNum(n['carbohydrates_100g']),
      fat_per_100g: toNum(n['fat_100g']),
      unit: detectUnit(p.quantity),
    };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeoutId);
  }
}
