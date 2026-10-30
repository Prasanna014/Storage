"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.Roles = exports.Public = exports.ROLES = exports.IS_PUBLIC = void 0;
const common_1 = require("@nestjs/common");
exports.IS_PUBLIC = 'isPublic';
exports.ROLES = 'roles';
const Public = () => (0, common_1.SetMetadata)(exports.IS_PUBLIC, true);
exports.Public = Public;
const Roles = (...roles) => (0, common_1.SetMetadata)(exports.ROLES, roles);
exports.Roles = Roles;
//# sourceMappingURL=auth.decorators.js.map