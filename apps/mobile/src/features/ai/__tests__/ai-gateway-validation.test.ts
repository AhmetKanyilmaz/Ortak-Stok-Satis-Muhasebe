import { type SupabaseClient } from '@supabase/supabase-js';

import {
  aiQuestionInputSchema,
  MAX_AI_QUESTION_LENGTH,
  parseAiAssistantResponse,
} from '@/features/ai/domain/entities';
import { buildLocalDeterministicReply } from '@/features/ai/domain/local-fallback';
import { SupabaseAiGateway } from '@/features/ai/infrastructure/supabase-ai-gateway';
import { DrizzleProductRepository } from '@/features/catalog/infrastructure/drizzle-product-repository';
import { DrizzleCustomerRepository } from '@/features/finance/infrastructure/drizzle-customer-repository';
import { DrizzleFinanceRepository } from '@/features/finance/infrastructure/drizzle-finance-repository';
import { DrizzleInventoryRepository } from '@/features/inventory/infrastructure/drizzle-inventory-repository';
import { DrizzlePosRepository } from '@/features/pos/infrastructure/drizzle-pos-repository';
import { DrizzleSupplierRepository } from '@/features/suppliers/infrastructure/drizzle-supplier-repository';
import { MILLI_PER_UNIT } from '@/shared/domain/quantity';
import { createInMemoryTestDatabase } from '@/shared/infrastructure/db/__tests__/node-sqlite-test-adapter';
import { runStartupMigrations } from '@/shared/infrastructure/db/migration-runner';
import { organizations } from '@/shared/infrastructure/db/schema';

describe('FT-08 AI Gateway Validation & Mock-Honesty', () => {
  const validOrgId = '01950000-0000-7000-8000-000000000801';

  it('validates question input length and organizationId UUID', () => {
    expect(
      aiQuestionInputSchema.safeParse({
        organizationId: 'not-a-uuid',
        question: 'Bugün ne kadar kazandım?',
      }).success,
    ).toBe(false);

    expect(
      aiQuestionInputSchema.safeParse({
        organizationId: validOrgId,
        question: '   ',
      }).success,
    ).toBe(false);

    expect(
      aiQuestionInputSchema.safeParse({
        organizationId: validOrgId,
        question: 'a'.repeat(MAX_AI_QUESTION_LENGTH + 1),
      }).success,
    ).toBe(false);

    expect(
      aiQuestionInputSchema.safeParse({
        organizationId: validOrgId,
        question: 'Bugün ne kadar kazandım?',
      }).success,
    ).toBe(true);
  });

  it('rejects malformed AI responses and preserves isMock honesty flag', () => {
    expect(() =>
      parseAiAssistantResponse({
        answer: '',
        toolsUsed: ['ai_get_sales_and_profit_summary'],
        dataSnapshot: {},
        provider: 'mock',
        isMock: true,
      }),
    ).toThrow('AI yanıt formatı doğrulanamadı.');

    expect(() =>
      parseAiAssistantResponse({
        answer: 'Merhaba',
        toolsUsed: ['unknown_tool'],
        dataSnapshot: {},
        provider: 'mock',
        isMock: true,
      }),
    ).toThrow('AI yanıt formatı doğrulanamadı.');

    const valid = parseAiAssistantResponse({
      answer: 'Bugün 1 satış gerçekleşti.',
      toolsUsed: ['ai_get_sales_and_profit_summary'],
      dataSnapshot: { ai_get_sales_and_profit_summary_daily: { sale_count: 1 } },
      provider: 'mock',
      isMock: true,
    });
    expect(valid.isMock).toBe(true);
    expect(valid.provider).toBe('mock');
  });

  it('requires active session and validates Edge Function responses via SupabaseAiGateway', async () => {
    const noSessionClient = {
      auth: {
        getSession: async () => ({ data: { session: null } }),
      },
    } as unknown as SupabaseClient;

    const gatewayNoSession = new SupabaseAiGateway(noSessionClient);
    await expect(
      gatewayNoSession.askQuestion({
        organizationId: validOrgId,
        question: 'Bugün ne kadar kazandım?',
      }),
    ).rejects.toThrow('aktif internet ve oturum');

    const validSessionClient = {
      auth: {
        getSession: async () => ({ data: { session: { access_token: 'test-jwt' } } }),
      },
      functions: {
        invoke: async () => ({
          data: {
            answer: 'Bugün toplam 3 satış ile 450,00 TL ciro elde edildi.',
            toolsUsed: ['ai_get_sales_and_profit_summary'],
            dataSnapshot: { ai_get_sales_and_profit_summary_daily: { sale_count: 3 } },
            provider: 'mock',
            isMock: true,
          },
          error: null,
        }),
      },
    } as unknown as SupabaseClient;

    const gateway = new SupabaseAiGateway(validSessionClient);
    const reply = await gateway.askQuestion({
      organizationId: validOrgId,
      question: 'Bugün ne kadar kazandım?',
    });
    expect(reply.isMock).toBe(true);
    expect(reply.toolsUsed).toEqual(['ai_get_sales_and_profit_summary']);
  });

  it('never exposes raw non-2xx English errors and falls back to local deterministic SQLite analytics', async () => {
    const { sqlite, db } = createInMemoryTestDatabase();
    const res = await runStartupMigrations({ sqlite, db });
    expect(res.status).toBe('ready');

    const nowMs = Date.now();
    db.insert(organizations)
      .values({
        id: validOrgId,
        name: 'Ortak Test Market',
        taxOffice: null,
        taxNumber: null,
        currency: 'TRY',
        timezone: 'Europe/Istanbul',
        createdAt: nowMs,
        updatedAt: nowMs,
      })
      .run();

    const clock = () => nowMs;
    const productRepository = new DrizzleProductRepository(db, clock);
    const inventoryRepository = new DrizzleInventoryRepository(db, clock);
    const posRepository = new DrizzlePosRepository(db, clock);
    const financeRepository = new DrizzleFinanceRepository(db, clock);
    const customerRepository = new DrizzleCustomerRepository(db, clock);
    const supplierRepository = new DrizzleSupplierRepository(db, clock);

    const tea = productRepository.create({
      organizationId: validOrgId,
      categoryId: null,
      name: 'Rize Çayı 500g',
      barcode: null,
      sku: 'CAY-500',
      purchasePriceMinor: 5000,
      salePriceMinor: 8500,
      vatRatePercent: 1,
      unit: 'piece',
      minStockMilli: 2000,
    });
    inventoryRepository.recordMovement({
      kind: 'stock_in',
      organizationId: validOrgId,
      productId: tea.id,
      quantityMilli: 10 * MILLI_PER_UNIT,
      unitCostMinor: 5000,
    });
    posRepository.completeSale({
      organizationId: validOrgId,
      lines: [
        {
          productId: tea.id,
          productName: tea.name,
          barcode: null,
          unit: tea.unit,
          vatRatePercent: tea.vatRatePercent,
          quantityMilli: 2 * MILLI_PER_UNIT,
          unitPriceMinor: 8500,
          lineDiscountMinor: 0,
        },
      ],
      cartDiscountMinor: 0,
      paymentMethod: 'cash',
      payments: [{ method: 'cash', amountMinor: 17000 }],
    });

    const failingEdgeClient = {
      auth: {
        getSession: async () => ({ data: { session: { access_token: 'test-jwt' } } }),
      },
      functions: {
        invoke: async () => ({
          data: null,
          error: {
            name: 'FunctionsHttpError',
            message: 'Edge Function returned a non-2xx status code',
            context: { status: 404 },
          },
        }),
      },
    } as unknown as SupabaseClient;

    // Without fallback: sanitized Turkish error, never raw "non-2xx"
    const noFallbackGateway = new SupabaseAiGateway(failingEdgeClient);
    await expect(
      noFallbackGateway.askQuestion({
        organizationId: validOrgId,
        question: 'Bu hafta hangi ürünler daha çok satıldı?',
      }),
    ).rejects.toThrow('Ortak Asistan sunucusuna şu anda ulaşılamıyor');

    // With local deterministic fallback: answers from local SQLite with honest flag
    const fallbackGateway = new SupabaseAiGateway(failingEdgeClient, (input) =>
      buildLocalDeterministicReply(input.organizationId, input.question, {
        financeRepository,
        customerRepository,
        productRepository,
        inventoryRepository,
        supplierRepository,
      }),
    );

    const topReply = await fallbackGateway.askQuestion({
      organizationId: validOrgId,
      question: 'Bu hafta hangi ürünler daha çok satıldı?',
    });
    expect(topReply.mode).toBe('local_fallback');
    expect(topReply.isLocalFallback).toBe(true);
    expect(topReply.answer).toContain('Rize Çayı 500g');
    expect(topReply.answer).toContain('170,00 ₺');

    const dailyReply = await fallbackGateway.askQuestion({
      organizationId: validOrgId,
      question: 'Bugün ne kadar kazandım?',
    });
    expect(dailyReply.isLocalFallback).toBe(true);
    expect(dailyReply.answer).toContain('170,00 ₺');
    expect(dailyReply.answer).toContain('70,00 ₺');
  });
});
