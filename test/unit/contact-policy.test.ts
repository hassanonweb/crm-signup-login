import { describe, expect, it } from 'vitest';

import type { CrmContact } from '../../src/crm/types.js';
import { MEMBER_TAG, planContactWrite } from '../../src/domain/contact-policy.js';
import { parseSubmission } from '../../src/domain/submission.js';

const contact = (overrides: Partial<CrmContact> = {}): CrmContact => ({
  id: 'c1',
  email: 'a@x.com',
  consent: 'unknown',
  tags: [],
  ...overrides,
});

const submit = (fields: Record<string, unknown>) =>
  parseSubmission({ email: 'a@x.com', ...fields });

describe('planContactWrite', () => {
  describe('for a new contact', () => {
    it('sets first-touch and last-touch source from the submission', () => {
      const write = planContactWrite(null, submit({ source: 'ads' }), { joining: false });

      expect(write).toMatchObject({ firstTouchSource: 'ads', lastTouchSource: 'ads' });
    });

    it('grants consent only when the box is ticked', () => {
      expect(planContactWrite(null, submit({ consent: true }), { joining: false }).consent).toBe(
        'granted',
      );
      expect(planContactWrite(null, submit({}), { joining: false })).not.toHaveProperty('consent');
    });

    it('tags members', () => {
      expect(planContactWrite(null, submit({}), { joining: true }).addTags).toEqual([MEMBER_TAG]);
      expect(planContactWrite(null, submit({}), { joining: false })).not.toHaveProperty('addTags');
    });
  });

  describe('for an existing contact', () => {
    it('never sends first-touch source once one is recorded', () => {
      const write = planContactWrite(
        contact({ firstTouchSource: 'ads' }),
        submit({ source: 'blog' }),
        {
          joining: false,
        },
      );

      expect(write).not.toHaveProperty('firstTouchSource');
      expect(write.lastTouchSource).toBe('blog');
    });

    it('fills in first-touch source for an older contact that has none', () => {
      const write = planContactWrite(contact(), submit({ source: 'blog' }), { joining: false });

      expect(write.firstTouchSource).toBe('blog');
    });

    it.each([true, false])('never sends consent after a withdrawal (box ticked: %s)', (ticked) => {
      const write = planContactWrite(
        contact({ consent: 'withdrawn' }),
        submit({ consent: ticked }),
        {
          joining: true,
        },
      );

      expect(write).not.toHaveProperty('consent');
    });

    it('does not treat an unticked box as a withdrawal', () => {
      const write = planContactWrite(contact({ consent: 'granted' }), submit({ consent: false }), {
        joining: false,
      });

      expect(write).not.toHaveProperty('consent');
    });

    it('does not blank out profile fields the form did not send', () => {
      const write = planContactWrite(
        contact({ firstName: 'Ada', phone: '123' }),
        submit({ lastName: 'Lovelace' }),
        { joining: false },
      );

      expect(write).toEqual({
        email: 'a@x.com',
        lastName: 'Lovelace',
        lastTouchSource: 'website',
        firstTouchSource: 'website',
      });
    });

    it('does not re-add the member tag', () => {
      const write = planContactWrite(contact({ tags: [MEMBER_TAG] }), submit({}), {
        joining: true,
      });

      expect(write).not.toHaveProperty('addTags');
    });
  });
});
