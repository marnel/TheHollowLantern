export const diceRules = {
  stake: 2,
  cashTarget: 7,
  cashPrize: 4,
  refund: 1,
  pressTarget: 9,
  pressPrize: 7,
};

export function diceTotal(round) {
  return round.faces[0] + round.faces[1];
}

export function cashOut(round) {
  return diceTotal(round) >= diceRules.cashTarget ? diceRules.cashPrize : diceRules.refund;
}

export function winningFaces(kept) {
  return Math.max(0, 7 - (diceRules.pressTarget - kept));
}

export function diceResult(round) {
  const total = diceTotal(round);
  if (round.payout === null) return `You rolled ${total}.`;
  if (!round.payout) return `You rolled ${total}. The boy keeps your stake.`;
  if (round.payout === diceRules.refund) return `You walk away with ${round.payout} copper back.`;
  return `You rolled ${total} and collect ${round.payout} copper.`;
}

export function isDiceRound(round) {
  return round && Array.isArray(round.faces) && round.faces.length === 2
    && round.faces.every(face => Number.isInteger(face) && face >= 1 && face <= 6)
    && typeof round.overheard === 'boolean'
    && (round.kept === null ? round.payout === null || round.payout === cashOut(round)
      : [0, 1].includes(round.kept) && round.payout === (diceTotal(round) >= diceRules.pressTarget ? diceRules.pressPrize : 0));
}
