const echo = 'lantern-till-echo';
const ledger = 'lantern-debt-ledger';
const confession = 'lantern-debt-story';
export const diceCoinClue = 'lantern-echo-coin';
export const diceDoorLine = 'The boy slides a notched copper aside. “One for the door,” he whispers.';
const coin = diceCoinClue;
const entry = 'lantern-ledger-entry';
const connection = 'lantern-coin-debt';
const oldCoinJournal = 'The lantern showed the dice boy putting a notched copper in Oona’s till. He whispered, “One for the door.”';
const coinJournal = 'The dice boy sets aside a notched copper. “One for the door,” he whispers.';
const oldDiceParagraph = 'A boy empties a pair of bone dice into your palm. “Two copper to roll. Throw seven or higher and I’ll give you four back. If you hear your name on the dice, keep it to yourself.”';
export const diceParagraph = 'A boy empties a pair of bone dice into your palm. “Two copper to roll. Seven gets you four back. Or keep one die and throw the other again. Make nine that way and I’ll pay you seven.” He closes your fingers around the dice. “If you hear your name on them, keep it to yourself.”';

export function updateDiceStory(draft) {
  const scene = draft.scenes.dice;
  const clue = draft.clues[coin];
  if (scene?.encounter === 'dice' && scene.paragraphs.includes(oldDiceParagraph)) {
    draft = { ...draft, scenes: { ...draft.scenes, dice: {
      ...scene, paragraphs: scene.paragraphs.map(paragraph => paragraph === oldDiceParagraph ? diceParagraph : paragraph),
    } } };
  }
  if (clue?.journal === oldCoinJournal) {
    draft = { ...draft, clues: { ...draft.clues, [coin]: { ...clue, journal: coinJournal } } };
  }
  return draft;
}

// Bring the optional Lantern Row encounter into older drafts without replacing authored scenes.
export function addLanternPrototype(draft) {
  if (draft.version === 2) return draft;
  const { scenes, clues } = draft;
  const upgraded = { ...draft, version: 2 };
  if (!scenes.market?.choices?.length || scenes.market.end || scenes.market.encounter
    || !scenes.dice?.choices?.length || scenes.dice.end || scenes.dice.encounter !== 'dice'
    || [echo, ledger, confession].some(id => Object.hasOwn(scenes, id))
    || [coin, entry, connection].some(id => Object.hasOwn(clues, id))) return upgraded;

  return {
    ...upgraded,
    scenes: {
      ...scenes,
      market: { ...scenes.market, choices: [...scenes.market.choices,
        { label: 'Lift the lantern over Oona’s till', detail: 'There’s a light caught under the lid.', glyph: '✦', to: echo, grant: coin },
        { label: 'Read the ledger beside the till', glyph: '▤', to: ledger, grant: entry },
      ] },
      dice: { ...scenes.dice, choices: [...scenes.dice.choices,
        { label: 'Ask who taught him to pay the debt', glyph: '◇', to: confession, requires: connection },
      ] },
      [echo]: {
        title: 'The Coin in the Dark', place: 'Oona’s Shop', mood: 'echo',
        paragraphs: [
          'You lift the lantern. Its flame flattens against the glass. Behind Oona’s counter, the room is suddenly dark enough that it must be some other night.',
          'The boy from the dice table stands on a stool to reach the till. He slips in a copper with a nick along its rim. “One for the door,” he whispers, as though the coin might hear him.',
          'Oona opens her eyes. You lower the lantern. The only thing on the counter is a ledger, left open to the last page.',
        ],
        choices: [
          { label: 'Look for the coin in the ledger', glyph: '▤', to: ledger, grant: entry },
          { label: 'Step back onto Lantern Row', glyph: '◇', to: 'market' },
        ],
      },
      [ledger]: {
        title: 'A Copper for the Door', place: 'Oona’s Shop', mood: 'town',
        paragraphs: [
          'Every night for eleven nights, Oona has written the same thing. One copper. Marked rim. For the door.',
          'Above the payments someone has tried to write a name. The ink is rubbed away, but you can still feel the outline of the first letter when you run your finger over the paper. An M, pressed hard enough to mark the page underneath.',
        ],
        choices: [
          { label: 'Go back to the dice table', glyph: '⚄', to: 'dice' },
          { label: 'Step back onto Lantern Row', glyph: '◇', to: 'market' },
        ],
      },
      [confession]: {
        title: 'The Door She Left Open', place: 'Lantern Row', mood: 'town',
        paragraphs: [
          'The boy sets the dice down with both hands. “Mara,” he says. “You can still say it if you say it fast.”',
          'He tells you how he used to sleep under Oona’s awning. Mara paid Oona to leave the back door unlatched for him. When Mara stopped coming, he began putting in one of his own coppers every night.',
          '“Oona thinks I’m paying her back.” He rolls a die up and down the sleeve of his coat. “I just want there to be a door she can come back through.”',
        ],
        choices: [{ label: 'Return to the dice table', glyph: '⚄', to: 'dice' }],
      },
    },
    clues: {
      ...clues,
      [coin]: { name: 'A notched copper', journal: coinJournal },
      [entry]: { name: 'Oona’s ledger', journal: 'Oona recorded a copper with a marked rim every night. The payments sit under a name beginning with M.' },
      [connection]: {
        name: 'A debt paid every night',
        journal: 'The boy’s coin matches the ledger. He’s making the payments under someone else’s name. I can ask him at the dice table.',
        sources: [coin, entry],
      },
    },
  };
}
