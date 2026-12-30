// Mismo criterio que backend/middleware/moduleMiddleware.js (que es quien manda).
export const hasModule = (user, name) =>
  user?.role === 'admin' || user?.id === 'javier' || (user?.modules ?? ['finances']).includes(name);
