import { errorResponse } from '../utils/response.js';

/**
 * Role-based authorization middleware
 * @param  {...string} roles Allowed roles, e.g. 'ADMIN', 'SCANNER'
 */
export const authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return errorResponse(res, 'Unauthenticated user', 401);
    }

    const allowedRoles = roles.includes('ADMIN') && !roles.includes('SUPER_ADMIN')
      ? [...roles, 'SUPER_ADMIN']
      : roles;

    if (!allowedRoles.includes(req.user.role)) {
      return errorResponse(
        res,
        `Access denied. Role '${req.user.role}' is not authorized to access this resource. Required: ${allowedRoles.join(', ')}`,
        403
      );
    }

    next();
  };
};
