import type { ExtensionSyncPayload } from '@clashfree/core';
import { describe, expect, it } from 'vitest';
import { afterDelivery, createHandoff } from '../delivery.js';

const sync = (verifiedAt: string): ExtensionSyncPayload => ({
  type: 'CLASHFREE_EXTENSION_SYNC', version: 1, source: 'utar-unitreg', courses: [], verifiedAt,
});

describe('handing a sync to the app', () => {
  function setup() {
    const posted: string[] = [];
    const confirmed: string[] = [];
    return { posted, confirmed, handoff: createHandoff((p) => posted.push(p.verifiedAt), (at) => confirmed.push(at)) };
  }

  it('confirms nothing while the app has not started', () => {
    const { posted, confirmed, handoff } = setup();
    handoff.receive(sync('t1'));
    expect([posted, confirmed]).toEqual([[], []]);
  });

  it('delivers once when the app starts, however often it says hello', () => {
    const { posted, confirmed, handoff } = setup();
    handoff.receive(sync('t1'));
    handoff.appReady();
    handoff.appReady();
    expect([posted, confirmed]).toEqual([['t1'], ['t1']]);
  });

  it('delivers straight away to a running app', () => {
    const { posted, handoff } = setup();
    handoff.appReady();
    handoff.receive(sync('t2'));
    expect(posted).toEqual(['t2']);
  });

  it('does not deliver the same sync twice when it arrives by both routes', () => {
    const { posted, handoff } = setup();
    handoff.appReady();
    handoff.receive(sync('t1'));
    handoff.receive(sync('t1'));
    expect(posted).toEqual(['t1']);
  });
});

describe('the stored copy', () => {
  it('goes once that sync is confirmed', () => {
    expect(afterDelivery(sync('t1'), 't1')).toBeNull();
  });
  it('stays when the confirmation is for an older sync', () => {
    expect(afterDelivery(sync('t2'), 't1')).toEqual(sync('t2'));
  });
});
