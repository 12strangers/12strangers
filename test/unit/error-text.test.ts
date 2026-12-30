import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isErrorMessage } from '../../src/core/error-text.ts';

describe('isErrorMessage', () => {
  it('recognizes what pages write when something went wrong', () => {
    for (const text of [
      ...['Something went wrong.', 'Oops! That did not work.', 'We couldn’t load the map.', "Can't load the reviews"],
      ...['Failed to fetch', 'UNEXPECTED ERROR (code 17)', 'The map is temporarily unavailable'],
      ...['Es ist ein Fehler aufgetreten. Bitte versuchen Sie es später noch einmal.', 'Une erreur s’est produite'],
      ...['Algo salió mal', 'Não foi possível carregar o mapa', 'Coś poszło nie tak…', 'Что-то пошло не так'],
      ...['حدث خطأ غير متوقع', 'エラーが発生しました', '加载失败，请重试', '오류가 발생했습니다'],
    ])
      assert.ok(isErrorMessage(text), text);
  });

  it('is not fooled by ordinary sentences', () => {
    for (const text of [
      ...['We open at seven', 'The troops went home', 'Load more reviews', 'Report an error', 'Trial and error'],
      ...['No mistakes in our bread', '', '404 kinds of cookies'],
      // A text about an accident is not the accident.
      `Last winter something went wrong with the big oven. ${'We baked by hand for a week. '.repeat(6)}`,
    ])
      assert.ok(!isErrorMessage(text), text);
  });
});
