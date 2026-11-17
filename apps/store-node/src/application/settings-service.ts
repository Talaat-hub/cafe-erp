import { CompanyProfile, DEFAULT_COMPANY_PROFILE } from '@cafe-erp/contracts/settings';
import type { StoreDb } from '../infrastructure/store-db.ts';
import type { Scope } from './auth-service.ts';

interface SettingsDoc {
  _id: string;
  storeId: string;
  storeProfile?: Record<string, unknown>;
  currency?: string;
  locale?: string;
  createdAt: string;
  createdBy: string;
  updatedAt?: string;
  updatedBy?: string;
  version: number;
}

/** Company profile (Phase 2.0): one settings document per store, created on first save. */
export class SettingsService {
  private readonly s: StoreDb;
  constructor(s: StoreDb) {
    this.s = s;
  }

  private get id() {
    return `settings:${this.s.storeId}`;
  }

  async get(): Promise<CompanyProfile> {
    const doc = await this.s.col<SettingsDoc>('settings').findOne({ storeId: this.s.storeId });
    const parsed = CompanyProfile.safeParse({
      ...DEFAULT_COMPANY_PROFILE,
      ...doc?.storeProfile,
      ...(doc?.currency === undefined ? {} : { currency: doc.currency }),
      ...(doc?.locale === undefined ? {} : { locale: doc.locale }),
    });
    return parsed.success ? parsed.data : DEFAULT_COMPANY_PROFILE;
  }

  async update(scope: Scope, p: CompanyProfile): Promise<CompanyProfile> {
    const at = this.s.now().toISOString();
    const { currency, locale, ...storeProfile } = p;
    await this.s.tx(async (session) => {
      await this.s.col<SettingsDoc>('settings').updateOne(
        { _id: this.id, storeId: this.s.storeId },
        {
          $set: { storeProfile, currency, locale, updatedAt: at, updatedBy: scope.userId },
          $setOnInsert: { createdAt: at, createdBy: scope.userId },
          $inc: { version: 1 },
        },
        { upsert: true, session },
      );
      await this.s.audit(session, scope.userId, 'settings.update', 'settings', this.id, {
        fields: Object.keys(p),
      });
    });
    return this.get();
  }
}
