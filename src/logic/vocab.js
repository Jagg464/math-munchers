import { pick, shuffle } from './rules.js';

// Short, kid-friendly math words. grade 2 = easy words used early; grade 3 = the bigger words.
// "wrong" = tricky misspellings for the spelling bonus.
export const VOCAB = {
  // grade 2
  SUM: { grade: 2, meaning: 'the answer when you add', example: 'In 6 + 4 = 10, the sum is 10.', wrong: ['SUMM', 'SUME'] },
  ADD: { grade: 2, meaning: 'to put numbers together', example: 'Add 3 + 2 and you get 5.', wrong: ['ADDE', 'AAD'] },
  MORE: { grade: 2, meaning: 'a bigger amount', example: '9 is more than 4.', wrong: ['MOAR', 'MOER'] },
  LESS: { grade: 2, meaning: 'a smaller amount', example: '12 is less than 20.', wrong: ['LES', 'LESSE'] },
  TOTAL: { grade: 2, meaning: 'all the parts added up', example: 'The total of 5 and 3 is 8.', wrong: ['TOTEL', 'TOTTAL'] },
  DIFFERENCE: { grade: 2, meaning: 'the answer when you subtract', example: 'In 9 − 4 = 5, the difference is 5.', wrong: ['DIFRENCE', 'DIFFRENCE'] },
  SUBTRACT: { grade: 2, meaning: 'to take away', example: 'Subtract 7 − 3 and you get 4.', wrong: ['SUBTRAKT', 'SUBTRCT'] },
  COUNT: { grade: 2, meaning: 'to say numbers in order', example: 'Count by 5s: 5, 10, 15, 20.', wrong: ['CONT', 'COWNT'] },
  EQUAL: { grade: 2, meaning: 'the same amount', example: '3 × 4 is equal to 12.', wrong: ['EQUELL', 'EEQUAL'] },
  EVEN: { grade: 2, meaning: 'a number that splits into 2 equal groups', example: '2, 4, 6, 8 and 10 are even.', wrong: ['EVAN', 'EVEEN'] },
  ODD: { grade: 2, meaning: 'a number with 1 left over when split in 2', example: '1, 3, 5, 7 and 9 are odd.', wrong: ['ODE', 'AWD'] },
  // grade 3
  PRODUCT: { grade: 3, meaning: 'the answer when you multiply', example: 'In 6 × 4 = 24, the product is 24.', wrong: ['PRODUKT', 'PRAWDUCT'] },
  FACTOR: { grade: 3, meaning: 'a number you multiply by', example: '3 and 8 are factors of 24.', wrong: ['FACTER', 'FAKTOR'] },
  MULTIPLE: { grade: 3, meaning: 'a number you land on when you skip count', example: 'Multiples of 5: 5, 10, 15, 20 ...', wrong: ['MULTIPUL', 'MULLTIPLE'] },
  QUOTIENT: { grade: 3, meaning: 'the answer when you divide', example: 'In 20 ÷ 4 = 5, the quotient is 5.', wrong: ['QUOSHENT', 'QUOTEINT'] },
  GREATER: { grade: 3, meaning: 'bigger, or more than', example: '50 is greater than 40.', wrong: ['GRATER', 'GRAYTER'] },
  DIVIDE: { grade: 3, meaning: 'to split into equal groups', example: '12 ÷ 3 = 4 splits 12 into 3 groups.', wrong: ['DEVIDE', 'DIVYDE'] },
  ARRAY: { grade: 3, meaning: 'equal rows and columns of things', example: '3 rows of 4 stars is a 3 × 4 array.', wrong: ['ARAY', 'ARREY'] },
  MULTIPLY: { grade: 3, meaning: 'to add equal groups fast', example: '4 groups of 5 is 4 × 5 = 20.', wrong: ['MULTAPLY', 'MULTIPLIE'] },
};

export function vocabFor(word) {
  return VOCAB[word] ? { word, ...VOCAB[word] } : vocabFor('SUM');
}

/** Words for bonus questions: easy words for the first tiers, then 3rd-grade words. */
export function wordPool(tier) {
  const all = Object.keys(VOCAB);
  const g2 = all.filter((w) => VOCAB[w].grade === 2);
  const g3 = all.filter((w) => VOCAB[w].grade === 3);
  if (tier <= 1) return g2;
  if (tier === 2) return [...g2, ...g3];
  return g3;
}

/**
 * Bonus question: "meaning" (which word means...) or "spelling" (which is spelled right).
 * weak = a word he missed before (asked first). levelWord = the word on this level's card.
 */
export function makeBonusQuestion(type, { tier = 0, levelWord = null, weak = null } = {}) {
  const pool = wordPool(tier);
  const target = weak && VOCAB[weak]
    ? weak
    : type === 'spelling' && VOCAB[levelWord] ? levelWord : pick(pool.filter((x) => x !== levelWord));
  const v = VOCAB[target];
  if (type === 'spelling') {
    return {
      title: 'SPELLING BONUS', word: target,
      question: `Which spelling is right for the word that means "${v.meaning}"?`,
      choices: shuffle([target, ...v.wrong]),
      answer: target,
    };
  }
  const others = shuffle(pool.filter((x) => x !== target)).slice(0, 2);
  return {
    title: 'WORD BONUS', word: target,
    question: `Which word means "${v.meaning}"?`,
    choices: shuffle([target, ...others]),
    answer: target,
  };
}
