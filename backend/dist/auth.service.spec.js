"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const fs_1 = require("fs");
const os_1 = require("os");
const path_1 = require("path");
const auth_service_1 = require("./auth.service");
describe('AuthService password changes', () => {
    let dataRoot;
    let authService;
    beforeEach(async () => {
        dataRoot = (0, fs_1.mkdtempSync)((0, path_1.join)((0, os_1.tmpdir)(), 'mynas-auth-test-'));
        process.env.MYNAS_DATA_ROOT = dataRoot;
        process.env.MYNAS_INITIAL_ADMIN_USERNAME = 'test-admin';
        process.env.MYNAS_INITIAL_ADMIN_PASSWORD = 'InitialAdminPassword!';
        authService = new auth_service_1.AuthService({ signAsync: jest.fn().mockResolvedValue('token') });
        await authService.onModuleInit();
    });
    afterEach(() => {
        (0, fs_1.rmSync)(dataRoot, { recursive: true, force: true });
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
//# sourceMappingURL=auth.service.spec.js.map