import { Injectable, Optional } from '@nestjs/common';
import { createHash } from 'crypto';
import { existsSync, mkdirSync, readFileSync } from 'fs';
import { join, resolve } from 'path';
import { AuthenticatedUser, Role } from './auth.types';
import { durableWriteJson } from './durable-fs';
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

export interface UserNotificationItem {
  id: string;
  severity: string;
  category?: string;
  title: string;
  detail: string;
  at: string;
  read: boolean;
}

interface UserNotificationState {
  readIds: string[];
  dismissedIds: string[];
}

type NotificationStateStore = Record<string, UserNotificationState>;

@Injectable()
export class NotificationsService {
  private readonly root = resolve(process.env.MYNAS_DATA_ROOT ?? join(process.cwd(), 'data'));
  private readonly systemRoot = join(this.root, '.nas-system');
  private readonly statePath = join(this.systemRoot, 'notification-state.json');

  constructor(
    private readonly familyStorage: FamilyStorageService,
    @Optional() private readonly securityMonitor?: SecurityMonitorService,
  ) {
    mkdirSync(this.systemRoot, { recursive: true, mode: 0o700 });
    if (!existsSync(this.statePath)) durableWriteJson(this.statePath, {}, 0o600);
  }

  securitySummary() {
    const events = this.readEvents();
    const failedLogins = events.filter((event) => event.event === 'auth.login_failed').slice(-20).reverse();
    const alerts = this.securityMonitor
      ? this.securityMonitor.collectAllAlerts().slice(0, 60)
      : [
          ...failedLogins.map((event) => ({ severity: 'warning', category: 'failed_login', title: 'Failed sign-in attempt', detail: event.subject ?? 'Unknown account', at: event.at ?? new Date().toISOString() })),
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
   * Privacy-scoped notifications (Closes Audit V-03) with persistent per-user read & dismissed state.
   */
  notificationsForUser(actor: AuthenticatedUser): UserNotificationItem[] {
    const raw = this.rawNotificationsForUser(actor);
    const state = this.getUserState(actor.id);
    const readSet = new Set(state.readIds);
    const dismissedSet = new Set(state.dismissedIds);

    return raw
      .map((item) => {
        const id = this.stableNotificationId(item);
        return {
          id,
          severity: item.severity || 'info',
          category: item.category || 'system',
          title: item.title,
          detail: item.detail,
          at: item.at || new Date().toISOString(),
          read: readSet.has(id),
        };
      })
      .filter((item) => !dismissedSet.has(item.id));
  }

  markRead(actor: AuthenticatedUser, input: { id?: string; all?: boolean }) {
    const store = this.readStateStore();
    const state = store[actor.id] ?? { readIds: [], dismissedIds: [] };
    const readSet = new Set(state.readIds);

    if (input.all) {
      for (const item of this.notificationsForUser(actor)) {
        readSet.add(item.id);
      }
    } else if (input.id) {
      readSet.add(input.id);
    }

    store[actor.id] = {
      readIds: [...readSet].slice(-500),
      dismissedIds: state.dismissedIds.slice(-500),
    };
    durableWriteJson(this.statePath, store, 0o600);
    return { updated: true, unreadCount: this.notificationsForUser(actor).filter((n) => !n.read).length };
  }

  dismissOne(actor: AuthenticatedUser, id: string) {
    const store = this.readStateStore();
    const state = store[actor.id] ?? { readIds: [], dismissedIds: [] };
    const dismissedSet = new Set(state.dismissedIds);
    dismissedSet.add(id);

    store[actor.id] = {
      readIds: state.readIds.filter((r) => r !== id).slice(-500),
      dismissedIds: [...dismissedSet].slice(-500),
    };
    durableWriteJson(this.statePath, store, 0o600);
    return { removed: true, id };
  }

  clearNotifications(actor: AuthenticatedUser, mode: 'read' | 'all') {
    const visible = this.notificationsForUser(actor);
    const store = this.readStateStore();
    const state = store[actor.id] ?? { readIds: [], dismissedIds: [] };
    const dismissedSet = new Set(state.dismissedIds);
    let removedCount = 0;

    for (const item of visible) {
      if (mode === 'all' || item.read) {
        dismissedSet.add(item.id);
        removedCount += 1;
      }
    }

    store[actor.id] = {
      readIds: state.readIds.filter((r) => !dismissedSet.has(r)).slice(-500),
      dismissedIds: [...dismissedSet].slice(-500),
    };
    durableWriteJson(this.statePath, store, 0o600);
    return { cleared: true, mode, removedCount };
  }

  private rawNotificationsForUser(actor: AuthenticatedUser): Array<{ severity: string; category?: string; title: string; detail: string; at?: string }> {
    if (actor.role === Role.ADMIN) {
      return this.securitySummary().alerts;
    }
    if (actor.role === Role.TEMPORARY_USER) {
      if (actor.expiresAt) {
        return [{
          severity: 'info',
          category: 'user_lifecycle',
          title: 'Temporary Guest Access',
          detail: `Your shared folder access expires at ${actor.expiresAt}.`,
          at: new Date().toISOString(),
        }];
      }
      return [];
    }
    const usage = this.familyStorage.usage(actor.id);
    if (usage.quotaBytes !== null && usage.remainingBytes !== null && usage.quotaBytes > 0 && usage.remainingBytes / usage.quotaBytes <= 0.1) {
      return [{
        severity: 'warning',
        category: 'quota',
        title: 'Your storage quota is nearly full',
        detail: `You have ${usage.remainingBytes} bytes remaining in your personal quota.`,
        at: new Date().toISOString(),
      }];
    }
    return [];
  }

  private stableNotificationId(item: { severity: string; category?: string; title: string; detail: string }): string {
    return createHash('sha256')
      .update(`${item.severity}|${item.category ?? ''}|${item.title}|${item.detail}`, 'utf8')
      .digest('hex')
      .slice(0, 20);
  }

  private getUserState(userId: string): UserNotificationState {
    const store = this.readStateStore();
    return store[userId] ?? { readIds: [], dismissedIds: [] };
  }

  private readStateStore(): NotificationStateStore {
    if (!existsSync(this.statePath)) return {};
    try {
      return JSON.parse(readFileSync(this.statePath, 'utf8')) as NotificationStateStore;
    } catch {
      return {};
    }
  }

  private quotaWarnings() {
    return this.familyStorage.familySummary().users
      .filter(({ usage }) => usage.quotaBytes !== null && usage.remainingBytes !== null && usage.quotaBytes > 0 && usage.remainingBytes / usage.quotaBytes <= 0.1)
      .map(({ user, usage }) => ({ severity: 'warning', category: 'quota', title: 'Quota nearly full', detail: `${user.displayName} has ${usage.remainingBytes} bytes remaining`, at: new Date().toISOString() }));
  }

  private readEvents() {
    const paths = [join(this.root, '.mynas-auth-audit.jsonl'), join(this.root, '.mynas-audit.jsonl'), join(this.systemRoot, 'storage-security-audit.jsonl')];
    return paths.flatMap((path) => !existsSync(path) ? [] : readFileSync(path, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line) as EventRecord));
  }
}
