export const goods = {
  tonic: { name: 'Redroot tonic', detail: 'Restores up to 12 health.', price: 5, glyph: '♥' },
  salt: { name: 'Bell salt', detail: 'Disrupts the bellwarden for one turn per pinch.', price: 4, glyph: '✧' },
};

export const clues = {};
export const chapterVersion = 1;

// Scene choices may point to another scene or dispatch a named game command.
export const scenes = {
  gate: {
    title: 'A Light in the Hollow', place: 'Vesper Hollow', mood: 'town',
    paragraphs: [
      'The first thing you notice about Vesper Hollow is that nobody has put out the lights.',
      'Lanterns burn in the windows. A kettle whistles somewhere up the hill. And on the bridge, where the river is deep enough to drown a sound, you hear your sister call you by the name she gave you when you were small.',
      'Mara has been dead three winters. By the time you reach the gate, you have almost convinced yourself it was the wind.',
    ],
    choices: [
      { label: 'Follow the lanterns into town', detail: 'Someone must have heard her, too.', to: 'market', glyph: '✧' },
      { label: 'Examine the notice on the gate', detail: 'The writing looks strangely familiar.', to: 'notice', glyph: '▤' },
      { label: 'Take the path down to the river', detail: 'Find where the voice came from.', to: 'river', glyph: '≈' },
    ],
  },
  notice: {
    title: 'The Hand That Wrote It', place: 'Town Gate', mood: 'town',
    paragraphs: [
      'The notice is pinned to the gate with a sewing needle. You recognize the cramped handwriting before you recognize what it says. If you hear your dead, the bell is hungry. Ring it once for the living. Ring it twice for the lost.',
      'Underneath, in a smaller hand, Mara has added a line she used to write on the backs of all her letters. Do come home, even if you have nothing to tell me.',
    ],
    choices: [{ label: 'Pocket the notice', action: 'learnNotice', to: 'market', glyph: '▤' }, { label: 'Look for Mara at the river', to: 'river', glyph: '≈' }],
  },
  river: {
    title: 'What the River Keeps', place: 'The River Steps', mood: 'river',
    paragraphs: [
      'The river is almost still. In it, the bridge has seven arches. Above the water it has only six.',
      'Under the seventh arch, a girl in your sister’s borrowed coat is setting the table for two. She leaves the second cup upside down, the way your mother used to when a guest was late.',
      '“When the bell rings,” she says, without looking up, “it takes a name. I haven’t much left besides yours.” The river slips over her fingers. “Let me keep it a little longer.”',
    ],
    choices: [{ label: 'Promise to find her at the bell', action: 'learnRiver', to: 'square', glyph: '◇' }, { label: 'Ask around town first', action: 'learnRiver', to: 'market', glyph: '✧' }],
  },
  market: {
    title: 'The Last Shop Open', place: 'Lantern Row', mood: 'town',
    paragraphs: [
      'An old woman counts the coins in her till by touch. She has shut her eyes to do it. “I used to know whose hands these came from,” she says. “Now I just know how much they owe me.”',
      'Above her door, the sign reads OONA’S. You watch a letter fall out of the word like a loose tooth. She touches the empty place with her thumb and keeps counting.',
      '“If you’re going to the bell, take something with you. There’s a boy at the dice table who’ll swear luck is a kind of preparation.”',
    ],
    choices: [{ label: 'Browse Oona’s wares', to: 'shop', glyph: '▱' }, { label: 'Join the dice table', to: 'dice', glyph: '⚄' }, { label: 'Walk to the bell tower', to: 'square', glyph: '♜' }],
  },
  shop: {
    title: 'Oona’s Wares', place: 'Lantern Row', mood: 'town', encounter: 'shop',
    paragraphs: ['Oona unfolds a square of cloth on the counter. “For a wound, redroot. For a thing that has forgotten how to die, salt.”'],
    choices: [{ label: 'Return to Lantern Row', to: 'market', glyph: '✧' }, { label: 'Head for the bell tower', to: 'square', glyph: '♜' }],
  },
  dice: {
    title: 'A Game of Lanterns', place: 'Lantern Row', mood: 'town', encounter: 'dice',
    paragraphs: ['A boy empties a pair of bone dice into your palm. “Two copper to roll. Throw seven or higher and I’ll give you four back. If you hear your name on the dice, keep it to yourself.”'],
    choices: [{ label: 'Leave the table', to: 'market', glyph: '✧' }],
  },
  square: {
    title: 'The Bellwarden', place: 'Bell Square', mood: 'tower',
    paragraphs: [
      'At the foot of the tower, a keeper in a weathered coat stands with one hand on the door. There is a bare patch on his finger where a ring once sat.',
      '“She asked me to wait for you,” he says. He looks down at his hand with quiet astonishment. “I couldn’t tell you who she was.”',
      'When he takes his hand off the door, the shadow it leaves behind takes a step toward you.',
    ],
    choices: [
      { label: 'Face the bellwarden’s shadow', action: 'beginFight', glyph: '⚔' },
      { label: 'Read Mara’s words aloud', requires: 'notice', action: 'passWatch', to: 'bell', glyph: '▤' },
      { label: 'Return to Lantern Row', to: 'market', glyph: '✧' },
    ],
  },
  combat: {
    title: 'A Shadow With a Name', place: 'Bell Square', mood: 'tower', encounter: 'combat',
    paragraphs: ['The keeper’s shadow lifts its empty hand. For a moment, you can see the shape of the ring it remembers.'],
  },
  bell: {
    title: 'The Last Toll', place: 'The Bell Tower', mood: 'tower',
    paragraphs: [
      'You climb to the bell in the dark. There are names carved on the inside of it, so many that the oldest letters have been worn to silver by the swing of the clapper. Yours is the newest.',
      'Below, the town is beginning to forget which houses belong to whom. A man knocks on his own door. A woman hangs washing from a line strung between two shuttered shops. She has forgotten how to go indoors.',
      'Behind you comes the small familiar sound of a cup being set on a table. “You made it,” says Mara.',
    ],
    choices: [
      { label: 'Ring once for the living', detail: 'Give the town its names back.', action: 'closeChapter', to: 'living', glyph: '✧' },
      { label: 'Ring twice for the lost', detail: 'Give Mara time to say what she came to say.', action: 'closeChapter', to: 'lost', glyph: '◇' },
      { label: 'Ask Mara to help you break the bell', detail: 'You know what name she’s been keeping.', requires: 'river', action: 'closeChapter', to: 'silence', glyph: '≈' },
    ],
  },
  living: {
    title: 'One Toll', place: 'The Bell Tower', mood: 'dawn', end: true,
    paragraphs: [
      'You hear a whole town remember itself. Oona calls out to the boy from the dice table by the full length of his name, and he groans in the unmistakable voice of somebody’s grandson.',
      'When you turn around, Mara’s cup is still warm. In the window across the square, a woman lifts her child to the glass to show her the morning. The child waves. You wave back.',
    ],
  },
  lost: {
    title: 'Two Tolls', place: 'The Bell Tower', mood: 'dawn', end: true,
    paragraphs: [
      'The first toll shakes dust from the rafters. The second brings back the way her coat used to smell of woodsmoke even in summer. You had forgotten that there were things a person could miss without knowing it.',
      '“I wanted to tell you,” Mara says, “that I knew you were coming. Even that last winter.” She stays until the candles go out, and in the silence after she leaves, you begin calling the townspeople by the names you learned tonight.',
    ],
  },
  silence: {
    title: 'No Toll at All', place: 'The Bell Tower', mood: 'dawn', end: true,
    paragraphs: [
      'Mara whispers your childhood name into the mouth of the bell. You hear it come back in your own voice. She helps you lift the clapper free and lower it, slowly, hand over hand, until it rests on the stone.',
      'By morning the river has six arches again. You and Oona walk through town ringing doorbells, asking everyone their names, writing down the answers. At the last house you find an empty place at the table and sit for a while.',
    ],
  },
  fallen: {
    title: 'The Keeper’s Mercy', place: 'Bell Square', mood: 'tower',
    paragraphs: ['The keeper draws his shadow back just before it takes your last breath. Later, when you wake, you can hear him telling the bell that you are still alive. He says it over and over, as though he needs to remember why that matters.'],
    choices: [{ label: 'Catch your breath and try again', action: 'recover', to: 'square', glyph: '♥' }, { label: 'Recover at Oona’s shop', action: 'recover', to: 'market', glyph: '▱' }],
  },
};
