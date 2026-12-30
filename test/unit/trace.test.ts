import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createTrace, plain } from '../../src/core/trace.ts';

describe('trace', () => {
  it('keeps every step on a line of its own, whatever a button is called', () => {
    assert.equal(plain('pressed "Menu"\r\n\u001b[2J\u2028next\tone'), 'pressed "Menu" [2J next one');
    assert.equal(plain('pressed "\u202eunem\u200b"'), 'pressed " unem "');
  });

  it('gives no commands to a build server', () => {
    for (const command of ['::error::gone', '\n::set-env name=PATH::x', '##[error]gone', '\r##vso[task.complete]'])
      assert.doesNotMatch(plain(`pressed "${command}"`), /::|##|[\r\n]/, command);
    assert.equal(plain('12:30 costs #1'), '12:30 costs #1');
  });

  it('says nothing unless somebody asked for it', (t) => {
    const write = t.mock.method(process.stderr, 'write', () => true);
    createTrace('tabber')('loaded');
    assert.equal(write.mock.callCount(), 0);
  });
});
