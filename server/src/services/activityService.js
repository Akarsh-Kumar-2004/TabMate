import { Activity } from '../models/Activity.js';

export const logActivity = (groupId, actorId, action, entityType, entityId, metadata = {}) =>
  Activity.create({ groupId, actorId, action, entityType, entityId, metadata });
