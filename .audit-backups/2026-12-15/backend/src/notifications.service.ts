import { Injectable } from '@nestjs/common';
import { existsSync, readFileSync } from 'fs';
import { join, resolve } from 'path';
import { FamilyStorageService } from './family-storage.service';

export interface EventRecord { event?: string; at?: string; result?: string; subject?: string; userId?: string; actorId?: string; name?: string; fileId?: string; }

@Injectable()
export class NotificationsService {
  private readonly root = resolve(process.env.MYNAS_DATA_ROOT ?? join(process.cwd(), 'data'));
  private readonly systemRoot = join(this.root, '.nas-system');

  constructor(private readonly familyStorage: FamilyStorageService) {}

  securitySummary() {
    const events = this.readEvents();
    const failedLogins = events.filter((event) => event.event === 'auth.login_failed').slice(-20).reverse();
    const alerts = [...failedLogins.map((event) => ({ severity: 'warning', title: 'Failed sign-in attempt', detail: event.subject ?? 'Unknown account', at: event.at })), ...this.quotaWarnings()];
    return {
      recentLogins: events.filter((event) => event.event === 'auth.login_succeeded').slice(-20).reverse(),
      failedLogins,
      storageEvents: events.filter((event) => event.event?.startsWith('storage.')).slice(-20).reverse(),
      shareActivity: events.filter((event) => event.event?.includes('share')).slice(-20).reverse(),
      alerts: alerts.slice(0, 50),
    };
  }

  notifications() {
    return this.securitySummary().alerts;
  }

  private quotaWarnings() {
    return this.familyStorage.familySummary().users.filter(({ usage }) => usage.quotaBytes !== null && usage.remainingBytes !== null && usage.remainingBytes / usage.quotaBytes <= 0.1)
      .map(({ user, usage }) => ({ severity: 'warning', title: 'Quota nearly full', detail: `${user.displayName} has ${usage.remainingBytes} bytes remaining`, at: new Date().toISOString() }));
  }

  private readEvents() {
    const paths = [join(this.root, '.mynas-auth-audit.jsonl'), join(this.root, '.mynas-audit.jsonl'), join(this.systemRoot, 'storage-security-audit.jsonl')];
    return paths.flatMap((path) => !existsSync(path) ? [] : readFileSync(path, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line) as EventRecord));
  }
}