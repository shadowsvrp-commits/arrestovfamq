import assert from 'node:assert/strict';
import { test } from 'node:test';
import { weakPassword } from '../src/common/rules.js';

test('предсказуемые пароли отклоняются, нормальные — нет', () => {
  for (const p of ['qwerty12', 'Qwerty2026!', 'P@ssw0rd1', 'password!!', '12345678', '20262026', 'йцукен2024', 'Пароль123', 'abcabcabc', 'shadow777', '!!Admin1', 'abcdefgh', 'iloveyou'])
    assert.equal(weakPassword(p), true, p);
  for (const p of ['Silver-moon-2026', 'Strong-pass-42', 'Graphite-wing-77', 'тёмная-ночь-42', 'kx7#Lp2qZ', '481516234200'])
    assert.equal(weakPassword(p), false, p);
});
