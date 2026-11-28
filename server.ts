import 'dotenv/config';
import express, {NextFunction, Request, Response} from 'express';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';
import {
  authenticateAdmin,
  authenticateEmployee,
  collectDailyEmi,
  createCustomer,
  createEmployee,
  getAuthStatus,
  getPublicEmployees,
  getVisibleCollections,
  getVisibleCustomers,
  performIdempotentSync,
  removeEmployee,
  setupInitialAdmin,
  signToken,
  TokenPayload,
  updateAdminCredentials,
  updateEmployee,
  verifyToken,
} from './server/store.ts';

interface AuthedRequest extends Request {
  user?: TokenPayload;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) {
    res.status(401).json({error: 'Authentication required'});
    return;
  }
  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({error: 'Invalid or expired session token'});
    return;
  }
  req.user = payload;
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.user || req.user.role !== 'ADMIN') {
    res.status(403).json({error: 'Admin privileges required'});
    return;
  }
  next();
}

function addDirectoryToZip(zip: JSZip, baseDir: string, currentDir: string) {
  const entries = fs.readdirSync(currentDir, {withFileTypes: true});
  for (const entry of entries) {
    const resolved = path.resolve(currentDir, entry.name);
    if (!resolved.startsWith(baseDir + path.sep)) continue;
    const relPath = path.relative(baseDir, resolved).replace(/\\/g, '/');
    if (entry.isDirectory()) {
      addDirectoryToZip(zip, baseDir, resolved);
    } else if (entry.isFile()) {
      zip.file(relPath, fs.readFileSync(resolved));
    }
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({limit: '2mb'}));

  app.get('/api/health', (_req, res) => {
    res.json({status: 'ok'});
  });

  app.get('/api/auth/status', (_req, res) => {
    res.json(getAuthStatus());
  });

  app.post('/api/auth/setup-admin', (req, res) => {
    try {
      const {loginId, name, password} = req.body ?? {};
      const admin = setupInitialAdmin(String(loginId || ''), String(name || ''), String(password || ''));
      const token = signToken({
        sub: 'admin-master',
        role: 'ADMIN',
        name: admin.name,
        loginId: admin.loginId,
        syncId: 'admin-master',
      });
      res.status(201).json({
        token,
        user: {
          id: 'admin-master',
          syncId: 'admin-master',
          role: 'ADMIN',
          loginId: admin.loginId,
          name: admin.name,
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Admin setup failed';
      res.status(400).json({error: msg});
    }
  });

  app.post('/api/auth/login', (req, res) => {
    const {role, loginId, password} = req.body ?? {};
    if (typeof loginId !== 'string' || typeof password !== 'string') {
      res.status(400).json({error: 'Login ID and password are required'});
      return;
    }

    const authResult =
      role === 'ADMIN'
        ? authenticateAdmin(loginId, password)
        : authenticateEmployee(loginId, password);

    if (!authResult.user) {
      res.status(401).json({error: authResult.reason || 'Invalid credentials or inactive account'});
      return;
    }

    const user = authResult.user;
    const token = signToken({
      sub: user.id,
      role: user.role,
      name: user.name,
      loginId: user.loginId,
      syncId: user.syncId,
    });

    res.json({token, user});
  });

  app.put('/api/admin/credentials', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    try {
      const body = req.body ?? {};
      const updatedUser = updateAdminCredentials({
        currentPassword: String(body.currentPassword || ''),
        newLoginId: String(body.newLoginId || ''),
        newName: String(body.newName || ''),
        newPassword: typeof body.newPassword === 'string' ? body.newPassword : undefined,
      });
      const newToken = signToken({
        sub: updatedUser.id,
        role: updatedUser.role,
        name: updatedUser.name,
        loginId: updatedUser.loginId,
        syncId: updatedUser.syncId,
      });
      res.json({token: newToken, user: updatedUser});
    } catch (err) {
      res.status(400).json({error: err instanceof Error ? err.message : 'Failed to update admin credentials'});
    }
  });

  app.get('/api/bootstrap', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!;
    res.json({
      employees: getPublicEmployees(user.role, user.sub),
      customers: getVisibleCustomers(user.role, user.sub),
      collections: getVisibleCollections(user.role, user.sub),
    });
  });

  app.post('/api/employees', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    try {
      const {fullName, loginId, mobileNumber, password} = req.body ?? {};
      const employee = createEmployee({
        fullName: String(fullName || ''),
        loginId: String(loginId || ''),
        mobileNumber: String(mobileNumber || ''),
        password: String(password || ''),
      });
      res.status(201).json({employee});
    } catch (err) {
      res.status(400).json({error: err instanceof Error ? err.message : 'Failed to create employee'});
    }
  });

  app.put('/api/employees/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    try {
      const {fullName, mobileNumber, isActive, password} = req.body ?? {};
      const employee = updateEmployee(req.params.id, {
        fullName: String(fullName || ''),
        mobileNumber: String(mobileNumber || ''),
        isActive: Boolean(isActive),
        password: typeof password === 'string' ? password : undefined,
      });
      res.json({employee});
    } catch (err) {
      res.status(400).json({error: err instanceof Error ? err.message : 'Failed to update employee'});
    }
  });

  app.delete('/api/employees/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    try {
      removeEmployee(req.params.id);
      res.json({ok: true});
    } catch (err) {
      res.status(400).json({error: err instanceof Error ? err.message : 'Failed to remove employee'});
    }
  });

  app.post('/api/customers', requireAuth, (req: AuthedRequest, res) => {
    try {
      const user = req.user!;
      const body = req.body ?? {};
      const customer = createCustomer(
        {
          syncId: typeof body.syncId === 'string' ? body.syncId : undefined,
          fullName: String(body.fullName || ''),
          mobileNumber: String(body.mobileNumber || ''),
          address: String(body.address || ''),
          loanAmount: Number(body.loanAmount),
          dailyEmiAmount: Number(body.dailyEmiAmount),
          loanStartDate: String(body.loanStartDate || ''),
          assignedEmployeeId: String(body.assignedEmployeeId || ''),
        },
        user.role,
        user.sub
      );
      res.status(201).json({customer});
    } catch (err) {
      res.status(400).json({error: err instanceof Error ? err.message : 'Failed to create customer'});
    }
  });

  app.post('/api/collections', requireAuth, (req: AuthedRequest, res) => {
    try {
      const user = req.user!;
      const body = req.body ?? {};
      const now = new Date();
      const today = typeof body.collectionDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.collectionDate)
        ? body.collectionDate
        : now.toISOString().slice(0, 10);
      const time = typeof body.collectionTime === 'string' && body.collectionTime.length > 0
        ? body.collectionTime
        : now.toTimeString().slice(0, 8);

      const rawAmount =
        body.amountCollected !== undefined && body.amountCollected !== null && body.amountCollected !== ''
          ? Number(body.amountCollected)
          : undefined;

      const result = collectDailyEmi({
        customerId: String(body.customerId || ''),
        collectionDate: today,
        collectionTime: time,
        customAmount: rawAmount,
        requesterRole: user.role,
        requesterId: user.sub,
        requesterName: user.name,
        requesterSyncId: user.syncId,
      });
      res.status(201).json(result);
    } catch (err) {
      const typedErr = err as Error & {existingReceipt?: unknown};
      if (typedErr.message === 'DUPLICATE_EMI_TODAY') {
        res.status(409).json({
          error: 'DUPLICATE_EMI_TODAY',
          existingReceipt: typedErr.existingReceipt,
        });
        return;
      }
      res.status(400).json({error: typedErr.message || 'Collection failed'});
    }
  });

  app.post('/api/sync', requireAuth, (req: AuthedRequest, res) => {
    try {
      const user = req.user!;
      const result = performIdempotentSync(req.body ?? {}, user.role, user.sub);
      res.json(result);
    } catch (err) {
      res.status(400).json({error: err instanceof Error ? err.message : 'Sync failed'});
    }
  });

  app.get('/api/download-android-project', async (_req, res) => {
    try {
      const androidDir = path.resolve(process.cwd(), 'android');
      if (!fs.existsSync(androidDir)) {
        res.status(404).json({error: 'Android project directory not found'});
        return;
      }
      const zip = new JSZip();
      addDirectoryToZip(zip, androidDir, androidDir);
      const buffer = await zip.generateAsync({type: 'nodebuffer', compression: 'DEFLATE'});
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="FAST_PURSE_Android_Kotlin.zip"');
      res.send(buffer);
    } catch {
      res.status(500).json({error: 'Failed to bundle Android project'});
    }
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: {server: httpServer},
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = 3000;
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`FAST PURSE server running on http://0.0.0.0:${port}`);
  });
}

startServer();
