## Game Rules

The rules of Powers of Exponent 2 are as follows:

### Setup

- The game is played on a rectangular grid of width 7 and height 7
- The game starts with an empty grid
- **Player 1** starts with a score of 0
- **Player 2** starts with a handicap of 7 points. It is a whole number, so a full board can leave the players level, and that game is a draw. Until the engine settled on 7, the standard handicap was 5.5, which could never draw; rated games played then keep it.

This is the standard game, and the only one that can be rated. A casual game may instead be played on any odd square board from 3×3 to 11×11, with Player 2's handicap anywhere from 0 to 20 points in half-point steps, and under another base (below). A game against another player and the analysis board may take any of those sizes and bases; the bot offers 3×3, 5×5 and 7×7 under base 2, the games the engine plays. A board's default handicap is the standard 7 on 7×7, 8 on 5×5 and 7 on 3×3: perfect play leaves Player 1 exactly that far ahead on the two smaller boards, so perfect play on them is a draw. 9×9 and 11×11 have no default of their own yet and start at the standard 7. Squares are named by file letter and rank from `a1`, so the far corner of 11×11 is `k11`.

### Gameplay

- Players alternate turns, with **Player 1** going first
- On each turn, a player places their digit (1 or 2, matching their player number) in an empty cell
- The game continues until the board is completely filled (winner is the player with the higher score)

### Scoring System

The total score is the sum of all individual line scores, calculated as follows:

**Line Score Formula:** For a contiguous line of length X: **2^(X-1)**

Examples:

- Line of 1 piece: 2^0 = 1 point
- Line of 2 pieces: 2^1 = 2 points
- Line of 3 pieces: 2^2 = 4 points
- Line of 4 pieces: 2^3 = 8 points
- Line of 5 pieces: 2^4 = 16 points

### Other bases

A casual game may replace the 2 in the formula with another base _b_, so a line of X pieces is worth **b^(X-1)**. The base is a decimal from 1 to 4 with at most two places, such as 1.7 or 3, or one of these constants:

| Constant         | Symbol | Value   | Offered as |
| ---------------- | ------ | ------- | ---------- |
| plastic number   | ρ      | 1.3247… | typed only |
| square root of 2 | √2     | 1.4142… | a chip     |
| golden ratio     | φ      | 1.6180… | a chip     |
| silver ratio     | 1+√2   | 2.4142… | typed only |
| Euler's number   | e      | 2.7182… | a chip     |
| pi               | π      | 3.1415… | a chip     |

Under base 1 every line is worth 1 however long, so pieces are worth more apart; under a base below 2, joining two lines can lose points; under 4 the longest line usually decides the game. Scores under any base but a whole number are fractions of a point. The winner is still settled exactly: each total is a whole-number combination of powers of the base, compared in exact arithmetic for a decimal, through the constant's own equation for √2, φ, ρ and 1+√2, and to 80 digits for e and π, which satisfy no such equation, so their totals tie only when they come from the same lines. So a game can be drawn under any handicap, but never by rounding. Only base 2 can be rated.

### Scoring Rules

1. **Directions:** Lines are counted in all four directions:
   - Horizontal
   - Vertical
   - Diagonal (both directions)

2. **Maximal Lines Only:** Every maximal contiguous line counts. Shorter lines that are subsets of a maximal line in the same direction are not counted separately.

3. **Overlapping Lines:** Lines can overlap as long as they are not subsets of each other. One piece can count for multiple lines in different directions.

4. **Single Pieces:** If a piece does not form part of any line (length ≥ 2), it counts as a line of length 1 (worth 1 point). However, do NOT count a piece as length 1 if it's already part of another line.

5. **Recalculation:** The score is recalculated each turn from scratch based on the current board position (not incremental).

### Winning Condition

When the board fills completely, the player with the higher total score wins. A half-point handicap means a full board always has a winner; with a whole-point handicap, equal totals are a draw.
