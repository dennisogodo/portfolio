import type { GameId } from './types';

/** The default Boardman rules, shown in the app. Keep in step with the engines. */
export const RULES: Record<GameId, { heading: string; text: string }[]> = {
  chess: [
    { heading: 'Goal', text: 'Checkmate your opponent. Standard international rules, including castling, en passant and promotion.' },
    { heading: 'Clock', text: 'Each player has one clock for the whole game. If yours runs out you lose, unless your opponent has only a king left, which is a draw.' },
    { heading: 'Draws', text: 'Stalemate, insufficient material, the same position three times, fifty moves without a capture or pawn move, or by agreement.' },
  ],
  ludo: [
    { heading: 'Goal', text: 'Be first to bring all four tokens home.' },
    { heading: 'Rolling', text: 'One die. A six brings a token out of the yard and earns another roll. Three sixes in a row end your turn.' },
    { heading: 'Capturing', text: 'Land on an opponent to send that token back to its yard and roll again. Start squares and star squares are safe. Tokens never block the track.' },
    { heading: 'Home', text: 'You need the exact number to reach home. Bringing a token home earns another roll.' },
    { heading: 'Seats', text: 'Two players sit opposite each other. The first player to finish wins and the game ends.' },
  ],
  whot: [
    { heading: 'Goal', text: 'Be first to play all your cards. Match the shape or the number of the call card, or draw one card from the market.' },
    { heading: '1: Hold On', text: 'Play again.' },
    { heading: '2: Pick Two and 5: Pick Three', text: 'The next player picks that many cards, or defends with the same number and passes on the combined total.' },
    { heading: '8: Suspension', text: 'The next player misses a turn. With two players, you play again.' },
    { heading: '14: General Market', text: 'Everyone else picks one card and you play again.' },
    { heading: '20: Whot', text: 'Play on anything except a pick penalty, and choose the shape you need.' },
    { heading: 'Market finished', text: 'If the market runs out, the lowest hand wins. Star cards count double and Whot counts 20. Equal lowest hands share the win.' },
  ],
  ayo: [
    { heading: 'Goal', text: 'Capture more seeds than your opponent. There are 48 seeds; capturing 25 wins at once.' },
    { heading: 'Sowing', text: 'Pick up all the seeds in one of your pits and drop them one by one counter-clockwise, skipping the pit you started from.' },
    { heading: 'Capturing', text: 'If your last seed makes exactly 2 or 3 in an opponent’s pit you capture them, together with any unbroken run of 2s and 3s just before it. You cannot capture every seed your opponent has.' },
    { heading: 'Feeding', text: 'If your opponent has no seeds you must play a move that gives them some, if you can.' },
    { heading: 'Ending', text: 'If a player cannot move, or 100 turns pass without a capture, each side keeps the seeds in its own pits. 24 each is a draw.' },
    { heading: 'Relay variant', text: 'When a room uses relay rules, sowing continues from each occupied pit you finish in. Ending in an empty pit on your own side captures it and the pit opposite.' },
  ],
  scrabble: [
    { heading: 'Goal', text: 'Score the most points by building connected words on the 15 by 15 board.' },
    { heading: 'Turns', text: 'Place tiles in one line, exchange tiles (with at least seven in the bag), or pass. The first word covers the centre star.' },
    { heading: 'Words', text: 'Every new word is checked against the Boardman English word list. An invalid word is refused and you can try again.' },
    { heading: 'Bonus', text: 'Using all seven tiles earns 50 extra points. Blanks score zero.' },
    { heading: 'Ending', text: 'The game ends when a player uses their last tile with the bag empty, or after repeated scoreless turns (six, or two per player). Unplayed tiles are deducted; the player who went out gains them.' },
  ],
  monopoly: [
    { heading: 'Goal', text: 'Be the last player solvent, or hold the highest net worth when the round limit is reached.' },
    { heading: 'Property', text: 'Buy the space you land on or it goes to auction. Own a full colour group to double base rent and build evenly, up to a hotel. The bank holds 32 houses and 12 hotels.' },
    { heading: 'Jail', text: 'Leave by paying 50, using a card, or rolling doubles. After three failed rolls you pay 50 and move. Three doubles in one turn sends you to jail.' },
    { heading: 'Mortgages', text: 'Mortgage for half the price. Lifting a mortgage costs 10% extra. No transfer fee applies in trades.' },
    { heading: 'Debts and bankruptcy', text: 'Sell buildings or mortgage to pay. A bankrupt player’s property goes to the creditor, or back to the market if the bank is owed.' },
    { heading: 'Rest Stop', text: 'Nothing happens there. No cash jackpot.' },
  ],
};
