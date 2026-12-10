import bcrypt from 'bcryptjs';
import { User } from '../models/User.js';
import { signToken } from '../middleware/auth.js';
import { publicUser } from '../services/groupService.js';
import { loginSchema, parse, profileSchema, registerSchema } from '../validators/schemas.js';
import { conflict, unauthorized } from '../utils/errors.js';
import { ok } from '../utils/respond.js';

export async function register(req, res) {
  const { name, email, password } = parse(registerSchema, req.body);
  if (await User.exists({ email })) throw conflict('An account with this email already exists.');
  const user = await User.create({ name, email, passwordHash: await bcrypt.hash(password, 12) });
  ok(res, { token: signToken(user._id), user: publicUser(user) }, 201);
}

export async function login(req, res) {
  const { email, password } = parse(loginSchema, req.body);
  const user = await User.findOne({ email }).select('+passwordHash');
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) throw unauthorized('Email or password is incorrect.');
  ok(res, { token: signToken(user._id), user: publicUser(user) });
}

export const me = (req, res) => ok(res, { user: publicUser(req.user) });

export async function updateMe(req, res) {
  Object.assign(req.user, parse(profileSchema, req.body));
  await req.user.save();
  ok(res, { user: publicUser(req.user) });
}

export async function searchUsers(req, res) {
  const q = String(req.query.q || '').trim().slice(0, 60);
  if (q.length < 2) return ok(res, { users: [] });
  const safe = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const users = await User.find({
    _id: { $ne: req.user._id },
    $or: [{ name: new RegExp(safe, 'i') }, { email: new RegExp(`^${safe}`, 'i') }],
  }).limit(10);
  ok(res, { users: users.map(publicUser) });
}
