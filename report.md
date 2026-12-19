# Coach test run

10 of 18 failed.

| Case | Result | Notes |
|---|---|---|
| opera-mistake | FAIL | a board command was rejected; standard: board: names a move to d7 that is not drawn; standard: board: draws a move to e5 it never mentions |
| opera-why-b5 | FAIL | standard: board: draws a move to a6 it never mentions |
| opera-sequence | pass |  |
| opera-alternative | pass |  |
| opera-finish | pass |  |
| opera-followup | FAIL | standard: board: names a move to d8 that is not drawn |
| century-mistake | FAIL | standard: board: draws a move to e2 it never mentions |
| century-sacrifice | FAIL | standard: board: draws a move to g1 it never mentions; standard: board: draws a move to e2 it never mentions; standard: board: draws a move to f1 it never mentions; standard: board: draws a move to d4 it never mentions; standard: board: draws a move to c3 it never mentions |
| century-instead | FAIL | standard: board: names a move to c4 that is not drawn |
| century-vague | FAIL | a board command was rejected; standard: board: draws a move to e2 it never mentions |
| qf6-summary | FAIL | standard: board: draws a move to e7 it never mentions |
| qf6-showing | pass |  |
| qf6-confirm | FAIL | standard: board: draws a move to e7 it never mentions |
| rxd4-how | FAIL | standard: board: names a move to d7 that is not drawn; standard: board: draws a move to e4 it never mentions |
| rxd4-what | pass |  |
| rxd4-seq | pass |  |
| g5-black | pass |  |
| g5-first | pass |  |

## opera-mistake: FAIL

**Asked:** What was wrong with Black's third move? Show me.

**Coach:** Bishop to g4 wasn't a blunder, but it gave White an easy edge. After 3. d4, Black does better with 3...exd4 or 3...Nd7. Here Black's bishop takes the knight on f3 and White's queen recaptures with tempo.

**Board commands:** show 3. d4 | compare 3... Bg4 3... exd4 | play 4. dxe5 Bxf3 5. Qxf3 dxe5

**Board:** ply 5, arrows: c8-g4 red, e5-d4 blue

**Status:** Tokens: 1443 in, 11419 cached, 441 out. Showed 2 things on the board. 1 board command(s) ignored.

![board](opera-mistake.png)

## opera-why-b5: FAIL

**Asked:** Why was nine b5 bad?

**Coach:** Nine b5 was bad because it opened lines against Black's own king, which was still in the centre. After knight takes b5 and pawn takes b5, bishop takes b5 is check and Black's pieces are tied up.

**Board commands:** show 9... b5 | compare 9... b5 9... Na6 | variation 10. Nxb5

**Board:** ply 18, arrows: b7-b5 red, b8-a6 blue, c3-b5 gold

**Status:** Tokens: 2151 in, 22838 cached, 537 out. Showed 3 things on the board.

![board](opera-why-b5.png)

## opera-sequence: pass

**Asked:** Show me the sequence starting with knight takes b5.

**Coach:** Knight takes b5 sacrifices a piece for two pawns and an attack on the exposed Black king. The sequence is: knight takes b5, pawn takes b5, bishop takes b5 check, knight b8 to d7, castle queenside, rook to d8, rook takes d7, rook takes d7. White has given up a knight for two pawns, but Black's king is stuck in the centre and under heavy pressure.

**Board commands:** show before 10. Nxb5 | play 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7

**Board:** ply 18, arrows: c3-b5 gold

**Status:** Tokens: 630 in, 11419 cached, 466 out. Showed 2 things on the board.

![board](opera-sequence.png)

## opera-alternative: pass

**Asked:** What should Black have played instead of nine b5?

**Coach:** Black should have played knight to a6. It covers b4 and c7, and it stops 9...b5 from walking into the knight sacrifice. After 9...b5, White played knight takes b5, and cxb5 bishop takes b5 check opened the king and left Black far behind.

**Board commands:** show 9... b5 | compare 9... b5 9... Na6

**Board:** ply 18, arrows: b7-b5 red, b8-a6 blue

**Status:** Tokens: 2182 in, 22838 cached, 513 out. Showed 2 things on the board.

![board](opera-alternative.png)

## opera-finish: pass

**Asked:** Show me how the game ended from move sixteen.

**Coach:** The finish is Qb8+, Nxb8, Rd8#. I'll show it from before move 16. The game goes 16. Qb8+ Nxb8 17. Rd8#, so Black's knight is forced to take the queen and the rook then mates on the back rank.

**Board commands:** show before 16. Qb8+ | play 16. Qb8+ Nxb8 17. Rd8#

**Board:** ply 30, arrows: b3-b8 gold

**Status:** Tokens: 619 in, 11419 cached, 131 out. Showed 2 things on the board.

![board](opera-finish.png)

## opera-followup: FAIL

**Asked:** That's the wrong move on the board.

**Coach:** The position on the board is after 15... Nxd7, which is the one Qb8+ is played from, so that's the right starting point. Queen to b8, check, forces Black's knight to take it, and rook to d8 is then mate.

**Board commands:** show 15... Nxd7 | compare 16. Qb8+

**Board:** ply 30, arrows: b3-b8 blue

**Status:** Tokens: 1156 in, 11419 cached, 355 out. Showed 2 things on the board.

![board](opera-followup.png)

## century-mistake: FAIL

**Asked:** Was eleven bishop g5 a mistake? Show me the better move.

**Coach:** Yes, Bg5 was a mistake. It left your queen on c5 open to the reply knight to a4, which hits the queen and the c3 knight and gave Black a clear edge.

**Board commands:** show 11. Bg5 | compare 11. Bg5 11. Be2 | variation 11... Na4

**Board:** ply 21, arrows: f4-g5 red, f1-e2 blue, b6-a4 gold

**Status:** Tokens: 1561 in, 17567 cached, 523 out. Showed 3 things on the board.

![board](century-mistake.png)

## century-sacrifice: FAIL

**Asked:** Explain the queen sacrifice and show me the line.

**Coach:** The queen sacrifice is 17... Be6, which leaves the queen on b6 to be taken. After 18. Bxb6 Black plays bishop takes c4 with check and then keeps checking with the knight.

**Board commands:** show before 17... Be6 | play 17... Be6 18. Bxb6 Bxc4+ 19. Kg1 Ne2+ 20. Kf1 Nxd4+ 21. Kg1 Ne2+ 22. Kf1 Nc3+ 23. Kg1 axb6

**Board:** ply 33, arrows: g4-e6 gold

**Status:** Tokens: 2150 in, 35134 cached, 923 out. Showed 2 things on the board.

![board](century-sacrifice.png)

## century-instead: FAIL

**Asked:** What could White have done instead of eighteen bishop takes b6?

**Coach:** Better was queen takes c3. After bishop takes b6, Black plays bishop takes c4 with check and keeps the knight on c3 attacking, so White loses more material. Queen takes c3 removes that knight at once.

**Board commands:** show before 18. Bxb6 | compare 18. Bxb6 18. Qxc3

**Board:** ply 35, arrows: c5-b6 red, a3-c3 blue

**Status:** Tokens: 1922 in, 35134 cached, 357 out. Showed 2 things on the board.

![board](century-instead.png)

## century-vague: FAIL

**Asked:** What about the night on a four?

**Coach:** Knight to a4 was a strong reply to 11. Bg5. It attacks your queen on c5 and the pawn on b2 at once.

**Board commands:** show 11... Na4 | compare 11. Bg5 11. Be2 | variation 11... Na4

**Board:** ply 22, arrows: c3-a4 gold

**Status:** Tokens: 3577 in, 35134 cached, 619 out. Showed 2 things on the board. 1 board command(s) ignored.

![board](century-vague.png)

## qf6-summary: FAIL

**Asked:** Give me a summary of the game.

**Coach:** White won, and the turning point came at move 9, where Black played queen to f6 and missed that White's bishop on f4 was no longer attacked by anything. Black's queen move walked into queen to a4, check, and White was winning.

**Board commands:** show 9... Qf6 | compare 9... Qf6 9... Ne7 | variation 10. Qa4+

**Board:** ply 18, arrows: d8-f6 red, g8-e7 blue, d1-a4 gold

**Status:** Tokens: 376 in, 0 cached, 155 out. Showed 3 things on the board.

![board](qf6-summary.png)

## qf6-showing: pass

**Asked:** No, what are you showing me on the screen?

**Coach:** The red arrow is Black's queen going to f6, the blue arrow is the better knight to e7, and the gold arrow is your queen to a4, check.

**Board commands:** show 9... Qf6 | compare 9... Qf6 9... Ne7 | variation 10. Qa4+

**Board:** ply 18, arrows: d8-f6 red, g8-e7 blue, d1-a4 gold

**Status:** Tokens: 901 in, 13500 cached, 538 out. Showed 3 things on the board.

![board](qf6-showing.png)

## qf6-confirm: FAIL

**Asked:** So the queen went to the wrong place?

**Coach:** Yes, queen to f6 was the mistake, because it left Black with no good answer to queen to a4, check. Knight to c6 is the only block, and it's pinned to the king.

**Board commands:** show 9... Qf6 | compare 9... Qf6 9... Ne7 | variation 10. Qa4+ Nc6 11. Nxc6

**Board:** ply 18, arrows: d8-f6 red, g8-e7 blue, d1-a4 gold, b4-c6 gold, e5-c6 gold

**Status:** Tokens: 1422 in, 13500 cached, 552 out. Showed 3 things on the board.

![board](qf6-confirm.png)

## rxd4-how: FAIL

**Asked:** So how was the game?

**Coach:** The game was roughly equal until move 11, and that was your biggest missed chance. After Black's knight to d7, the bishop on g7 was hanging, and queen takes g7 would have given you a winning position.

**Board commands:** show before 11. Qe4 | compare 11. Qe4 11. Qxg7

**Board:** ply 21, arrows: e5-e4 red, e5-g7 blue

**Status:** Tokens: 1295 in, 16437 cached, 505 out. Showed 2 things on the board.

![board](rxd4-how.png)

## rxd4-what: pass

**Asked:** What could White play after that, exactly?

**Coach:** Taking on g7 wins the bishop and keeps the queen safe, and Black can't punish it. The line runs: queen takes g7, rook to f8, White castles, knight to f6, pawn to d5, queen to d7, queen to h6, Black castles long, queen to f4. White ends a bishop up with a safe king.

**Board commands:** show before 11. Qe4 | play 11. Qxg7 Rf8 12. O-O Nf6 13. d5 Qd7 14. Qh6 O-O-O 15. Qf4

**Board:** ply 20, arrows: e5-g7 gold

**Status:** Tokens: 1159 in, 16437 cached, 566 out. Showed 2 things on the board.

![board](rxd4-what.png)

## rxd4-seq: pass

**Asked:** Please show me the sequence step by step.

**Coach:** Here is the main line from that position. White takes on g7, Black's rook goes to f8, White develops the bishop to e3, Black plays pawn to e5, White castles long, Black's queen goes to h4, White plays pawn to g3, and Black's queen goes to h5. White stays a bishop up.

**Board commands:** show before 11. Qe4 | play 11. Qxg7 Rf8 12. Be3 e5 13. O-O-O Qh4 14. g3 Qh5

**Board:** ply 20, arrows: e5-g7 gold

**Status:** Tokens: 1777 in, 16437 cached, 364 out. Showed 2 things on the board.

![board](rxd4-seq.png)

## g5-black: pass

**Asked:** So how was the game from Black's perspective?

**Coach:** Black's decisive mistake was 16... g5. It kicked your rook on f4, but it left the bishop on f6 attacked twice, and you won it with rook takes f6. Better was bishop to g5, which keeps Black only a little worse.

**Board commands:** show 16... g5 | compare 16... g5 16... Bg5 | variation 17. Rxf6

**Board:** ply 32, arrows: g6-g5 red, f6-g5 blue, f4-f6 gold

**Status:** Tokens: 1634 in, 15880 cached, 650 out. Showed 3 things on the board.

![board](g5-black.png)

## g5-first: pass

**Asked:** When was Black's first mistake?

**Coach:** Black's first real mistake was 11... Rc8, which let White's advantage grow from small to clear. Better was knight to d4, hitting the bishop on f3 and the queen's side of White's position.

**Board commands:** show 11... Rc8 | compare 11... Rc8 11... Nd4

**Board:** ply 22, arrows: a8-c8 red, c6-d4 blue

**Status:** Tokens: 1512 in, 15880 cached, 308 out. Showed 2 things on the board.

![board](g5-first.png)
