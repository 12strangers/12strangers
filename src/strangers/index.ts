/** The guest list. The order is the order in every report. */

import type { StrangerDefinition } from '../core/types.ts';
import { assistant } from './assistant.ts';
import { blocker } from './blocker.ts';
import { calmOne } from './calm-one.ts';
import { decliner } from './decliner.ts';
import { firewalled } from './firewalled.ts';
import { listener } from './listener.ts';
import { magnifier } from './magnifier.ts';
import { nightOwl } from './night-owl.ts';
import { oldPhone } from './old-phone.ts';
import { realName } from './real-name.ts';
import { tabber } from './tabber.ts';
import { translator } from './translator.ts';

export const STRANGERS: StrangerDefinition[] = [
  translator,
  blocker,
  decliner,
  tabber,
  listener,
  magnifier,
  oldPhone,
  assistant,
  firewalled,
  nightOwl,
  calmOne,
  realName,
];
