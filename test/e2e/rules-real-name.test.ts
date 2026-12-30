/** The Real Name types O'Brien, 李娜 and the other names that many forms have never met. */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { page, visit } from '../helpers/site.ts';

const form = (fields: string, rest = ''): string =>
  page(`<h1>Join the night walk</h1>
<p>We leave from the old gate at ten in the evening and walk until somebody hears an owl.</p>
<form method="post" action="/join" novalidate>${fields}<button>Join</button></form>${rest}`);

describe('The Real Name', { concurrency: 4 }, () => {
  it('is told that their name, their address and their number do not exist', async () => {
    const result = await visit(['real-name'], {
      '/': form(`
<p><label>Full name <input name="fullName" autocomplete="name" pattern="[A-Za-z ]+" title="Please use letters only."></label></p>
<p><label>Email <input type="email" name="email" pattern="[A-Za-z0-9._\\-]+@[A-Za-z0-9.\\-]+\\.[A-Za-z]{2,4}"></label></p>
<p><label>Phone <input type="tel" name="phone" pattern="\\d{3}-\\d{3}-\\d{4}" placeholder="555-010-9999"></label></p>
<p><label>Password <input type="password" name="new" autocomplete="new-password"></label></p>
<p><label>Repeat your password <input type="password" name="again" onpaste="return false"></label></p>`),
    });
    assert.deepEqual(
      result.rules('real-name').sort(),
      ['email-refused', 'name-refused', 'paste-blocked', 'phone-refused'],
      result.summary,
    );
    assert.equal(result.of('real-name').verdict, 'turned-away');

    const name = result.finding('real-name', 'name-refused');
    assert.equal(name.severity, 'blocker');
    assert.match(name.title, /^The form says "O'Brien", .* are not names\.$/);
    assert.match(name.facts.find((fact) => fact.label === 'Refused')?.value ?? '', /O'Brien.*Nguyễn.*李娜/);
    assert.equal(name.targets[0]?.name, 'Full name');
    assert.equal(name.exhibits[0]?.kind, 'shot');

    const email = result.finding('real-name', 'email-refused');
    assert.equal(email.severity, 'friction');
    assert.match(email.title, /"jane@example\.photography".* are not email addresses\.$/);

    const phone = result.finding('real-name', 'phone-refused');
    assert.equal(phone.severity, 'friction');
    assert.match(phone.title, /^The form says "\+44 20 7946 0958".* are not phone numbers\.$/);

    const paste = result.finding('real-name', 'paste-blocked');
    assert.equal(paste.severity, 'friction');
    assert.equal(paste.title, 'They could not paste into "Repeat your password".');
  });

  it('only mentions it when one rare name is too short for the field', async () => {
    const result = await visit(['real-name'], {
      '/': form(
        `<p><label for="last">Last name</label> <input id="last" name="lastName" minlength="2" aria-describedby="why"></p><p id="why"></p>`,
      ),
    });
    assert.deepEqual(result.rules('real-name'), ['name-refused'], result.summary);
    const finding = result.finding('real-name', 'name-refused');
    // One rare name does not lock most people out.
    assert.equal(finding.severity, 'friction');
    assert.equal(finding.title, 'The form says "O" is not a name.');
  });

  it('believes a form that only insists on what it needs', async () => {
    const result = await visit(['real-name'], {
      '/': form(
        `
<p><label for="who">Full name</label> <input id="who" name="fullName" autocomplete="name" required pattern="\\S+(\\s\\S+)+" title="First and last name" aria-describedby="hint"></p><p id="hint"></p>
<p><label>Username <input name="username" autocomplete="username" pattern="[a-z0-9_]{3,20}"></label></p>
<p><label>Name of your group <input name="groupName" pattern="[A-Za-z0-9 \\-]{2,}"></label></p>
<p><label>Email <input type="email" name="email" autocomplete="email" required></label></p>
<p><label>Country code <select name="code"><option>US +1</option><option>UK +44</option><option>DE +49</option></select></label>
<label>Phone <input type="tel" name="phone" id="phone" inputmode="tel" maxlength="14" pattern="[0-9 ]{6,14}"></label></p>
<p><label>Password <input type="password" name="new" autocomplete="new-password"></label></p>`,
        `<script>
  // Complains when the field is empty, and clears up what people paste.
  const who = document.getElementById('who');
  who.addEventListener('blur', () => {
    const empty = who.value.trim() === '';
    who.setAttribute('aria-invalid', String(empty));
    document.getElementById('hint').textContent = empty ? 'Please tell us who you are.' : '';
  });
  const phone = document.getElementById('phone');
  phone.addEventListener('paste', (event) => {
    event.preventDefault();
    phone.value += event.clipboardData.getData('text').replace(/[^\\d ]/g, '');
  });
</script>`,
      ),
    });
    assert.deepEqual(result.rules('real-name'), [], result.summary);
    assert.equal(result.of('real-name').headline, 'Typed their real name, and the form believed them.');
  });

  it('notices a refusal that is only written next to the field', async () => {
    const result = await visit(['real-name'], {
      '/': form(
        '<p><label>Your name <input name="name" id="name"></label> <span id="error" class="error"></span></p>',
        `<script>
  document.getElementById('name').addEventListener('blur', (event) => {
    const fine = /^[A-Za-z ]*$/.test(event.target.value);
    document.getElementById('error').textContent = fine ? '' : 'Please enter a valid name.';
  });
</script>`,
      ),
    });
    assert.deepEqual(result.rules('real-name'), ['name-refused'], result.summary);
  });
});
