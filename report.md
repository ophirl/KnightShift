# Coach test run

0 of 18 failed.

| Case | Result | Notes |
|---|---|---|
| opera-mistake | pass |  |
| opera-why-b5 | pass |  |
| opera-sequence | pass |  |
| opera-alternative | pass |  |
| opera-finish | pass |  |
| opera-followup | pass |  |
| century-mistake | pass |  |
| century-sacrifice | pass |  |
| century-instead | pass |  |
| century-vague | pass |  |
| qf6-summary | pass |  |
| qf6-showing | pass |  |
| qf6-confirm | pass |  |
| rxd4-how | pass |  |
| rxd4-what | pass |  |
| rxd4-seq | pass |  |
| g5-black | pass |  |
| g5-first | pass |  |

## opera-mistake: pass

**Asked:** What was wrong with Black's third move? Show me.

**Coach:** Bishop to g4 on move three was a small inaccuracy; better was pawn takes on d4. After the bishop move, White plays pawn takes on e5, and Black ends up a bit worse in the lines that follow.

**Board commands (as run):** show 3... Bg4 | compare 3... Bg4 3... exd4 | variation dxe5

**Board:** ply 6, arrows: c8-g4 red, e5-d4 blue, d4-e5 gold

**Status:** Tokens: 1465 in, 11718 cached, 430 out. Showed 3 things on the board.

<details><summary>Raw reply</summary>

```
 Bishop to g4 on move three was a small inaccuracy; better was pawn takes on d4. After the bishop move, White plays pawn takes on e5, and Black ends up a bit worse in the lines that follow. Black's centre has already been challenged, so the pin on the knight doesn't gain anything. Taking on d4 keeps Black close to level.

'''
show 3... Bg4
compare 3... Bg4 3... exd4
variation 4. dxe5
''' 
```
</details>

![board](opera-mistake.png)

## opera-why-b5: pass

**Asked:** Why was nine b5 bad?

**Coach:** Pawn to b5 on move nine was the mistake; better was knight to a6. It leaves the pawn open to knight takes b5, and after cxb5 bishop takes b5 is check.

**Board commands (as run):** show 9... b5 | compare 9... b5 9... Na6 | variation Nxb5 cxb5 Bxb5+

**Board:** ply 18, arrows: b7-b5 red, b8-a6 blue, c3-b5 gold, c6-b5 gold, c4-b5 gold

**Status:** Tokens: 2063 in, 23436 cached, 581 out. Showed 3 things on the board.

<details><summary>Raw reply</summary>

```
 Pawn to b5 on move nine was the mistake; better was knight to a6. It leaves the pawn open to knight takes b5, and after cxb5 bishop takes b5 is check. Black is a piece down for a pawn, with the king stuck in the centre and a strong attack against it.

'''
show 9... b5
compare 9... b5 9... Na6
variation 10. Nxb5 cxb5 11. Bxb5+
''' 
```
</details>

![board](opera-why-b5.png)

## opera-sequence: pass

**Asked:** Show me the sequence starting with knight takes b5.

**Coach:** Here is the line from the game: knight takes b5, then Black takes back with the c-pawn, bishop takes b5 with check, and Black blocks with knight to d7. White castles long, Black puts the rook on d8, and then rook takes d7 and rook takes d7.

**Board commands (as run):** show before 10. Nxb5 | play 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7

**Board:** ply 18, arrows: c3-b5 gold

**Status:** Tokens: 647 in, 11718 cached, 467 out. Showed 2 things on the board.

<details><summary>Raw reply</summary>

```
Here is the line from the game: knight takes b5, then Black takes back with the c-pawn, bishop takes b5 with check, and Black blocks with knight to d7. White castles long, Black puts the rook on d8, and then rook takes d7 and rook takes d7. White has won a pawn and has a big lead in development.

'''viewer
show before 10. Nxb5
play 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7
''' 
```
</details>

![board](opera-sequence.png)

## opera-alternative: pass

**Asked:** What should Black have played instead of nine b5?

**Coach:** Pawn to b5 on move nine was the mistake; better was knight to a6. The pawn push opened the queenside, and knight takes b5 won a pawn and kept the attack going. Knight to a6 develops a piece and covers b4 and c5.

**Board commands (as run):** show 9... b5 | compare 9... b5 9... Na6 | variation Nxb5

**Board:** ply 18, arrows: b7-b5 red, b8-a6 blue, c3-b5 gold

**Status:** Tokens: 2056 in, 23436 cached, 559 out. Showed 3 things on the board.

<details><summary>Raw reply</summary>

```
 Pawn to b5 on move nine was the mistake; better was knight to a6. The pawn push opened the queenside, and knight takes b5 won a pawn and kept the attack going. Knight to a6 develops a piece and covers b4 and c5. White keeps an edge, but Black stays in the game.

'''
show 9... b5
compare 9... b5 9... Na6
variation 10. Nxb5
''' 
```
</details>

![board](opera-alternative.png)

## opera-finish: pass

**Asked:** Show me how the game ended from move sixteen.

**Coach:** From move 16, White sacrifices the queen: queen to b8, check, forces Black's knight to take on b8. Then rook to d8 is checkmate, because the rook on d1 had the open d-file and Black's king had no escape.

**Board commands (as run):** show before 16. Qb8+ | play 16. Qb8+ Nxb8 17. Rd8#

**Board:** ply 30, arrows: b3-b8 gold

**Status:** Tokens: 627 in, 11718 cached, 306 out. Showed 2 things on the board.

<details><summary>Raw reply</summary>

```
From move 16, White sacrifices the queen: queen to b8, check, forces Black's knight to take on b8. Then rook to d8 is checkmate, because the rook on d1 had the open d-file and Black's king had no escape.

'''
show before 16. Qb8+
play 16. Qb8+ Nxb8 17. Rd8#
''' 
```
</details>

![board](opera-finish.png)

## opera-followup: pass

**Asked:** That's the wrong move on the board.

**Coach:** Do you mean Black's knight taking on d7 on move 15, or the queen sacrifice line I just played from here?

**Board commands (as run):** none

**Board:** ply 30, arrows: b3-b8 gold

**Status:** Tokens: 1147 in, 11718 cached, 367 out.

<details><summary>Raw reply</summary>

```
Do you mean Black's knight taking on d7 on move 15, or the queen sacrifice line I just played from here? 
```
</details>

![board](opera-followup.png)

## century-mistake: pass

**Asked:** Was eleven bishop g5 a mistake? Show me the better move.

**Coach:** Yes, bishop to g5 on move 11 was a mistake; better was bishop to e2. After Bg5, knight to a4 hits your queen on c5 and your pieces get tangled. Black wins a pawn and keeps the initiative, while Be2 develops and keeps the position level.

**Board commands (as run):** show 11. Bg5 | compare 11. Bg5 11. Be2 | variation Na4

**Board:** ply 21, arrows: f4-g5 red, f1-e2 blue, b6-a4 gold

**Status:** Tokens: 1601 in, 20158 cached, 556 out. Showed 3 things on the board.

<details><summary>Raw reply</summary>

```
 Yes, bishop to g5 on move 11 was a mistake; better was bishop to e2. After Bg5, knight to a4 hits your queen on c5 and your pieces get tangled. Black wins a pawn and keeps the initiative, while Be2 develops and keeps the position level.

'''
show 11. Bg5
compare 11. Bg5 11. Be2
variation 11... Na4
''' 
```
</details>

![board](century-mistake.png)

## century-sacrifice: pass

**Asked:** Explain the queen sacrifice and show me the line.

**Coach:** The queen sacrifice is Black's bishop to e6 on move 17, which leaves the queen on b6 to be taken. After bishop takes b6, bishop takes c4 is check and the knight on c3 starts a series of checks that wins back the material and more. The moves are bishop to e6, bishop takes b6, bishop takes c4 check, king g1, knight to e2 check, king f1, knight takes d4 (a discovered check from the bishop), king g1, knight to e2 check, king f1, knight to c3 (a discovered check), king g1, and pawn takes b6, leaving Black a rook and a bishop up.

**Board commands (as run):** show before 17... Be6 | play 17... Be6 18. Bxb6 Bxc4+ 19. Kg1 Ne2+ 20. Kf1 Nxd4+ 21. Kg1 Ne2+ 22. Kf1 Nc3+ 23. Kg1 axb6

**Board:** ply 33, arrows: g4-e6 gold

**Status:** Tokens: 631 in, 20158 cached, 931 out. Showed 2 things on the board.

<details><summary>Raw reply</summary>

```
The queen sacrifice is Black's bishop to e6 on move 17, which leaves the queen on b6 to be taken. After bishop takes b6, bishop takes c4 is check and the knight on c3 starts a series of checks that wins back the material and more. The moves are bishop to e6, bishop takes b6, bishop takes c4 check, king g1, knight to e2 check, king f1, knight takes d4 (a discovered check from the bishop), king g1, knight to e2 check, king f1, knight to c3 (a discovered check), king g1, and pawn takes b6, leaving Black a rook and a bishop up.

'''viewer
show before 17... Be6
play 17... Be6 18. Bxb6 Bxc4+ 19. Kg1 Ne2+ 20. Kf1 Nxd4+ 21. Kg1 Ne2+ 22. Kf1 Nc3+ 23. Kg1 axb6
''' 
```
</details>

![board](century-sacrifice.png)

## century-instead: pass

**Asked:** What could White have done instead of eighteen bishop takes b6?

**Coach:** Bishop takes b6 on move eighteen was the mistake; better was queen takes c3. Taking the b6 queen lets Black play bishop takes c4 with check and the knight checks that follow, and White ends up two pieces down. Queen takes c3 removes the knight, and after queen takes c5, d takes c5, bishop takes c3, White is still worse but far better off than in the game.

**Board commands (as run):** show before 18. Bxb6 | compare 18. Bxb6 18. Qxc3 | variation Bxc4+ | variation Qxc5 dxc5 Bxc3

**Board:** ply 35, arrows: c5-b6 red, a3-c3 blue, e6-c4 gold, b6-c5 gold, d4-c5 gold, g7-c3 gold

**Status:** Tokens: 2334 in, 40316 cached, 556 out. Showed 4 things on the board.

<details><summary>Raw reply</summary>

```
 Bishop takes b6 on move eighteen was the mistake; better was queen takes c3. Taking the b6 queen lets Black play bishop takes c4 with check and the knight checks that follow, and White ends up two pieces down. Queen takes c3 removes the knight, and after queen takes c5, d takes c5, bishop takes c3, White is still worse but far better off than in the game.

'''
show before 18. Bxb6
compare 18. Bxb6 18. Qxc3
''' 
```
</details>

![board](century-instead.png)

## century-vague: pass

**Asked:** What about the night on a four?

**Coach:** The knight on a4 was the punishing reply to bishop to g5 on move 11, which was the real mistake; better was bishop to e2. Na4 attacks your queen on c5, and the knight on c3 and the pawn on b2 are loose too.

**Board commands (as run):** show 11. Bg5 | compare 11. Bg5 11. Be2 | variation Na4

**Board:** ply 21, arrows: f4-g5 red, f1-e2 blue, b6-a4 gold

**Status:** Tokens: 1921 in, 40316 cached, 725 out. Showed 3 things on the board.

<details><summary>Raw reply</summary>

```
 The knight on a4 was the punishing reply to bishop to g5 on move 11, which was the real mistake; better was bishop to e2. Na4 attacks your queen on c5, and the knight on c3 and the pawn on b2 are loose too. After that you were clearly worse.

'''
show 11. Bg5
compare 11. Bg5 11. Be2
variation 11... Na4
''' 
```
</details>

![board](century-vague.png)

## qf6-summary: pass

**Asked:** Give me a summary of the game.

**Coach:** White won a Caro-Kann, and the game turned on move 9, when Black played queen to f6 and allowed Qa4+ with a winning attack. Black's queen came out to attack the f4 bishop, but it left the knight on b4 undefended. Better for Black was knight to e7.

**Board commands (as run):** show 9... Qf6 | compare 9... Qf6 9... Ne7 | variation Qa4+

**Board:** ply 18, arrows: d8-f6 red, g8-e7 blue, d1-a4 gold

**Status:** Tokens: 376 in, 0 cached, 154 out. Showed 3 things on the board.

<details><summary>Raw reply</summary>

```
White won a Caro-Kann, and the game turned on move 9, when Black played queen to f6 and allowed Qa4+ with a winning attack. Black's queen came out to attack the f4 bishop, but it left the knight on b4 undefended. Better for Black was knight to e7.

Want to see move 9, where queen to f6 gave White a decisive advantage?

'''viewer
show 9... Qf6
compare 9... Qf6 9... Ne7
''' 
```
</details>

![board](qf6-summary.png)

## qf6-showing: pass

**Asked:** No, what are you showing me on the screen?

**Coach:** The board shows the position after queen to f6 on move 9. The red arrow is that queen move, the blue arrow is the better knight to e7, and the gold arrow is queen to a4, check.

**Board commands (as run):** show 9... Qf6 | compare 9... Qf6 9... Ne7 | variation Qa4+

**Board:** ply 18, arrows: d8-f6 red, g8-e7 blue, d1-a4 gold

**Status:** Tokens: 902 in, 14355 cached, 480 out. Showed 3 things on the board.

<details><summary>Raw reply</summary>

```
The board shows the position after queen to f6 on move 9. The red arrow is that queen move, the blue arrow is the better knight to e7, and the gold arrow is queen to a4, check. That check hits the king and, with the knight on b4 loose, wins material.

'''viewer
show 9... Qf6
compare 9... Qf6 9... Ne7
variation 10. Qa4+
''' 
```
</details>

![board](qf6-showing.png)

## qf6-confirm: pass

**Asked:** So the queen went to the wrong place?

**Coach:** Yes, queen to f6 on move 9 was the wrong square; better was knight to e7. It left the b4 knight and the king in trouble, since queen to a4 is check and after knight to c6 the knight takes c6, winning material because the queen on f6 no longer covers the back rank.

**Board commands (as run):** show 9... Qf6 | compare 9... Qf6 9... Ne7 | variation Qa4+ Nc6

**Board:** ply 18, arrows: d8-f6 red, g8-e7 blue, d1-a4 gold, b4-c6 gold

**Status:** Tokens: 1402 in, 14355 cached, 138 out. Showed 3 things on the board.

<details><summary>Raw reply</summary>

```
Yes, queen to f6 on move 9 was the wrong square; better was knight to e7. It left the b4 knight and the king in trouble, since queen to a4 is check and after knight to c6 the knight takes c6, winning material because the queen on f6 no longer covers the back rank.

'''viewer
show 9... Qf6
compare 9... Qf6 9... Ne7
variation 10. Qa4+
''' 
```
</details>

![board](qf6-confirm.png)

## rxd4-how: pass

**Asked:** So how was the game?

**Coach:** Queen to e4 on move 11 was the biggest miss; better was queen takes g7. Black's knight to d7 had left the bishop on g7 undefended, so taking it wins a bishop and leaves you clearly winning. Queen to e4 gave that up and the game turned equal.

**Board commands (as run):** show 11. Qe4 | compare 11. Qe4 11. Qxg7

**Board:** ply 21, arrows: e5-e4 red, e5-g7 blue

**Status:** Tokens: 1508 in, 16916 cached, 738 out. Showed 2 things on the board.

<details><summary>Raw reply</summary>

```
 Queen to e4 on move 11 was the biggest miss; better was queen takes g7. Black's knight to d7 had left the bishop on g7 undefended, so taking it wins a bishop and leaves you clearly winning. Queen to e4 gave that up and the game turned equal.

'''
show 11. Qe4
compare 11. Qe4 11. Qxg7
''' 
```
</details>

![board](rxd4-how.png)

## rxd4-what: pass

**Asked:** What could White play after that, exactly?

**Coach:** After queen takes g7, Black's rook has to go to f8, and White is a bishop up with a clear advantage. Then White castles, Black plays knight to f6, White plays pawn to d5, and Black answers queen to d7.

**Board commands (as run):** show before 11. Qe4 | play 11. Qxg7 Rf8 12. O-O Nf6 13. d5 Qd7

**Board:** ply 20, arrows: none

**Status:** Tokens: 1150 in, 16916 cached, 396 out. Showed 2 things on the board.

<details><summary>Raw reply</summary>

```
After queen takes g7, Black's rook has to go to f8, and White is a bishop up with a clear advantage. Then White castles, Black plays knight to f6, White plays pawn to d5, and Black answers queen to d7.

'''
show before 11. Qe4
play 11. Qxg7 Rf8 12. O-O Nf6 13. d5 Qd7
''' 
```
</details>

![board](rxd4-what.png)

## rxd4-seq: pass

**Asked:** Please show me the sequence step by step.

**Coach:** Here is the line again, from before queen to e4. Queen takes g7 wins the bishop, and Black's rook goes to f8. White castles, Black plays knight to f6, and White pushes pawn to d5. Black answers with queen to d7, and White stays a bishop up.

**Board commands (as run):** show before 11. Qe4 | play 11. Qxg7 Rf8 12. O-O Nf6 13. d5 Qd7

**Board:** ply 20, arrows: e5-g7 gold

**Status:** Tokens: 1709 in, 16916 cached, 140 out. Showed 2 things on the board.

<details><summary>Raw reply</summary>

```
Here is the line again, from before queen to e4. Queen takes g7 wins the bishop, and Black's rook goes to f8. White castles, Black plays knight to f6, and White pushes pawn to d5. Black answers with queen to d7, and White stays a bishop up.

'''
show before 11. Qe4
play 11. Qxg7 Rf8 12. O-O Nf6 13. d5 Qd7
''' 
```
</details>

![board](rxd4-seq.png)

## g5-black: pass

**Asked:** So how was the game from Black's perspective?

**Coach:** Black's decisive mistake was pawn to g5 on move 16; better was bishop to g5. The pawn push kicks the rook but leaves the bishop on f6 overloaded, so knight takes f6 or rook takes f6 wins a piece. After bishop to g5 Black stays in the game.

**Board commands (as run):** show 16... g5 | compare 16... g5 16... Bg5 | variation Rxf6 | variation Nxf6+ Rxf6

**Board:** ply 32, arrows: g6-g5 red, f6-g5 blue, f4-f6 gold, d5-f6 gold, e6-f6 gold

**Status:** Tokens: 1619 in, 16055 cached, 629 out. Showed 4 things on the board.

<details><summary>Raw reply</summary>

```
 Black's decisive mistake was pawn to g5 on move 16; better was bishop to g5. The pawn push kicks the rook but leaves the bishop on f6 overloaded, so knight takes f6 or rook takes f6 wins a piece. After bishop to g5 Black stays in the game.

'''
show 16... g5
compare 16... g5 16... Bg5
variation 17. Rxf6
''' 
```
</details>

![board](g5-black.png)

## g5-first: pass

**Asked:** When was Black's first mistake?

**Coach:** Black's first real slip was rook to c8 on move 11; better was knight to d4. The rook move does nothing about White's knight on d5, and the position went from roughly equal to a clear White edge. Knight to d4 would have challenged the bishop on f3 and kept Black level.

**Board commands (as run):** show 11... Rc8 | compare 11... Rc8 11... Nd4

**Board:** ply 22, arrows: a8-c8 red, c6-d4 blue

**Status:** Tokens: 1564 in, 16055 cached, 405 out. Showed 2 things on the board.

<details><summary>Raw reply</summary>

```
Black's first real slip was rook to c8 on move 11; better was knight to d4. The rook move does nothing about White's knight on d5, and the position went from roughly equal to a clear White edge. Knight to d4 would have challenged the bishop on f3 and kept Black level.

'''
show 11... Rc8
compare 11... Rc8 11... Nd4
''' 
```
</details>

![board](g5-first.png)
