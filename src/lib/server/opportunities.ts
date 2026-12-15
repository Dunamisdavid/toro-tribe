import 'server-only';
import { z } from 'zod';
import type { ApplicationStatus } from '@/generated/prisma/client';
import { db } from './db';
import { badRequest, conflict, forbidden, notFound } from './errors';
import { addIntegrity, addLedger, D, lockUser, type Tx } from './ledger';
import type { Viewer } from './session';

/*
  Opportunities: Academy courses, mentor sessions, hackathons and the Incubator.

  Rules
  - Academy: finishing the last lesson pays the course reward (COURSE_REWARD) and adds its
    Integrity boost, once per member. A finished course can't be dropped or redone.
  - Mentors: one booked session per mentor per member, and never more bookings than slots.
  - Hackathons: one team per member per hackathon; team size must fit the hackathon's range.
  - Incubator (Cohort 2): apply → an admin accepts or rejects → milestones are submitted in
    order (M1, M2, M3) → an admin verifies each one, which pays the grant (MILESTONE_GRANT)
    and adds +4 Integrity.
  In phase 2 rewards and grants are credited from the community pool; in phase 3 they are
  paid from the ToroNet treasury wallet.
*/
const COHORT = 2;
const MILESTONES = [
  { position: 1, label: 'Prototype', amount: 500 },
  { position: 2, label: 'Beta', amount: 750 },
  { position: 3, label: 'Launch', amount: 1250 },
];
const INTEGRITY_PER_MILESTONE = 4;
const STATUS: Record<ApplicationStatus, 'pending' | 'accepted' | 'rejected' | 'none'> = {
  PENDING: 'pending', APPROVED: 'accepted', REJECTED: 'rejected', WITHDRAWN: 'none',
};

// ───────────────────────── read: everything the page needs ─────────────────────────

export async function getOpportunities(viewer: Viewer | null) {
  const uid = viewer?.id ?? '';
  const [courses, mentors, hacks, app] = await Promise.all([
    db.course.findMany({ orderBy: { id: 'asc' }, include: { enrollments: { where: { userId: uid } } } }),
    db.mentor.findMany({
      orderBy: { id: 'asc' },
      include: { bookings: { where: { status: 'BOOKED' }, select: { userId: true } } },
    }),
    db.hackathon.findMany({ orderBy: { id: 'asc' }, include: { teams: { where: { captainId: uid } } } }),
    viewer
      ? db.incubatorApplication.findUnique({
          where: { userId_cohort: { userId: viewer.id, cohort: COHORT } },
          include: { milestones: { orderBy: { position: 'asc' } } },
        })
      : null,
  ]);

  const admin = viewer?.role === 'ADMIN' ? await adminQueue() : null;

  return {
    courses: courses.map((c) => {
      const e = c.enrollments[0];
      return {
        id: c.id, title: c.title, level: c.level, minutes: c.minutes, reward: c.reward.toNumber(),
        integrityBoost: c.integrityBoost, hue: c.hue, lessons: c.lessons,
        enrolled: !!e, done: e?.lessonsDone ?? 0, completed: !!e?.completedAt,
      };
    }),
    mentors: mentors.map((m) => ({
      id: m.id, name: m.name, role: m.role, region: m.region, expertise: m.expertise, sessionDate: m.sessionDate,
      project: m.projectId, slotsLeft: Math.max(0, m.slots - m.bookings.length),
      booked: m.bookings.some((b) => b.userId === uid),
    })),
    hackathons: hacks.map((h) => ({
      id: h.id, title: h.title, dates: h.dates, place: h.place, prize: h.prize.toNumber(), teamSize: h.teamSize,
      description: h.description, hue: h.hue,
      team: h.teams[0] ? { name: h.teams[0].name, size: h.teams[0].size } : null,
    })),
    incubator: app && app.status !== 'WITHDRAWN'
      ? {
          status: STATUS[app.status], projectName: app.projectName, pitch: app.pitch, track: app.track,
          milestones: app.milestones.map((m) => ({ position: m.position, label: m.label, amount: m.amount.toNumber(), state: m.state.toLowerCase() as 'todo' | 'pending' | 'paid' })),
        }
      : { status: 'none' as const, projectName: '', pitch: '', track: '', milestones: MILESTONES.map((m) => ({ ...m, state: 'todo' as const })) },
    admin,
  };
}
export type OppDto = Awaited<ReturnType<typeof getOpportunities>>;

async function adminQueue() {
  const [apps, ms] = await Promise.all([
    db.incubatorApplication.findMany({
      where: { cohort: COHORT, status: 'PENDING' }, orderBy: { createdAt: 'asc' },
      include: { user: { select: { name: true, handle: true, integrity: true } } },
    }),
    db.milestone.findMany({
      where: { state: 'PENDING', application: { cohort: COHORT } }, orderBy: { submittedAt: 'asc' },
      include: { application: { select: { id: true, projectName: true, user: { select: { name: true } } } } },
    }),
  ]);
  return {
    applications: apps.map((a) => ({ id: a.id, projectName: a.projectName, pitch: a.pitch, track: a.track, member: a.user })),
    milestones: ms.map((m) => ({
      applicationId: m.application.id, position: m.position, label: m.label, amount: m.amount.toNumber(),
      projectName: m.application.projectName, member: m.application.user.name,
    })),
  };
}

// ───────────────────────── write: one function per action ─────────────────────────

const id = z.string().trim().min(1);
const schemas = {
  'course-enroll': z.object({ courseId: id }),
  'course-lesson': z.object({ courseId: id }),
  'course-drop': z.object({ courseId: id }),
  'mentor-book': z.object({ mentorId: id }),
  'mentor-cancel': z.object({ mentorId: id }),
  'hack-register': z.object({ hackathonId: id, name: z.string().trim().min(2, 'give your team a name').max(30), size: z.coerce.number().int().min(1).max(10) }),
  'hack-unregister': z.object({ hackathonId: id }),
  'incubator-apply': z.object({
    projectName: z.string().trim().min(2, 'give your project a name').max(40),
    pitch: z.string().trim().min(12, 'write a real one-liner (12+ characters)').max(160),
    track: z.enum(['Payments', 'Agri', 'Climate', 'Dev tools', 'Community']),
  }),
  'incubator-withdraw': z.object({}),
  'milestone-submit': z.object({ position: z.coerce.number().int().min(1).max(3) }),
  // admin only
  'incubator-decide': z.object({ applicationId: id, decision: z.enum(['accept', 'reject']) }),
  'milestone-verify': z.object({ applicationId: id, position: z.coerce.number().int().min(1).max(3) }),
} as const;
export type OppAction = keyof typeof schemas;
export const isOppAction = (a: string): a is OppAction => a in schemas;

export async function runOpportunity(viewer: Viewer, action: OppAction, raw: unknown) {
  const input = schemas[action].parse(raw) as Record<string, string & number>;
  await db.$transaction(async (tx) => {
    await lockUser(tx, viewer.id); // one opportunity action per member at a time
    await ACTIONS[action](tx, viewer, input);
  });
  return getOpportunities(viewer);
}

type Handler = (tx: Tx, v: Viewer, i: Record<string, string & number>) => Promise<void>;

const ACTIONS: Record<OppAction, Handler> = {
  async 'course-enroll'(tx, v, { courseId }) {
    if (!(await tx.course.findUnique({ where: { id: courseId }, select: { id: true } }))) throw notFound('Course not found.');
    await tx.enrollment.upsert({ where: { userId_courseId: { userId: v.id, courseId } }, create: { userId: v.id, courseId }, update: {} });
  },

  async 'course-lesson'(tx, v, { courseId }) {
    const e = await tx.enrollment.findUnique({ where: { userId_courseId: { userId: v.id, courseId } }, include: { course: true } });
    if (!e) throw conflict('Enroll in this course first.', 'not_enrolled');
    if (e.completedAt) throw conflict('You already finished this course.', 'completed');
    const done = e.lessonsDone + 1;
    const finished = done >= e.course.lessons.length;
    await tx.enrollment.update({
      where: { userId_courseId: { userId: v.id, courseId } },
      data: { lessonsDone: done, completedAt: finished ? new Date() : undefined },
    });
    if (finished) {
      await addLedger(tx, { userId: v.id, amount: e.course.reward, type: 'COURSE_REWARD', refType: 'Course', refId: courseId, note: e.course.title });
      await addIntegrity(tx, v.id, e.course.integrityBoost, 'COURSE_COMPLETED', courseId);
    }
  },

  async 'course-drop'(tx, v, { courseId }) {
    const e = await tx.enrollment.findUnique({ where: { userId_courseId: { userId: v.id, courseId } } });
    if (!e) return;
    if (e.completedAt) throw conflict('A finished course stays on your record.', 'completed');
    await tx.enrollment.delete({ where: { userId_courseId: { userId: v.id, courseId } } });
  },

  async 'mentor-book'(tx, v, { mentorId }) {
    await tx.$queryRaw`SELECT id FROM "Mentor" WHERE id = ${mentorId} FOR UPDATE`; // no overbooking
    const m = await tx.mentor.findUnique({ where: { id: mentorId }, include: { bookings: { where: { status: 'BOOKED' } } } });
    if (!m) throw notFound('Mentor not found.');
    if (m.bookings.some((b) => b.userId === v.id)) throw conflict('You already have a session booked with this mentor.', 'already_booked');
    if (m.bookings.length >= m.slots) throw conflict(`${m.name} has no slots left this round.`, 'full');
    await tx.mentorBooking.create({ data: { userId: v.id, mentorId } });
  },

  async 'mentor-cancel'(tx, v, { mentorId }) {
    await tx.mentorBooking.updateMany({ where: { userId: v.id, mentorId, status: 'BOOKED' }, data: { status: 'CANCELLED' } });
  },

  async 'hack-register'(tx, v, { hackathonId, name, size }) {
    const h = await tx.hackathon.findUnique({ where: { id: hackathonId } });
    if (!h) throw notFound('Hackathon not found.');
    const [lo, hi] = h.teamSize.split(/[–-]/).map((n) => parseInt(n, 10));
    if (lo && hi && (size < lo || size > hi)) throw badRequest(`Teams for ${h.title} have ${h.teamSize} members.`, 'team_size');
    const existing = await tx.hackathonTeam.findUnique({ where: { hackathonId_captainId: { hackathonId, captainId: v.id } } });
    if (existing) throw conflict(`You already registered ${existing.name} for this hackathon.`, 'already_registered');
    await tx.hackathonTeam.create({ data: { hackathonId, captainId: v.id, name, size } });
  },

  async 'hack-unregister'(tx, v, { hackathonId }) {
    await tx.hackathonTeam.deleteMany({ where: { hackathonId, captainId: v.id } });
  },

  async 'incubator-apply'(tx, v, { projectName, pitch, track }) {
    const key = { userId_cohort: { userId: v.id, cohort: COHORT } };
    const old = await tx.incubatorApplication.findUnique({ where: key });
    if (old && (old.status === 'PENDING' || old.status === 'APPROVED')) throw conflict('You already applied to this cohort.', 'already_applied');
    const app = old
      ? await tx.incubatorApplication.update({ where: key, data: { projectName, pitch, track, status: 'PENDING', decidedAt: null, createdAt: new Date() } })
      : await tx.incubatorApplication.create({ data: { userId: v.id, cohort: COHORT, projectName, pitch, track } });
    await tx.milestone.deleteMany({ where: { applicationId: app.id } });
    await tx.milestone.createMany({ data: MILESTONES.map((m) => ({ applicationId: app.id, ...m, amount: D(m.amount) })) });
  },

  async 'incubator-withdraw'(tx, v) {
    const key = { userId_cohort: { userId: v.id, cohort: COHORT } };
    const app = await tx.incubatorApplication.findUnique({ where: key });
    if (!app || app.status !== 'PENDING') throw conflict('Only an application still in review can be withdrawn.', 'not_pending');
    await tx.incubatorApplication.update({ where: key, data: { status: 'WITHDRAWN' } });
  },

  async 'milestone-submit'(tx, v, { position }) {
    const app = await tx.incubatorApplication.findUnique({
      where: { userId_cohort: { userId: v.id, cohort: COHORT } }, include: { milestones: { orderBy: { position: 'asc' } } },
    });
    if (!app || app.status !== 'APPROVED') throw forbidden('Milestones open once your application is accepted.', 'not_accepted');
    const m = app.milestones.find((x) => x.position === position);
    if (!m) throw notFound('Milestone not found.');
    if (m.state !== 'TODO') throw conflict(`Milestone ${position} is already ${m.state === 'PAID' ? 'paid' : 'being verified'}.`, 'not_todo');
    const prev = app.milestones.find((x) => x.position === position - 1);
    if (prev && prev.state !== 'PAID') throw conflict(`Finish milestone ${position - 1} first.`, 'out_of_order');
    await tx.milestone.update({ where: { id: m.id }, data: { state: 'PENDING', submittedAt: new Date() } });
  },

  async 'incubator-decide'(tx, v, { applicationId, decision }) {
    if (v.role !== 'ADMIN') throw forbidden('Only Toro Tribe admins can review applications.');
    const app = await tx.incubatorApplication.findUnique({ where: { id: applicationId } });
    if (!app) throw notFound('Application not found.');
    if (app.status !== 'PENDING') throw conflict('This application was already decided.', 'decided');
    await tx.incubatorApplication.update({ where: { id: applicationId }, data: { status: decision === 'accept' ? 'APPROVED' : 'REJECTED', decidedAt: new Date() } });
  },

  async 'milestone-verify'(tx, v, { applicationId, position }) {
    if (v.role !== 'ADMIN') throw forbidden('Only Toro Tribe admins can verify milestones.');
    const m = await tx.milestone.findUnique({ where: { applicationId_position: { applicationId, position } }, include: { application: true } });
    if (!m) throw notFound('Milestone not found.');
    if (m.state !== 'PENDING') throw conflict('This milestone isn’t waiting for verification.', 'not_pending');
    await tx.milestone.update({ where: { id: m.id }, data: { state: 'PAID', paidAt: new Date() } });
    await addLedger(tx, { userId: m.application.userId, amount: m.amount, type: 'MILESTONE_GRANT', refType: 'Milestone', refId: m.id, note: `${m.application.projectName} · ${m.label}` });
    await addIntegrity(tx, m.application.userId, INTEGRITY_PER_MILESTONE, 'MILESTONE_VERIFIED', m.id);
  },
};