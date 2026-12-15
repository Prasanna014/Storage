import { JwtService } from '@nestjs/jwt';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { AuthService } from './auth.service';

describe('AuthService password changes', () => {
  let dataRoot: string;
  let authService: AuthService;

  beforeEach(async () => {
    dataRoot = mkdtempSync(join(tmpdir(), 'mynas-auth-test-'));
    process.env.MYNAS_DATA_ROOT = dataRoot;
    process.env.MYNAS_INITIAL_ADMIN_USERNAME = 'test-admin';
    process.env.MYNAS_INITIAL_ADMIN_PASSWORD = 'InitialAdminPassword!';
    authService = new AuthService({ signAsync: jest.fn().mockResolvedValue('token') } as unknown as JwtService);
    await authService.onModuleInit();
  });

  afterEach(() => {
    rmSync(dataRoot, { recursive: true, force: true });
  });

  it('requires the current password and invalidates existing sessions after a change', async () => {
    const session = await authService.login('test-admin', 'InitialAdminPassword!', '127.0.0.1');

    await expect(authService.changePassword(session.user.id, 'incorrect-password', 'UpdatedAdminPassword!', '127.0.0.1'))
      .rejects.toThrow('Current password is incorrect');

    await authService.changePassword(session.user.id, 'InitialAdminPassword!', 'UpdatedAdminPassword!', '127.0.0.1');

    await expect(authService.authenticate({ sub: session.user.id, jti: 'previous-session', sv: 0 }))
      .rejects.toThrow('Session is invalid');
    await expect(authService.login('test-admin', 'InitialAdminPassword!', '127.0.0.1'))
      .rejects.toThrow('Invalid username or password');
    await expect(authService.login('test-admin', 'UpdatedAdminPassword!', '127.0.0.1'))
      .resolves.toMatchObject({ user: { id: session.user.id, username: 'test-admin' } });
  }, 15_000);
});