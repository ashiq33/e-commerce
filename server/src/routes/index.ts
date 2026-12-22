import { Router } from 'express';
import accountRoutes from './account.routes';
import adminCatalog from './admin.catalog.routes';
import adminOps from './admin.ops.routes';
import adminSourcing from './admin.sourcing.routes';
import authRoutes from './auth.routes';
import publicRoutes from './public.routes';

const api = Router();
api.use(authRoutes);
api.use(publicRoutes);
api.use(accountRoutes);
api.use('/admin', adminCatalog);
api.use('/admin', adminOps);
api.use('/admin', adminSourcing);

export default api;
