export function authorizeRoles(...allowedRoles) {
  return function authorize(request, response, next) {
    if (!request.auth) {
      return response.status(401).json({
        success: false,
        error: { message: 'Authentication is required or the token is invalid.' },
      });
    }
    if (!allowedRoles.includes(request.auth.role)) {
      return response.status(403).json({
        success: false,
        error: { message: 'Administrator access is required for this action.' },
      });
    }
    return next();
  };
}

export default authorizeRoles;
