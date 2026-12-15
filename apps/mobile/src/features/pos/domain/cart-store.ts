import { createStore, type StoreApi } from 'zustand/vanilla';

import { type Product } from '@/features/catalog/domain/entities';
import { type MinorUnits } from '@/shared/domain/money';
import { addQuantity, type MilliQuantity, MILLI_PER_UNIT } from '@/shared/domain/quantity';

import { type CartTotals, computeCartTotals } from './calculations';
import { type CartLine } from './entities';

export interface CartState {
  readonly lines: readonly CartLine[];
  readonly cartDiscountMinor: MinorUnits;
  readonly totals: CartTotals;
}

export interface CartActions {
  addOrIncrementProduct(product: Product, incrementMilli?: MilliQuantity): void;
  setLineQuantity(productId: string, nextQuantityMilli: MilliQuantity): void;
  setLineDiscount(productId: string, discountMinor: MinorUnits): void;
  setCartDiscount(discountMinor: MinorUnits): void;
  clearCart(): void;
}

export type CartStoreState = CartState & CartActions;
export type CartStore = StoreApi<CartStoreState>;

function safeTotals(lines: readonly CartLine[], cartDiscountMinor: MinorUnits): CartTotals {
  try {
    return computeCartTotals(lines, cartDiscountMinor);
  } catch {
    return computeCartTotals(lines, 0);
  }
}

export function createCartStore(): CartStore {
  return createStore<CartStoreState>((set, get) => ({
    lines: [],
    cartDiscountMinor: 0,
    totals: computeCartTotals([], 0),

    addOrIncrementProduct(product, incrementMilli = MILLI_PER_UNIT) {
      if (incrementMilli <= 0) {
        return;
      }
      const state = get();
      const existingIndex = state.lines.findIndex((l) => l.productId === product.id);
      let nextLines: CartLine[];

      if (existingIndex >= 0) {
        nextLines = state.lines.map((line, index) =>
          index === existingIndex
            ? {
                ...line,
                quantityMilli: addQuantity(line.quantityMilli, incrementMilli),
              }
            : line,
        );
      } else {
        const newLine: CartLine = {
          productId: product.id,
          productName: product.name,
          barcode: product.barcode,
          unit: product.unit,
          vatRatePercent: product.vatRatePercent,
          quantityMilli: incrementMilli,
          unitPriceMinor: product.salePriceMinor,
          lineDiscountMinor: 0,
        };
        nextLines = [newLine, ...state.lines];
      }

      set({
        lines: nextLines,
        totals: safeTotals(nextLines, state.cartDiscountMinor),
      });
    },

    setLineQuantity(productId, nextQuantityMilli) {
      const state = get();
      const nextLines =
        nextQuantityMilli <= 0
          ? state.lines.filter((l) => l.productId !== productId)
          : state.lines.map((l) =>
              l.productId === productId ? { ...l, quantityMilli: nextQuantityMilli } : l,
            );

      set({
        lines: nextLines,
        totals: safeTotals(nextLines, state.cartDiscountMinor),
      });
    },

    setLineDiscount(productId, discountMinor) {
      const state = get();
      const cleanDiscount = Math.max(0, Math.trunc(discountMinor));
      const nextLines = state.lines.map((l) =>
        l.productId === productId ? { ...l, lineDiscountMinor: cleanDiscount } : l,
      );
      set({
        lines: nextLines,
        totals: safeTotals(nextLines, state.cartDiscountMinor),
      });
    },

    setCartDiscount(discountMinor) {
      const state = get();
      const cleanDiscount = Math.max(0, Math.trunc(discountMinor));
      set({
        cartDiscountMinor: cleanDiscount,
        totals: safeTotals(state.lines, cleanDiscount),
      });
    },

    clearCart() {
      set({
        lines: [],
        cartDiscountMinor: 0,
        totals: computeCartTotals([], 0),
      });
    },
  }));
}
