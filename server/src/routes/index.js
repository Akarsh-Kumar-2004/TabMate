import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';
import { requireAuth } from '../middleware/auth.js';
import { upload } from '../middleware/upload.js';
import * as auth from '../controllers/authController.js';
import * as groups from '../controllers/groupController.js';
import * as expenses from '../controllers/expenseController.js';
import * as settlements from '../controllers/settlementController.js';
import * as receipts from '../controllers/receiptController.js';
import * as assistant from '../controllers/assistantController.js';

const limit = (max, minutes) =>
  rateLimit({
    windowMs: minutes * 60_000,
    limit: max,
    skip: () => env.isTest,
    handler: (_req, res) => res.status(429).json({ success: false, error: { message: 'Too many requests. Wait a few minutes and try again.' } }),
  });
const authLimit = limit(30, 15);
const aiLimit = limit(60, 5);

export const router = Router();

router.post('/auth/register', authLimit, auth.register);
router.post('/auth/login', authLimit, auth.login);

// Everything below needs a logged-in user. Group membership is checked in the handlers/services.
router.use(requireAuth);

router.get('/auth/me', auth.me);
router.patch('/auth/me', auth.updateMe);
router.get('/users/search', auth.searchUsers);

router.get('/dashboard', groups.myDashboard);
router.get('/notifications', groups.notifications);
router.get('/balances/me', groups.myBalances);

router.route('/groups').get(groups.list).post(groups.create);
router.route('/groups/:id').get(groups.show).patch(groups.update);
router.post('/groups/:id/members', groups.addMember);
router.delete('/groups/:id/members/:memberId', groups.removeMember);
router.get('/groups/:id/balances', groups.balances);
router.get('/groups/:id/activity', groups.activity);
router.get('/groups/:id/receipts', receipts.listForGroup);

router.route('/groups/:id/expenses').get(expenses.list).post(expenses.create);
router.post('/groups/:id/expenses/preview', expenses.preview);
router.route('/expenses/:id').get(expenses.show).patch(expenses.update).delete(expenses.remove);
router.post('/expenses/:id/items', expenses.addItem);
router.route('/expenses/:id/items/:itemId').patch(expenses.updateItem).delete(expenses.removeItem);
router.post('/expenses/:id/calculate-split', expenses.calculate);

router.get('/settlements', settlements.mine);
router.route('/groups/:id/settlements').get(settlements.list).post(settlements.create);
router.patch('/settlements/:id', settlements.update);

router.post('/receipts/scan', aiLimit, upload.single('receipt'), receipts.scan);
router.post('/receipts/attach', upload.single('receipt'), receipts.attach);
router.post('/receipts/assign-items', aiLimit, assistant.assignItems);
router.post('/receipts/confirm', receipts.confirm);
router.get('/receipts/:id/image', receipts.image);

router.get('/assistant/status', assistant.status);
router.post('/assistant/interpret', aiLimit, assistant.interpret);
router.post('/assistant/execute', assistant.execute);
