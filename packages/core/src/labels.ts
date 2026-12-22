const TYPE_WORDS: Record<string, string> = { L: 'Lecture', T: 'Tutorial', P: 'Practical', OTHER: 'Class' };

/** "UECS2053:T" -> "UECS2053 Tutorial" */
export function describeComponentId(componentId: string): string {
  const [code = '', type = ''] = componentId.split(':');
  return `${code} ${TYPE_WORDS[type] ?? type}`.trim();
}

/** "MPU3123:L:L1#401" -> "MPU3123 Lecture 1" */
export function describeSlotId(slotId: string): string {
  const [code = '', type = '', ...rest] = slotId.split(':');
  const group = rest.join(':').replace(/#[^#]*$/, '');
  // UTAR repeats the type letter in the group ("L1"); a group the student named stays as typed
  const short = /^[LTP]\d/i.test(group) ? group.slice(1) : group;
  return `${describeComponentId(`${code}:${type}`)} ${short}`.trim();
}
