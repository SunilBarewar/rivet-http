import { Router, type Handler } from 'rivet';

const requireAdmin: Handler = (req, res, next) => {
  if (req.headers['x-admin-token'] !== 'secret') {
    res.status(401).json({ message: 'Admin token required' });
    return;
  }
  next();
};

const reportsRouter = new Router();

reportsRouter.get('/', (req, res) => {
  res.json({ reports: ['daily', 'weekly'] });
});

reportsRouter.get('/daily', (req, res) => {
  res.json({ report: 'daily', visits: 120 });
});

/*
  GET /admin              dashboard
  GET /admin/reports      list of reports
  GET /admin/reports/daily
*/
export const adminRouter = new Router();

adminRouter.addMiddleware(requireAdmin);

adminRouter.get('/', (req, res) => {
  res.json({ message: 'Admin dashboard' });
});

adminRouter.addRouter('/reports', reportsRouter);
