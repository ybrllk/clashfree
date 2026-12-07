import { parseTimePeriod, parseWeekNumber } from '../bitmask.js';
import type { ClassMode, ComponentType, Course, DayIndex, SlotOption } from '../types.js';

interface DemoSlotSpec {
  type: ComponentType;
  group: string;
  slotNumber: string;
  mode: ClassMode;
  classSize: string;
  remark?: string;
  meetings: Array<{
    day: DayIndex;
    time: string;
    weeks: string;
    room: string;
  }>;
}

interface DemoCourseSpec {
  code: string;
  name: string;
  creditHours: number;
  slots: DemoSlotSpec[];
}

function buildDemoCourse(spec: DemoCourseSpec): Course {
  const byType = new Map<ComponentType, SlotOption[]>();
  for (const s of spec.slots) {
    const componentId = `${spec.code}:${s.type}`;
    const opt: SlotOption = {
      id: `${componentId}:${s.group}#${s.slotNumber}`,
      courseCode: spec.code,
      courseName: spec.name,
      componentId,
      type: s.type,
      group: s.group,
      slotNumber: s.slotNumber,
      classSize: s.classSize,
      mode: s.mode,
      remark: s.remark,
      meetings: s.meetings.map((m) => {
        const period = parseTimePeriod(m.time)!;
        const wk = parseWeekNumber(m.weeks);
        return {
          day: m.day,
          startSlot: period.startSlot,
          endSlot: period.endSlot,
          weekMask: wk.weekMask,
          weeksLabel: wk.weeksLabel,
          room: m.room,
        };
      }),
    };
    const arr = byType.get(s.type) ?? [];
    arr.push(opt);
    byType.set(s.type, arr);
  }

  const order: ComponentType[] = ['L', 'T', 'P', 'OTHER'];
  return {
    code: spec.code,
    name: spec.name,
    creditHours: spec.creditHours,
    source: 'demo',
    components: order
      .filter((t) => byType.has(t))
      .map((t) => ({
        id: `${spec.code}:${t}`,
        courseCode: spec.code,
        courseName: spec.name,
        type: t,
        options: byType.get(t)!,
      })),
  };
}

const DEMO_SPECS: DemoCourseSpec[] = [
  {
    code: 'UCCD2044',
    name: 'Object-Oriented Programming',
    creditHours: 4,
    slots: [
      {
        type: 'L',
        group: 'L1',
        slotNumber: '101',
        mode: 'physical',
        classSize: '120',
        meetings: [{ day: 0, time: '10:00 AM - 12:00 PM', weeks: '1-14', room: 'KB207' }],
      },
      {
        type: 'L',
        group: 'L2',
        slotNumber: '102',
        mode: 'online',
        classSize: '120',
        meetings: [{ day: 2, time: '02:00 PM - 04:00 PM', weeks: '1-14', room: 'MS Teams (OTL)' }],
      },
      // Odd-week practicals P1 & P2 share identical time (equivalent backup!) and fit seamlessly with Even-week UECS2053 T1/T2!
      {
        type: 'P',
        group: 'P1',
        slotNumber: '103',
        mode: 'physical',
        classSize: '25',
        meetings: [{ day: 1, time: '10:00 AM - 12:00 PM', weeks: '1,3,5,7,9,11,13', room: 'Lab 2A' }],
      },
      {
        type: 'P',
        group: 'P2',
        slotNumber: '104',
        mode: 'physical',
        classSize: '25',
        meetings: [{ day: 1, time: '10:00 AM - 12:00 PM', weeks: '1,3,5,7,9,11,13', room: 'Lab 2B' }],
      },
      {
        type: 'P',
        group: 'P3',
        slotNumber: '105',
        mode: 'physical',
        classSize: '25',
        meetings: [{ day: 3, time: '02:00 PM - 04:00 PM', weeks: '1-14', room: 'Lab 3A' }],
      },
      {
        type: 'P',
        group: 'P4',
        slotNumber: '106',
        mode: 'physical',
        classSize: '25',
        meetings: [{ day: 4, time: '08:00 AM - 10:00 AM', weeks: '1-14', room: 'Lab 2A' }],
      },
    ],
  },
  {
    code: 'UECS2053',
    name: 'Data Structures & Algorithms',
    creditHours: 3,
    slots: [
      {
        type: 'L',
        group: 'L1',
        slotNumber: '201',
        mode: 'physical',
        classSize: '100',
        meetings: [{ day: 1, time: '08:00 AM - 10:00 AM', weeks: '1-14', room: 'KB209' }],
      },
      {
        type: 'L',
        group: 'L2',
        slotNumber: '202',
        mode: 'physical',
        classSize: '100',
        meetings: [{ day: 0, time: '02:00 PM - 04:00 PM', weeks: '1-14', room: 'KB209' }],
      },
      {
        type: 'T',
        group: 'T1',
        slotNumber: '203',
        mode: 'physical',
        classSize: '25',
        meetings: [{ day: 1, time: '10:00 AM - 12:00 PM', weeks: '2,4,6,8,10,12,14', room: 'KB514' }],
      },
      {
        type: 'T',
        group: 'T2',
        slotNumber: '204',
        mode: 'physical',
        classSize: '25',
        meetings: [{ day: 1, time: '10:00 AM - 12:00 PM', weeks: '2,4,6,8,10,12,14', room: 'KB515' }],
      },
      {
        type: 'T',
        group: 'T3',
        slotNumber: '205',
        mode: 'online',
        classSize: '25',
        meetings: [{ day: 4, time: '10:00 AM - 12:00 PM', weeks: '1-14', room: 'MS Teams (OTL)' }],
      },
      {
        type: 'T',
        group: 'T4',
        slotNumber: '206',
        mode: 'physical',
        classSize: '25',
        meetings: [{ day: 2, time: '10:00 AM - 12:00 PM', weeks: '1-14', room: 'KB520' }],
      },
    ],
  },
  {
    code: 'UCCD2203',
    name: 'Database Systems',
    creditHours: 3,
    slots: [
      {
        type: 'L',
        group: 'L1',
        slotNumber: '301',
        mode: 'physical',
        classSize: '90',
        meetings: [{ day: 0, time: '12:00 PM - 02:00 PM', weeks: '1-14', room: 'KB213' }],
      },
      {
        type: 'L',
        group: 'L2',
        slotNumber: '302',
        mode: 'online',
        classSize: '90',
        meetings: [{ day: 3, time: '10:00 AM - 12:00 PM', weeks: '1-14', room: 'MS Teams (OTL)' }],
      },
      {
        type: 'P',
        group: 'P1',
        slotNumber: '303',
        mode: 'physical',
        classSize: '25',
        meetings: [{ day: 1, time: '02:00 PM - 04:00 PM', weeks: '1-14', room: 'Lab 4' }],
      },
      {
        type: 'P',
        group: 'P2',
        slotNumber: '304',
        mode: 'physical',
        classSize: '25',
        meetings: [{ day: 1, time: '02:00 PM - 04:00 PM', weeks: '1-14', room: 'Lab 5' }],
      },
      {
        type: 'P',
        group: 'P3',
        slotNumber: '305',
        mode: 'physical',
        classSize: '25',
        meetings: [{ day: 2, time: '08:00 AM - 10:00 AM', weeks: '1-14', room: 'Lab 4' }],
      },
      {
        type: 'P',
        group: 'P4',
        slotNumber: '306',
        mode: 'physical',
        classSize: '25',
        meetings: [{ day: 4, time: '02:00 PM - 04:00 PM', weeks: '1-14', room: 'Lab 6' }],
      },
    ],
  },
  {
    code: 'MPU3123',
    name: 'Ethics & Civilization',
    creditHours: 3,
    slots: [
      {
        type: 'L',
        group: 'L1',
        slotNumber: '401',
        mode: 'online',
        classSize: '200',
        meetings: [{ day: 3, time: '04:00 PM - 06:00 PM', weeks: '1-14', room: 'MS Teams (OTL)' }],
      },
      {
        type: 'L',
        group: 'L2',
        slotNumber: '402',
        mode: 'online',
        classSize: '200',
        meetings: [{ day: 4, time: '08:00 AM - 10:00 AM', weeks: '1-14', room: 'MS Teams (OTL)' }],
      },
      {
        type: 'L',
        group: 'L3',
        slotNumber: '403',
        mode: 'physical',
        classSize: '150',
        meetings: [{ day: 2, time: '12:00 PM - 02:00 PM', weeks: '1-14', room: 'KB101' }],
      },
    ],
  },
  {
    code: 'UCCD2502',
    name: 'Intro to Invention & Innovation',
    creditHours: 2,
    slots: [
      {
        type: 'L',
        group: 'L1',
        slotNumber: '501',
        mode: 'hybrid',
        classSize: '80',
        meetings: [
          { day: 0, time: '04:00 PM - 05:00 PM', weeks: '1-7', room: 'KB302' },
          { day: 2, time: '04:00 PM - 05:00 PM', weeks: '8-14', room: 'MS Teams' },
        ],
      },
      {
        type: 'L',
        group: 'L2',
        slotNumber: '502',
        mode: 'online',
        classSize: '80',
        meetings: [{ day: 3, time: '12:00 PM - 02:00 PM', weeks: '1-14', room: 'MS Teams (OTL)' }],
      },
      {
        type: 'T',
        group: 'T1',
        slotNumber: '503',
        mode: 'physical',
        classSize: '25',
        meetings: [{ day: 1, time: '04:00 PM - 05:00 PM', weeks: '1-14', room: 'KB401' }],
      },
      {
        type: 'T',
        group: 'T2',
        slotNumber: '504',
        mode: 'online',
        classSize: '25',
        meetings: [{ day: 4, time: '12:00 PM - 01:00 PM', weeks: '1-14', room: 'MS Teams (OTL)' }],
      },
    ],
  },
  {
    code: 'UECS2354',
    name: 'Software Engineering',
    creditHours: 4,
    slots: [
      {
        type: 'L',
        group: 'L1',
        slotNumber: '601',
        mode: 'physical',
        classSize: '100',
        meetings: [
          { day: 2, time: '10:00 AM - 12:00 PM', weeks: '1-14', room: 'KB208' },
          { day: 3, time: '08:00 AM - 09:00 AM', weeks: '1-14', room: 'KB208' },
        ],
      },
      {
        type: 'L',
        group: 'L2',
        slotNumber: '602',
        mode: 'online',
        classSize: '100',
        meetings: [{ day: 4, time: '10:00 AM - 01:00 PM', weeks: '1-14', room: 'MS Teams (OTL)' }],
      },
      {
        type: 'T',
        group: 'T1',
        slotNumber: '603',
        mode: 'physical',
        classSize: '25',
        meetings: [{ day: 2, time: '02:00 PM - 03:30 PM', weeks: '1-14', room: 'KB510' }],
      },
      {
        type: 'T',
        group: 'T2',
        slotNumber: '604',
        mode: 'physical',
        classSize: '25',
        meetings: [{ day: 3, time: '10:00 AM - 11:30 AM', weeks: '1-14', room: 'KB512' }],
      },
    ],
  },
  {
    code: 'UCCM2233',
    name: 'Statistics & Probability',
    creditHours: 3,
    slots: [
      {
        type: 'L',
        group: 'L1',
        slotNumber: '701',
        mode: 'physical',
        classSize: '110',
        meetings: [{ day: 1, time: '12:00 PM - 02:00 PM', weeks: '1-14', room: 'KB204' }],
      },
      {
        type: 'L',
        group: 'L2',
        slotNumber: '702',
        mode: 'physical',
        classSize: '110',
        meetings: [{ day: 3, time: '02:00 PM - 04:00 PM', weeks: '1-14', room: 'KB204' }],
      },
      {
        type: 'T',
        group: 'T1',
        slotNumber: '703',
        mode: 'physical',
        classSize: '30',
        meetings: [{ day: 0, time: '08:00 AM - 09:30 AM', weeks: '1-14', room: 'KB310' }],
      },
      {
        type: 'T',
        group: 'T2',
        slotNumber: '704',
        mode: 'online',
        classSize: '30',
        meetings: [{ day: 4, time: '04:00 PM - 05:30 PM', weeks: '1-14', room: 'MS Teams (OTL)' }],
      },
    ],
  },
];

export const UTAR_DEMO_COURSES: Course[] = DEMO_SPECS.map(buildDemoCourse);
export const DEFAULT_DEMO_SELECTED_CODES: string[] = ['UCCD2044', 'UECS2053', 'UCCD2203', 'MPU3123'];
