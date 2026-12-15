import { Injectable, Optional } from '@nestjs/common';
import { existsSync, readFileSync } from 'fs';
import { join, resolve } from 'path';
import { AuthenticatedUser, Role } from './auth.types';
import { FamilyStorageService } from './family-storage.service';
import { SecurityMonitorService } from './security-monitor.service';

export interface EventRecord {
  event?: string;
  at?: string;
  result?: string;
  subject?: string;
  userId?: string;
  actorId?: string;
  ipAddress?: string;
  name?: string;
  fileId?: string;
}

@Injectable()
export class NotificationsService {
  private readonly root = resolve(process.env.MYNAS_DATA_ROOT ?? join(process.cwd(), 'data'));
  private readonly systemRoot = join(this.root, '.nas-system');

  constructor(
    private readonly familyStorage: FamilyStorageService,
    @Optional() private readonly securityMonitor?: SecurityMonitorService,
  ) {}

  securitySummary() {
    const events = this.readEvents();
    const failedLogins = events.filter((event) => event.event === 'auth.login_failed').slice(-20).reverse();
    const alerts = this.securityMonitor
      ? this.securityMonitor.collectAllAlerts().slice(0, 60)
      : [
          ...failedLogins.map((event) => ({ severity: 'warning', title: 'Failed sign-in attempt', detail: event.subject ?? 'Unknown account', at: event.at })),
          ...this.quotaWarnings(),
        ];
    return {
      recentLogins: events.filter((event) => event.event === 'auth.login_succeeded').slice(-20).reverse(),
      failedLogins,
      storageEvents: events.filter((event) => event.event?.startsWith('storage.')).slice(-20).reverse(),
      shareActivity: events.filter((event) => event.event?.includes('share')).slice(-20).reverse(),
      alerts,
    };
  }

  /**
   * Privacy-scoped notifications (Closes Audit V-03):
   * - ADMIN receives full appliance security & health alerts.
   * - FAMILY_USER receives ONLY their own personal quota warning (never other members' names or login logs!).
   * - TEMPORARY_USER receives only their own expiry notice if applicable (never any family/system info!).
   */
  notificationsForUser(actor: AuthenticatedUser) {
    if (actor.role === Role.ADMIN) {
      return this.securitySummary().alerts;
    }
    if (actor.role === Role.TEMPORARY_USER) {
      if (actor.expiresAt) {
        return [{
          severity: 'info',
          title: 'Temporary Guest Access',
          detail: `Your shared folder access expires at ${actor.expiresAt}.`,
          at: new Date().toISOString(),
        }];
      }
      return [];
    }
    // Permanent family member: only their own quota warning
    const usage = this.familyStorage.usage(actor.id);
    if (usage.quotaBytes !== null && usage.remainingBytes !== null && usage.quotaBytes > 0 && usage.remainingBytes / usage.quotaBytes <= 0.1) {
      return [{
        severity: 'warning',
        title: 'Your storage quota is nearly full',
        detail: `You have ${usage.remainingBytes} bytes remaining in your personal quota.`,
        at: new Date().toISOString(),
      }];
    }
    return [];
  }

  private quotaWarnings() {
    return this.familyStorage.familySummary().users
      .filter(({ usage }) => usage.quotaBytes !== null && usage.remainingBytes !== null && usage.quotaBytes > 0 && usage.remainingBytes / usage.quotaBytes <= 0.1)
      .map(({ user, usage }) => ({ severity: 'warning', title: 'Quota nearly full', detail: `${user.displayName} has ${usage.remainingBytes} bytes remaining`, at: new Date().toISOString() }));
  }

  private readEvents() {
    const paths = [join(this.root, '.mynas-auth-audit.jsonl'), join(this.root, '.mynas-audit.jsonl'), join(this.systemRoot, 'storage-security-audit.jsonl')];
    return paths.flatMap((path) => !existsSync(path) ? [] : readFileSync(path, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line) as EventRecord));
  }
}
