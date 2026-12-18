import type { Route } from '../router';
import { courseOf, MockError, ok, requireTeacher } from './util';
import { newId } from './classroom';

type Signal = { type: 'offer' | 'answer'; sdp: string };
type Viewer = { id: string; userId: string; offer: Signal; answer: Signal | null };
type Room = { id: string; hostId: string; title: string; expiresAt: number; viewers: Map<string, Viewer> };
const rooms = new Map<string, Room>();
const leaseMs = 15_000;

function activeRoom(cid: string) {
  const room = rooms.get(cid);
  if (room && room.expiresAt > Date.now()) return room;
  rooms.delete(cid);
  return null;
}

function liveRoom(cid: string, id: string) {
  const room = activeRoom(cid);
  if (!room || room.id !== id) throw new MockError(404, 'NOT_FOUND', '直播已结束');
  return room;
}

function signal(value: any, type: Signal['type']): Signal {
  if (value?.type !== type || typeof value.sdp !== 'string' || value.sdp.length > 100_000 || !value.sdp.startsWith('v=0')) {
    throw new MockError(422, 'VALIDATION_FAILED', '直播连接信息无效，请重试');
  }
  return { type, sdp: value.sdp };
}

export const liveRoutes: Route[] = [
  { method: 'GET', pattern: '/courses/:cid/live', handler: (ctx) => {
    const { cid, session } = courseOf(ctx);
    const room = activeRoom(cid);
    if (!room) return ok(null);
    const host = room.hostId === session.userId;
    return ok({
      id: room.id, title: room.title, host,
      viewers: [...room.viewers.values()].filter((viewer) => host || viewer.userId === session.userId)
        .map(({ id, offer, answer }) => ({ id, offer: host ? offer : null, answer }))
    });
  }},
  { method: 'POST', pattern: '/courses/:cid/live', handler: (ctx) => {
    requireTeacher(ctx);
    const { cid, session } = courseOf(ctx);
    if (activeRoom(cid)) throw new MockError(409, 'LIVE_IN_PROGRESS', '本课程已有进行中的直播');
    const id = newId('LIVE');
    rooms.set(cid, {
      id, hostId: session.userId, title: String(ctx.body?.title ?? '').trim().slice(0, 100) || '课程直播',
      expiresAt: Date.now() + leaseMs, viewers: new Map()
    });
    return ok({ id });
  }},
  { method: 'PUT', pattern: '/courses/:cid/live/:id', handler: (ctx) => {
    requireTeacher(ctx);
    const { cid, session } = courseOf(ctx);
    const room = liveRoom(cid, ctx.params.id);
    if (room.hostId !== session.userId) throw new MockError(403, 'FORBIDDEN', '仅直播发起人可以管理直播');
    room.expiresAt = Date.now() + leaseMs;
    return ok({ id: room.id });
  }},
  { method: 'DELETE', pattern: '/courses/:cid/live/:id', handler: (ctx) => {
    requireTeacher(ctx);
    const { cid, session } = courseOf(ctx);
    const room = liveRoom(cid, ctx.params.id);
    if (room.hostId !== session.userId) throw new MockError(403, 'FORBIDDEN', '仅直播发起人可以结束直播');
    rooms.delete(cid);
    return ok({ id: room.id });
  }},
  { method: 'POST', pattern: '/courses/:cid/live/:id/viewers', handler: (ctx) => {
    const { cid, session } = courseOf(ctx);
    const room = liveRoom(cid, ctx.params.id);
    if (room.hostId === session.userId) throw new MockError(422, 'VALIDATION_FAILED', '直播发起人可直接查看摄像头预览');
    const id = newId('VIEW');
    room.viewers.set(session.userId, { id, userId: session.userId, offer: signal(ctx.body, 'offer'), answer: null });
    return ok({ id });
  }},
  { method: 'PUT', pattern: '/courses/:cid/live/:id/viewers/:vid', handler: (ctx) => {
    requireTeacher(ctx);
    const { cid, session } = courseOf(ctx);
    const room = liveRoom(cid, ctx.params.id);
    if (room.hostId !== session.userId) throw new MockError(403, 'FORBIDDEN', '仅直播发起人可以连接观众');
    const viewer = [...room.viewers.values()].find((item) => item.id === ctx.params.vid);
    if (!viewer) throw new MockError(404, 'NOT_FOUND', '观众连接已更新');
    viewer.answer = signal(ctx.body, 'answer');
    return ok({ id: viewer.id });
  }}
];
